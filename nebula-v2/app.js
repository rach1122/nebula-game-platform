/* 星云 V2 — 全栈交互逻辑：WorkBuddy Cloud Auth + Database */
(function () {
  const { games, heroIds } = window.NEBULA_DATA;
  const cfg = window.NEBULA_CLOUD_CONFIG || {};

  // SDK 异步加载，可能尚未就绪或压根不可达；此时降级本地模式，避免整站白屏
  let cloud = null;
  let cloudReady = false;
  function ensureCloud() {
    if (cloud) return cloud;
    if (!window.WorkBuddyCloud || typeof window.WorkBuddyCloud.createWorkBuddyCloud !== 'function' || !cfg.publishableKey) return null;
    try {
      cloud = window.WorkBuddyCloud.createWorkBuddyCloud({
        endpoint: cfg.endpoint,
        oauthRelayBaseUrl: cfg.oauthRelayBaseUrl,
        publishableKey: cfg.publishableKey
      });
      cloudReady = Boolean(cloud);
    } catch (err) {
      console.error('[nebula] 云服务初始化失败，已切换本地模式', err);
    }
    return cloud;
  }

  const LOCAL_KEY = 'nebula-v2:guest-state';
  const LOCAL_ORDERS = 'nebula-v2:guest-orders';
  function readLocal() {
    try { const v = JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]'); return Array.isArray(v) ? v : []; }
    catch { return []; }
  }
  function writeLocal(rows) {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(rows)); } catch { /* 存储被禁用时忽略 */ }
  }
  function readLocalOrders() {
    try { const v = JSON.parse(localStorage.getItem(LOCAL_ORDERS) || '[]'); return Array.isArray(v) ? v : []; }
    catch { return []; }
  }
  function saveLocalOrder(itemIds, totalCents, snapshot) {
    try {
      const list = readLocalOrders();
      list.unshift({
        id: Date.now(), total_cents: totalCents, item_ids: itemIds,
        item_snapshot: snapshot, created_at: new Date().toISOString()
      });
      localStorage.setItem(LOCAL_ORDERS, JSON.stringify(list.slice(0, 50)));
    } catch { /* 忽略写入失败 */ }
  }

  const $ = (s) => document.querySelector(s);
  const gameById = (id) => games.find((g) => g.id === id);
  const discountOf = (g) => g.original ? Math.round((1 - g.price / g.original) * 100) : 0;
  const priceHTML = (g) => g.price === 0
    ? '<span class="free">免费游玩</span>'
    : `<b>¥${g.price}</b>${g.original ? `<del>¥${g.original}</del>` : ''}`;

  const state = {
    query: '', genres: new Set(), price: 'all', rating: 0, sort: 'popular',
    onlyDeal: false, view: 'store', heroIndex: 0,
    session: null,
    rows: [], // { game_id, state: 'cart'|'wishlist'|'library' }
    pendingPhone: null,
    pendingEmail: null
  };
  const pendingOps = new Set(); // 正在请求中的 "game:kind"，防止双击重复写入

  const idsOf = (kind) => state.rows.filter((r) => r.state === kind).map((r) => r.game_id);
  const has = (gameId, kind) => state.rows.some((r) => r.game_id === gameId && r.state === kind);
  const signedIn = () => Boolean(state.session);

  function toast(message, type = '') {
    const el = document.createElement('div');
    el.className = 'toast ' + type;
    el.textContent = message;
    $('#toasts').appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 2800);
  }
  function errMessage(error, fallback) {
    return (error && error.message) ? error.message : fallback;
  }

  /* ---------------- 认证入口 ---------------- */
  function showUser() {
    const user = state.session && state.session.user;
    $('#btn-login').hidden = signedIn() || !cloudReady;
    $('#user-chip').hidden = !signedIn();
    if (!cloudReady) {
      $('#promo-login').textContent = '本地模式';
      $('#promo-login').disabled = true;
    }
    if (user) {
      const name = user.name || user.email || user.phone || '星云玩家';
      $('#user-name').textContent = name;
      $('#user-avatar').textContent = name.slice(0, 1).toUpperCase();
    }
  }

  async function restoreAuth() {
    try { if (window.__nebulaSdkReady) await window.__nebulaSdkReady; } catch { /* 忽略加载失败 */ }
    ensureCloud();
    if (!cloudReady) {
      showUser();
      toast('云端服务不可用，已切换为本地模式，数据保存在这台设备上', 'warn');
      return;
    }
    bindAuthEvents();
    const url = new URL(location.href);
    if (url.searchParams.has('code') || url.searchParams.has('error')) {
      const provider = url.searchParams.get('provider');
      if (provider !== 'wechat' && provider !== 'workbuddy') {
        toast('授权回调无效，请重新登录', 'warn');
        return;
      }
      const handler = provider === 'wechat'
        ? cloud.auth.handleWechatWebCallback
        : cloud.auth.handleWorkBuddyCallback;
      if (typeof handler !== 'function') {
        toast('当前 SDK 不支持该登录方式', 'warn');
        return;
      }
      const { data: session, error } = await handler.call(cloud.auth);
      if (error) { toast(errMessage(error, '登录失败'), 'warn'); return; }
      if (session) {
        for (const k of ['code', 'state', 'provider']) url.searchParams.delete(k);
        history.replaceState(null, '', url.pathname + url.search + url.hash);
        state.session = session;
        showUser();
        await loadUserData();
        toast('登录成功，云端数据已同步', 'success');
        return;
      }
    }
    const { data: session, error } = await cloud.auth.getSession();
    if (error) { toast(errMessage(error, '会话恢复失败'), 'warn'); return; }
    state.session = session || null;
    showUser();
    if (state.session) await loadUserData();
  }

  function openAuth() {
    if (!cloudReady) { toast('云端服务不可用，当前为本地模式', 'warn'); return; }
    closeAllModals();
    $('#auth-modal').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function closeAuth() {
    $('#auth-modal').hidden = true;
    document.body.style.overflow = '';
  }
  function closeAllModals() {
    $('#detail-modal').hidden = true;
    $('#orders-modal').hidden = true;
    document.body.style.overflow = '';
  }
  async function requireLogin() {
    if (!cloudReady) return true; // 本地模式下无需登录
    if (signedIn()) return true;
    openAuth();
    toast('请先登录后再操作', 'warn');
    return false;
  }

  async function afterSignIn(result) {
    if (!result || result.error) {
      toast(errMessage(result && result.error, '登录或注册失败'), 'warn');
      return;
    }
    const { data: session } = await cloud.auth.getSession();
    state.session = session || null;
    if (!state.session) { toast('登录状态未建立，请重试', 'warn'); return; }
    state.pendingPhone = null;
    state.pendingEmail = null;
    closeAuth();
    showUser();
    await loadUserData();
    toast('登录成功，云端数据已同步', 'success');
  }

  /* ---------------- 云端数据读写 ---------------- */
  async function loadUserData() {
    if (!cloudReady) {
      state.rows = readLocal();
      renderGrid(); updateBadges(); setHero(state.heroIndex);
      return;
    }
    if (!signedIn()) { state.rows = []; renderGrid(); updateBadges(); return; }
    const { data, error } = await cloud.database.from('user_game_state').select('game_id,state');
    if (error) { toast(errMessage(error, '云端数据读取失败'), 'warn'); return; }
    state.rows = Array.isArray(data) ? data : [];
    renderGrid();
    updateBadges();
    setHero(state.heroIndex);
  }

  async function addRow(gameId, kind) {
    if (has(gameId, kind)) return true;
    const key = gameId + ':' + kind;
    if (pendingOps.has(key)) return false; // 请求尚未返回，忽略重复点击
    if (!await requireLogin()) return false;
    pendingOps.add(key);
    try {
      if (!cloudReady) {
        state.rows.push({ game_id: gameId, state: kind });
        writeLocal(state.rows);
      } else {
        const { error } = await cloud.database
          .from('user_game_state').insert({ game_id: gameId, state: kind }).select();
        if (error) {
          // 唯一约束命中说明另一处已写入，按成功处理，避免用户困惑
          if (!/duplicate|unique/i.test(String(error.message || ''))) {
            toast(errMessage(error, '写入云端失败'), 'warn');
            return false;
          }
        }
        if (!has(gameId, kind)) state.rows.push({ game_id: gameId, state: kind });
      }
      renderGrid(); updateBadges(); setHero(state.heroIndex);
      return true;
    } finally {
      pendingOps.delete(key);
    }
  }

  async function removeRow(gameId, kind) {
    if (!has(gameId, kind)) return true;
    const key = gameId + ':' + kind;
    if (pendingOps.has(key)) return false;
    if (!await requireLogin()) return false;
    pendingOps.add(key);
    try {
      if (cloudReady) {
        const { error } = await cloud.database
          .from('user_game_state').delete().eq('game_id', gameId).eq('state', kind);
        if (error) { toast(errMessage(error, '删除云端数据失败'), 'warn'); return false; }
      }
      state.rows = state.rows.filter((r) => !(r.game_id === gameId && r.state === kind));
      if (!cloudReady) writeLocal(state.rows);
      renderGrid(); updateBadges(); setHero(state.heroIndex);
      return true;
    } finally {
      pendingOps.delete(key);
    }
  }

  function updateBadges() {
    for (const [id, kind] of [['cart-count', 'cart'], ['wishlist-count', 'wishlist']]) {
      const n = idsOf(kind).length;
      $('#' + id).textContent = n;
      $('#' + id).classList.toggle('zero', n === 0);
    }
  }

  /* ---------------- 轮播 ---------------- */
  function renderHero() {
    const slides = heroIds.map(gameById).filter(Boolean);
    // 只用一个 img 按需换图，避免一次性并发加载十几张大图
    $('#hero-slides').innerHTML = '<div class="hero-slide active"><img id="hero-img" alt="" /></div>';
    $('#hero-dots').innerHTML = slides.map((_, i) =>
      `<button class="hero-dot${i === 0 ? ' active' : ''}" data-hero="${i}" aria-label="第 ${i + 1} 张"></button>`
    ).join('');
    setHero(0);
  }
  function setHero(index) {
    const ids = heroIds.map(gameById).filter(Boolean);
    state.heroIndex = (index + ids.length) % ids.length;
    const g = ids[state.heroIndex];
    document.querySelectorAll('.hero-dot').forEach((el, i) => el.classList.toggle('active', i === state.heroIndex));
    const img = $('#hero-img');
    if (img) {
      if (img.getAttribute('src') !== g.cover) img.src = g.cover;
      img.alt = g.name;
      const next = ids[(state.heroIndex + 1) % ids.length];
      if (next) { const pre = new Image(); pre.src = next.cover; } // 预取下一张
    }
    $('#hero-title').textContent = g.name;
    $('#hero-desc').textContent = g.desc;
    $('#hero-tags').innerHTML = g.genres.slice(0, 3).map((t) => `<span class="tag">${t}</span>`).join('');
    $('#hero-price').innerHTML = priceHTML(g);
    $('#hero-buy').dataset.add = g.id;
    $('#hero-wish').dataset.wish = g.id;
    $('#hero-wish').textContent = has(g.id, 'wishlist') ? '✓ 已在愿望单' : '加入愿望单';
  }
  let heroTimer = setInterval(() => setHero(state.heroIndex + 1), 6000);
  function resetHeroTimer() { clearInterval(heroTimer); heroTimer = setInterval(() => setHero(state.heroIndex + 1), 6000); }

  /* ---------------- 筛选与网格 ---------------- */
  function renderFilters() {
    const counts = {};
    games.forEach((g) => g.genres.forEach((t) => { counts[t] = (counts[t] || 0) + 1; }));
    $('#genre-filters').innerHTML = Object.entries(counts).map(([n, c]) =>
      `<label class="filter-option"><input type="checkbox" value="${n}" ${state.genres.has(n) ? 'checked' : ''} /><span>${n}</span><span class="count">${c}</span></label>`
    ).join('');
    const prices = [['all', '全部价位'], ['free', '免费游玩'], ['low', '¥50 以下'], ['mid', '¥50 - ¥100'], ['high', '¥100 以上']];
    $('#price-filters').innerHTML = prices.map(([v, l]) =>
      `<label class="filter-option"><input type="radio" name="price" value="${v}" ${state.price === v ? 'checked' : ''} /><span>${l}</span></label>`
    ).join('');
    $('#rating-filters').innerHTML = [[0, '全部评价'], [90, '90% 以上好评'], [95, '95% 以上好评']].map(([v, l]) =>
      `<label class="filter-option"><input type="radio" name="rating" value="${v}" ${state.rating === v ? 'checked' : ''} /><span>${l}</span></label>`
    ).join('');
  }
  function resetFilters() {
    Object.assign(state, { query: '', price: 'all', rating: 0, sort: 'popular', onlyDeal: false, view: 'store' });
    state.genres.clear();
    $('#search-input').value = '';
    $('#sort-select').value = 'popular';
    renderFilters(); renderGrid();
  }
  function filteredGames() {
    let list = games.filter((g) => {
      if (state.view === 'wishlist' && !has(g.id, 'wishlist')) return false;
      if (state.view === 'library' && !has(g.id, 'library')) return false;
      if (state.onlyDeal && discountOf(g) <= 0) return false;
      if (state.genres.size && !g.genres.some((t) => state.genres.has(t))) return false;
      if (state.price === 'free' && g.price !== 0) return false;
      if (state.price === 'low' && (g.price === 0 || g.price >= 50)) return false;
      if (state.price === 'mid' && (g.price < 50 || g.price > 100)) return false;
      if (state.price === 'high' && g.price <= 100) return false;
      if (state.rating && g.rating < state.rating) return false;
      if (state.query) {
        const q = state.query.toLowerCase();
        if (![g.name, g.en, g.developer, ...g.genres, ...g.tags].join(' ').toLowerCase().includes(q)) return false;
      }
      return true;
    });
    const sorters = {
      popular: (a, b) => b.reviews - a.reviews,
      rating: (a, b) => b.rating - a.rating,
      'price-asc': (a, b) => a.price - b.price,
      'price-desc': (a, b) => b.price - a.price,
      newest: (a, b) => b.date.localeCompare(a.date)
    };
    return list.sort(sorters[state.sort]);
  }
  function renderGrid() {
    const titles = { store: '为你推荐', wishlist: '我的愿望单', library: '我的游戏库' };
    const subs = { store: '发现为你精心挑选的冒险', wishlist: '云端同步的心仪游戏', library: '云端同步的已拥有游戏' };
    $('#section-title').textContent = titles[state.view];
    $('#result-count').textContent = subs[state.view];
    const list = filteredGames();
    $('#game-grid').innerHTML = list.map((g, i) => {
      const d = discountOf(g);
      const wished = has(g.id, 'wishlist');
      return `<article class="game-card" data-detail="${g.id}" style="animation-delay:${Math.min(i * 45, 360)}ms">
        <div class="card-media">
          <img src="${g.cover}" alt="${g.name} 封面" loading="lazy" />
          ${d > 0 ? `<span class="discount">-${d}%</span>` : (g.price === 0 ? '<span class="discount free-badge">免费</span>' : '')}
          <button class="wish-btn${wished ? ' on' : ''}" data-wish="${g.id}" title="${wished ? '移出愿望单' : '加入愿望单'}">${wished ? '♥' : '♡'}</button>
        </div>
        <div class="card-body">
          <h3 class="card-title">${g.name}</h3>
          <div class="card-tags">${g.tags.slice(0, 3).map((t) => `<span>${t}</span>`).join('')}</div>
          <div class="card-foot"><span class="price">${priceHTML(g)}</span><span class="rating${g.rating < 92 ? ' mid' : ''}">${g.rating}%</span></div>
        </div>
      </article>`;
    }).join('');
    const empty = list.length === 0;
    $('#empty-state').hidden = !empty;
    if (empty) {
      const needLogin = !signedIn() && state.view !== 'store';
      $('#empty-title').textContent = needLogin ? '登录后查看你的游戏数据' : '没有找到匹配的游戏';
      $('#empty-desc').textContent = needLogin ? '愿望单和游戏库保存在云端，登录后即可同步。' : '试试其他关键词或重置筛选条件。';
      $('#empty-action').textContent = needLogin ? '去登录' : '重置筛选';
      $('#empty-action').dataset.action = needLogin ? 'login' : 'reset';
    }
    document.querySelectorAll('.main-nav a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#store' && state.view === 'store'));
  }
  function renderCharts() {
    const top = [...games].sort((a, b) => b.reviews - a.reviews).slice(0, 5);
    $('#chart-list').innerHTML = top.map((g) => `<li data-detail="${g.id}">
      <img src="${g.cover}" alt="" /><div class="chart-info"><b>${g.name}</b><span>${(g.reviews / 1000).toFixed(1)}k 条评价</span></div>
      <span style="font-size:11px;color:var(--muted)">${g.price === 0 ? '免费' : '¥' + g.price}</span></li>`).join('');
  }

  /* 右侧栏统计与今日特惠，全部由数据推导，避免写死 */
  function renderRail() {
    $('#stat-games').textContent = games.length;
    const deal = games.filter((g) => discountOf(g) > 0)
      .sort((a, b) => discountOf(b) - discountOf(a))[0];
    if (!deal) { $('#deal-card').hidden = true; return; }
    const d = discountOf(deal);
    $('#deal-body').innerHTML = `
      <span class="deal-badge">-${d}%</span>
      <strong>${deal.name}</strong>
      <p>${deal.tags.slice(0, 2).join(' · ')}</p>
      <div class="deal-price"><del>¥${deal.original}</del> <b>¥${deal.price}</b></div>
      <button class="btn btn-primary btn-small" data-detail="${deal.id}">查看优惠</button>`;
  }

  /* ---------------- 详情 / 购物车 / 订单 ---------------- */
  function openDetail(id) {
    const g = gameById(id);
    if (!g) return;
    const d = discountOf(g);
    const wished = has(g.id, 'wishlist');
    const owned = has(g.id, 'library');
    $('#detail-content').innerHTML = `
      <div class="detail-hero"><img src="${g.cover}" alt="${g.name}" /></div>
      <div class="detail-main">
        <h2 id="detail-title">${g.name}</h2><div class="detail-en">${g.en}</div>
        <div class="detail-meta">
          <div><span>开发者</span><b>${g.developer}</b></div>
          <div><span>发行日期</span><b>${g.date}</b></div>
          <div><span>好评率</span><b style="color:var(--green)">${g.rating}% · ${g.reviews.toLocaleString()} 条评价</b></div>
        </div>
        <p class="detail-desc">${g.desc}</p>
        <div class="detail-tags">${[...g.genres, ...g.tags].map((t) => `<span class="tag">${t}</span>`).join('')}</div>
        <div class="detail-buy">
          <div class="price">${priceHTML(g)}${d > 0 ? `<span class="discount" style="position:static;display:inline-block;margin-left:8px">-${d}%</span>` : ''}</div>
          <button class="btn btn-outline" data-wish="${g.id}">${wished ? '♥ 已收藏' : '♡ 愿望单'}</button>
          <button class="btn btn-primary" data-add="${g.id}">${owned ? '已在库中 · 查看库' : (g.price === 0 ? '免费获取' : '加入购物车')}</button>
        </div>
      </div>`;
    $('#detail-modal').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function renderCart() {
    const items = idsOf('cart').map(gameById).filter(Boolean);
    $('#drawer-count').textContent = `(${items.length})`;
    $('#cart-items').innerHTML = items.length ? items.map((g) => `<div class="cart-item">
      <img src="${g.cover}" alt="" /><div class="cart-item-info"><b>${g.name}</b><span>${g.genres[0]} · 数字版</span></div>
      <div class="cart-item-right"><b>¥${g.price}</b><button data-remove="${g.id}">移除</button></div></div>`).join('')
      : '<div class="cart-empty"><div>🛒</div><p>购物车还是空的<br />去发现喜欢的游戏吧</p></div>';
    $('#cart-total').textContent = '¥' + items.reduce((s, g) => s + g.price, 0);
    $('#checkout-btn').disabled = items.length === 0;
    $('#checkout-btn').style.opacity = items.length ? '1' : '.5';
  }
  function openDrawer() { renderCart(); $('#cart-drawer').classList.add('open'); $('#cart-drawer').setAttribute('aria-hidden', 'false'); $('#drawer-backdrop').hidden = false; }
  function closeDrawer() { $('#cart-drawer').classList.remove('open'); $('#cart-drawer').setAttribute('aria-hidden', 'true'); $('#drawer-backdrop').hidden = true; }

  async function toggleWish(id) {
    const g = gameById(id);
    if (has(id, 'wishlist')) { if (await removeRow(id, 'wishlist')) toast(`已从云端愿望单移除「${g.name}」`); }
    else { if (await addRow(id, 'wishlist')) toast(`已保存到云端愿望单「${g.name}」`, 'success'); }
    if (!$('#detail-modal').hidden) openDetail(id);
  }
  async function addToCart(id) {
    const g = gameById(id);
    if (has(id, 'library')) { state.view = 'library'; renderGrid(); closeAllModals(); closeDrawer(); toast(`「${g.name}」已在你的游戏库中`, 'success'); return; }
    if (g.price === 0) { await buyNow(id); return; }
    if (has(id, 'cart')) { toast('这款游戏已经在购物车里了', 'warn'); openDrawer(); return; }
    if (await addRow(id, 'cart')) { toast(`「${g.name}」已加入购物车`, 'success'); closeAllModals(); openDrawer(); }
  }
  async function buyNow(id) {
    const g = gameById(id);
    const snapshot = [{ id: g.id, name: g.name, price: g.price }];
    if (cloudReady) {
      const { error } = await cloud.database.from('orders').insert({
        total_cents: g.price * 100,
        item_ids: [id],
        item_snapshot: snapshot
      }).select();
      if (error) { toast(errMessage(error, '创建订单失败'), 'warn'); return; }
    } else {
      saveLocalOrder([id], g.price * 100, snapshot);
    }
    if (has(id, 'cart')) await removeRow(id, 'cart');
    await addRow(id, 'library');
    closeAllModals(); closeDrawer();
    toast(`购买成功！「${g.name}」已加入${cloudReady ? '云端' : '本机'}游戏库`, 'success');
    state.view = 'library'; renderGrid();
    document.querySelector('#store').scrollIntoView({ behavior: 'smooth' });
  }
  async function checkout() {
    const cartIds = idsOf('cart');
    if (!cartIds.length) return;
    const items = cartIds.map(gameById).filter(Boolean);
    const total = items.reduce((s, g) => s + g.price, 0);
    const snapshot = items.map((g) => ({ id: g.id, name: g.name, price: g.price }));
    const btn = $('#checkout-btn');
    if (btn.disabled) return; // 防止结算按钮连点产生重复订单
    btn.disabled = true; btn.textContent = '结算中...';
    try {
      const toAdd = cartIds.filter((id) => !has(id, 'library'));
      if (cloudReady) {
        const { error } = await cloud.database.from('orders').insert({
          total_cents: total * 100,
          item_ids: cartIds,
          item_snapshot: snapshot
        }).select();
        if (error) { toast(errMessage(error, '创建订单失败'), 'warn'); return; }
        // 购物车行并发删除，比逐条串行快一个数量级
        await Promise.all(cartIds.map((id) => cloud.database
          .from('user_game_state').delete().eq('game_id', id).eq('state', 'cart')));
        if (toAdd.length) {
          await cloud.database.from('user_game_state')
            .insert(toAdd.map((id) => ({ game_id: id, state: 'library' })));
        }
      } else {
        saveLocalOrder(cartIds, total * 100, snapshot);
      }
      state.rows = state.rows.filter((r) => r.state !== 'cart');
      toAdd.forEach((id) => {
        if (!has(id, 'library')) state.rows.push({ game_id: id, state: 'library' });
      });
      if (!cloudReady) writeLocal(state.rows);
      closeDrawer();
      updateBadges();
      toast(`结算成功，${cartIds.length} 款游戏已加入${cloudReady ? '云端' : '本机'}游戏库`, 'success');
      state.view = 'library'; renderGrid();
      document.querySelector('#store').scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      toast(errMessage(err, '结算失败，请重试'), 'warn');
    } finally {
      btn.textContent = '去结算';
      btn.disabled = !idsOf('cart').length;
    }
  }
  async function openOrders() {
    if (!await requireLogin()) return;
    let list = [];
    if (!cloudReady) {
      list = readLocalOrders();
    } else {
      const { data, error } = await cloud.database.from('orders').select('*').order('created_at', { ascending: false });
      if (error) { toast(errMessage(error, '订单读取失败'), 'warn'); return; }
      list = Array.isArray(data) ? data : [];
    }
    $('#orders-content').innerHTML = list.length ? list.map((o) => {
      const snap = Array.isArray(o.item_snapshot) ? o.item_snapshot : [];
      // 优先用下单时的快照，游戏改名或下架也不会让订单显示为空
      const names = snap.length
        ? snap.map((s) => s.name).join('、')
        : (o.item_ids || []).map((id) => gameById(id)).filter(Boolean).map((g) => g.name).join('、') || '商品信息缺失';
      const d = new Date(o.created_at);
      return `<div class="order-item"><div class="order-top"><span>订单 #${o.id} · ${d.toLocaleString('zh-CN')}</span><b>¥${(o.total_cents / 100).toFixed(0)}</b></div><div class="order-games">${names}</div></div>`;
    }).join('') : '<div class="orders-empty">还没有订单记录</div>';
    $('#orders-modal').hidden = false;
    document.body.style.overflow = 'hidden';
  }

  /* ---------------- 事件绑定 ---------------- */
  document.addEventListener('click', (e) => {
    const wish = e.target.closest('[data-wish]');
    if (wish) { e.stopPropagation(); toggleWish(wish.dataset.wish); return; }
    const add = e.target.closest('[data-add]');
    if (add) { addToCart(add.dataset.add); return; }
    const remove = e.target.closest('[data-remove]');
    if (remove) { removeRow(remove.dataset.remove, 'cart'); return; }
    const detail = e.target.closest('[data-detail]');
    if (detail) { e.preventDefault(); openDetail(detail.dataset.detail); return; }
    const heroDot = e.target.closest('[data-hero]');
    if (heroDot) { setHero(Number(heroDot.dataset.hero)); resetHeroTimer(); return; }
    const quick = e.target.closest('[data-quick]');
    if (quick) {
      e.preventDefault();
      Object.assign(state, { view: 'store', price: 'all', rating: 0, onlyDeal: false });
      state.genres.clear();
      const q = quick.dataset.quick;
      if (q === '新品') state.sort = 'newest';
      else if (q === '特惠') { state.onlyDeal = true; state.sort = 'popular'; }
      else if (q === '免费') state.price = 'free';
      else state.genres.add(q);
      $('#sort-select').value = state.sort;
      renderFilters(); renderGrid();
      document.querySelectorAll('.sub-nav a').forEach((a) => a.classList.toggle('active', a === quick));
      return;
    }
    const toastBtn = e.target.closest('[data-toast]');
    if (toastBtn) { e.preventDefault(); toast(toastBtn.dataset.toast, 'warn'); }
  });

  $('#search-input').addEventListener('input', (e) => { state.query = e.target.value.trim(); state.view = 'store'; renderGrid(); });
  $('#sort-select').addEventListener('change', (e) => { state.sort = e.target.value; renderGrid(); });
  $('#genre-filters').addEventListener('change', (e) => {
    if (e.target.type !== 'checkbox') return;
    e.target.checked ? state.genres.add(e.target.value) : state.genres.delete(e.target.value);
    renderGrid();
  });
  $('#price-filters').addEventListener('change', (e) => { state.price = e.target.value; renderGrid(); });
  $('#rating-filters').addEventListener('change', (e) => { state.rating = Number(e.target.value); renderGrid(); });
  $('#reset-filters').addEventListener('click', resetFilters);
  $('#empty-action').addEventListener('click', (e) => {
    if (e.currentTarget.dataset.action === 'login') openAuth(); else resetFilters();
  });
  $('#hero-prev').addEventListener('click', () => { setHero(state.heroIndex - 1); resetHeroTimer(); });
  $('#hero-next').addEventListener('click', () => { setHero(state.heroIndex + 1); resetHeroTimer(); });
  $('#hero').addEventListener('mouseenter', () => clearInterval(heroTimer));
  $('#hero').addEventListener('mouseleave', resetHeroTimer);
  $('#detail-close').addEventListener('click', closeAllModals);
  $('#detail-modal').addEventListener('click', (e) => { if (e.target.id === 'detail-modal') closeAllModals(); });
  $('#btn-cart').addEventListener('click', openDrawer);
  $('#drawer-close').addEventListener('click', closeDrawer);
  $('#drawer-backdrop').addEventListener('click', closeDrawer);
  $('#checkout-btn').addEventListener('click', checkout);
  $('#btn-wishlist').addEventListener('click', () => {
    state.view = state.view === 'wishlist' ? 'store' : 'wishlist';
    renderGrid(); document.querySelector('#store').scrollIntoView({ behavior: 'smooth' });
  });
  $('#btn-library').addEventListener('click', () => {
    state.view = state.view === 'library' ? 'store' : 'library';
    renderGrid(); document.querySelector('#store').scrollIntoView({ behavior: 'smooth' });
  });
  document.querySelectorAll('.main-nav a').forEach((a) => a.addEventListener('click', () => {
    if (a.getAttribute('href') === '#store') { state.view = 'store'; setTimeout(renderGrid, 0); }
  }));

  /* 登录 UI */
  $('#btn-login').addEventListener('click', openAuth);
  $('#promo-login').addEventListener('click', () => { if (signedIn()) toast('你已登录星云 V2'); else openAuth(); });
  $('#auth-close').addEventListener('click', closeAuth);
  $('#auth-modal').addEventListener('click', (e) => { if (e.target.id === 'auth-modal') closeAuth(); });
  document.querySelectorAll('.auth-tab').forEach((tab) => tab.addEventListener('click', () => {
    document.querySelectorAll('.auth-tab').forEach((t) => t.classList.toggle('active', t === tab));
    $('#phone-form').hidden = tab.dataset.tab !== 'phone';
    $('#email-form').hidden = tab.dataset.tab !== 'email';
  }));

  function startCountdown(btn) {
    let left = 60;
    btn.disabled = true;
    const timer = setInterval(() => {
      btn.textContent = `${--left}s 后重发`;
      if (left <= 0) { clearInterval(timer); btn.disabled = false; btn.textContent = '重新获取'; }
    }, 1000);
  }
  $('#phone-send').addEventListener('click', async () => {
    const phone = $('#phone-input').value.trim();
    const err = $('#phone-error');
    if (!/^1\d{10}$/.test(phone)) { err.textContent = '请输入正确的 11 位手机号'; return; }
    err.textContent = '';
    const btn = $('#phone-send'); btn.disabled = true; btn.textContent = '发送中...';
    const sent = await cloud.auth.sendOtp({ phone });
    btn.disabled = false; btn.textContent = '获取验证码';
    if (sent.error) { err.textContent = errMessage(sent.error, '验证码发送失败'); return; }
    state.pendingPhone = { phone, verificationId: sent.data.verificationId, isExistingUser: sent.data.isExistingUser };
    startCountdown(btn);
    toast('验证码已发送', 'success');
  });
  $('#phone-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const phone = $('#phone-input').value.trim();
    const token = $('#phone-code').value.trim();
    const err = $('#phone-error');
    const p = state.pendingPhone;
    if (!p || p.phone !== phone) { err.textContent = '请先获取当前手机号的验证码'; return; }
    err.textContent = '';
    const result = await cloud.auth.verifyOtp({
      phone: p.phone, verificationId: p.verificationId, isExistingUser: p.isExistingUser, token
    });
    await afterSignIn(result);
  });
  $('#email-send').addEventListener('click', async () => {
    const email = $('#email-input').value.trim();
    const err = $('#email-error');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = '请输入正确的邮箱地址'; return; }
    err.textContent = '';
    const btn = $('#email-send'); btn.disabled = true; btn.textContent = '发送中...';
    const sent = await cloud.auth.sendOtp({ email });
    btn.disabled = false; btn.textContent = '获取验证码';
    if (sent.error) { err.textContent = errMessage(sent.error, '验证码发送失败'); return; }
    state.pendingEmail = { email, verificationId: sent.data.verificationId, isExistingUser: sent.data.isExistingUser };
    startCountdown(btn);
    toast('验证码已发送', 'success');
  });
  $('#email-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#email-input').value.trim();
    const token = $('#email-code').value.trim();
    const err = $('#email-error');
    const p = state.pendingEmail;
    if (!p || p.email !== email) { err.textContent = '请先获取当前邮箱的验证码'; return; }
    err.textContent = '';
    const result = await cloud.auth.verifyOtp({
      email: p.email, verificationId: p.verificationId, isExistingUser: p.isExistingUser, token
    });
    await afterSignIn(result);
  });
  $('#wechat-login').addEventListener('click', async () => {
    const { data, error } = await cloud.auth.signInWithOAuth({ provider: 'wechat', redirectTo: location.origin });
    if (error) { toast(errMessage(error, '微信登录暂不可用'), 'warn'); return; }
    location.assign(data.url);
  });
  $('#btn-orders').addEventListener('click', openOrders);
  $('#orders-close').addEventListener('click', closeAllModals);
  $('#orders-modal').addEventListener('click', (e) => { if (e.target.id === 'orders-modal') closeAllModals(); });
  $('#btn-logout').addEventListener('click', async () => {
    const { error } = await cloud.auth.signOut();
    if (error) { toast(errMessage(error, '退出失败'), 'warn'); return; }
    state.session = null; state.rows = []; state.view = 'store';
    showUser(); renderGrid(); updateBadges(); setHero(state.heroIndex);
    toast('已退出登录', 'success');
  });

  function bindAuthEvents() {
    if (!cloud) return;
    cloud.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        state.session = null; state.rows = [];
        showUser(); renderGrid(); updateBadges();
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { closeAllModals(); closeAuth(); closeDrawer(); }
    if (e.key === '/' && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
      e.preventDefault(); $('#search-input').focus();
    }
  });

  /* ---------------- 初始化 ---------------- */
  renderHero();
  renderFilters();
  renderCharts();
  renderRail();
  renderGrid();
  updateBadges();
  restoreAuth();
})();
