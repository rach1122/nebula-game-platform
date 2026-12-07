// 星云 NEBULA — 平台交互逻辑（原生 JavaScript）
(function () {
const { games, heroIds } = window.NEBULA_DATA;

const $ = (sel) => document.querySelector(sel);
const store = {
  read(key, fallback) {
    try { const v = localStorage.getItem('nebula_' + key); return v ? JSON.parse(v) : fallback; }
    catch { return fallback; }
  },
  write(key, value) {
    try { localStorage.setItem('nebula_' + key, JSON.stringify(value)); } catch { /* 隐私模式忽略 */ }
  }
};

const state = {
  query: '',
  genres: new Set(),
  price: 'all',
  rating: 0,
  sort: 'popular',
  onlyDeal: false,
  view: 'store', // store | wishlist | library
  heroIndex: 0,
  cart: store.read('cart', []),
  wishlist: store.read('wishlist', []),
  library: store.read('library', [])
};

const gameById = (id) => games.find((g) => g.id === id);
const discountOf = (g) => g.original ? Math.round((1 - g.price / g.original) * 100) : 0;
const priceHTML = (g) => g.price === 0
  ? '<span class="free">免费游玩</span>'
  : `<b>¥${g.price}</b>${g.original ? `<del>¥${g.original}</del>` : ''}`;

function toast(message, type = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = message;
  $('#toasts').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, 2600);
}

function persist() {
  store.write('cart', state.cart);
  store.write('wishlist', state.wishlist);
  store.write('library', state.library);
  updateBadges();
}

function updateBadges() {
  $('#cart-count').textContent = state.cart.length;
  $('#cart-count').classList.toggle('zero', state.cart.length === 0);
  $('#wishlist-count').textContent = state.wishlist.length;
  $('#wishlist-count').classList.toggle('zero', state.wishlist.length === 0);
}

/* ---------------- Hero ---------------- */
function renderHero() {
  const slides = heroIds.map(gameById).filter(Boolean);
  $('#hero-slides').innerHTML = slides.map((g, i) =>
    `<div class="hero-slide${i === 0 ? ' active' : ''}"><img src="${g.cover}" alt="${g.name}" /></div>`
  ).join('');
  $('#hero-dots').innerHTML = slides.map((_, i) =>
    `<button class="hero-dot${i === 0 ? ' active' : ''}" data-hero="${i}" aria-label="第 ${i + 1} 张"></button>`
  ).join('');
  setHero(0);
}

function setHero(index) {
  const ids = heroIds.map(gameById).filter(Boolean);
  state.heroIndex = (index + ids.length) % ids.length;
  const g = ids[state.heroIndex];
  document.querySelectorAll('.hero-slide').forEach((el, i) => el.classList.toggle('active', i === state.heroIndex));
  document.querySelectorAll('.hero-dot').forEach((el, i) => el.classList.toggle('active', i === state.heroIndex));
  $('#hero-title').textContent = g.name;
  $('#hero-desc').textContent = g.desc;
  $('#hero-tags').innerHTML = g.genres.slice(0, 3).map((t) => `<span class="tag">${t}</span>`).join('');
  $('#hero-price').innerHTML = priceHTML(g);
  $('#hero-buy').textContent = g.price === 0 ? '免费游玩' : '立即购买';
  $('#hero-buy').dataset.add = g.id;
  delete $('#hero-buy').dataset.detail;
  $('#hero-wish').dataset.wish = g.id;
  $('#hero-wish').textContent = state.wishlist.includes(g.id) ? '✓ 已在愿望单' : '加入愿望单';
}

let heroTimer = setInterval(() => setHero(state.heroIndex + 1), 6000);
function resetHeroTimer() { clearInterval(heroTimer); heroTimer = setInterval(() => setHero(state.heroIndex + 1), 6000); }

/* ---------------- Filters ---------------- */
function renderFilters() {
  const genreCounts = {};
  games.forEach((g) => g.genres.forEach((t) => { genreCounts[t] = (genreCounts[t] || 0) + 1; }));
  $('#genre-filters').innerHTML = Object.entries(genreCounts).map(([name, count]) =>
    `<label class="filter-option"><input type="checkbox" value="${name}" ${state.genres.has(name) ? 'checked' : ''} /><span>${name}</span><span class="count">${count}</span></label>`
  ).join('');

  const prices = [
    ['all', '全部价位'], ['free', '免费游玩'], ['low', '¥50 以下'], ['mid', '¥50 - ¥100'], ['high', '¥100 以上']
  ];
  $('#price-filters').innerHTML = prices.map(([value, label]) =>
    `<label class="filter-option"><input type="radio" name="price" value="${value}" ${state.price === value ? 'checked' : ''} /><span>${label}</span></label>`
  ).join('');

  const ratings = [[0, '全部评价'], [90, '90% 以上好评'], [95, '95% 以上好评']];
  $('#rating-filters').innerHTML = ratings.map(([value, label]) =>
    `<label class="filter-option"><input type="radio" name="rating" value="${value}" ${state.rating === value ? 'checked' : ''} /><span>${label}</span></label>`
  ).join('');
}

function resetFilters() {
  state.query = '';
  state.genres.clear();
  state.price = 'all';
  state.rating = 0;
  state.sort = 'popular';
  state.onlyDeal = false;
  state.view = 'store';
  $('#search-input').value = '';
  $('#sort-select').value = 'popular';
  renderFilters();
  renderGrid();
}

function filteredGames() {
  let list = games.filter((g) => {
    if (state.view === 'wishlist' && !state.wishlist.includes(g.id)) return false;
    if (state.view === 'library' && !state.library.includes(g.id)) return false;
    if (state.onlyDeal && discountOf(g) <= 0) return false;
    if (state.genres.size && !g.genres.some((t) => state.genres.has(t))) return false;
    if (state.price === 'free' && g.price !== 0) return false;
    if (state.price === 'low' && (g.price === 0 || g.price >= 50)) return false;
    if (state.price === 'mid' && (g.price < 50 || g.price > 100)) return false;
    if (state.price === 'high' && g.price <= 100) return false;
    if (state.rating && g.rating < state.rating) return false;
    if (state.query) {
      const q = state.query.toLowerCase();
      const hay = [g.name, g.en, g.developer, ...g.genres, ...g.tags].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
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

/* ---------------- Grid ---------------- */
function renderGrid() {
  const list = filteredGames();
  const titles = { store: '为你推荐', wishlist: '我的愿望单', library: '我的游戏库' };
  const subs = {
    store: '发现为你精心挑选的冒险',
    wishlist: `已收藏 ${list.length} 款心仪游戏`,
    library: `已拥有 ${list.length} 款游戏，随时开始游玩`
  };
  $('#section-title').textContent = titles[state.view];
  $('#result-count').textContent = subs[state.view];
  $('#game-grid').innerHTML = list.map((g, i) => {
    const d = discountOf(g);
    const wished = state.wishlist.includes(g.id);
    return `<article class="game-card" data-detail="${g.id}" style="animation-delay:${Math.min(i * 45, 360)}ms">
      <div class="card-media">
        <img src="${g.cover}" alt="${g.name} 封面" loading="lazy" />
        ${d > 0 ? `<span class="discount">-${d}%</span>` : (g.price === 0 ? '<span class="discount free-badge">免费</span>' : '')}
        <button class="wish-btn${wished ? ' on' : ''}" data-wish="${g.id}" title="${wished ? '移出愿望单' : '加入愿望单'}">${wished ? '♥' : '♡'}</button>
      </div>
      <div class="card-body">
        <h3 class="card-title">${g.name}</h3>
        <div class="card-tags">${g.tags.slice(0, 3).map((t) => `<span>${t}</span>`).join('')}</div>
        <div class="card-foot">
          <span class="price">${priceHTML(g)}</span>
          <span class="rating${g.rating < 92 ? ' mid' : ''}">${g.rating}%</span>
        </div>
      </div>
    </article>`;
  }).join('');
  $('#empty-state').hidden = list.length > 0;
  document.querySelectorAll('.main-nav a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#store' && state.view === 'store'));
}

function renderCharts() {
  const top = [...games].sort((a, b) => b.reviews - a.reviews).slice(0, 5);
  $('#chart-list').innerHTML = top.map((g) => `<li data-detail="${g.id}">
    <img src="${g.cover}" alt="" />
    <div class="chart-info"><b>${g.name}</b><span>${(g.reviews / 1000).toFixed(1)}k 条评价</span></div>
    <span style="font-size:11px;color:var(--muted)">¥${g.price}</span>
  </li>`).join('');
}

/* ---------------- Detail modal ---------------- */
function openDetail(id) {
  const g = gameById(id);
  if (!g) return;
  const d = discountOf(g);
  const wished = state.wishlist.includes(g.id);
  $('#detail-content').innerHTML = `
    <div class="detail-hero"><img src="${g.cover}" alt="${g.name}" /></div>
    <div class="detail-main">
      <h2 id="detail-title">${g.name}</h2>
      <div class="detail-en">${g.en}</div>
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
        <button class="btn btn-primary" data-add="${g.id}">${state.library.includes(g.id) ? '已在库中 · 查看库' : (g.price === 0 ? '免费获取' : '加入购物车')}</button>
      </div>
    </div>`;
  $('#detail-modal').hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeDetail() {
  $('#detail-modal').hidden = true;
  document.body.style.overflow = '';
}

/* ---------------- Cart ---------------- */
function openDrawer() {
  renderCart();
  $('#cart-drawer').classList.add('open');
  $('#cart-drawer').setAttribute('aria-hidden', 'false');
  $('#drawer-backdrop').hidden = false;
}
function closeDrawer() {
  $('#cart-drawer').classList.remove('open');
  $('#cart-drawer').setAttribute('aria-hidden', 'true');
  $('#drawer-backdrop').hidden = true;
}
function renderCart() {
  const items = state.cart.map(gameById).filter(Boolean);
  $('#drawer-count').textContent = `(${items.length})`;
  $('#cart-items').innerHTML = items.length ? items.map((g) => `<div class="cart-item">
    <img src="${g.cover}" alt="" />
    <div class="cart-item-info"><b>${g.name}</b><span>${g.genres[0]} · 数字版</span></div>
    <div class="cart-item-right"><b>¥${g.price}</b><button data-remove="${g.id}">移除</button></div>
  </div>`).join('') : '<div class="cart-empty"><div>🛒</div><p>购物车还是空的<br />去发现喜欢的游戏吧</p></div>';
  $('#cart-total').textContent = '¥' + items.reduce((sum, g) => sum + g.price, 0);
  $('#checkout-btn').disabled = items.length === 0;
  $('#checkout-btn').style.opacity = items.length ? '1' : '.5';
}

/* ---------------- Actions ---------------- */
function toggleWish(id) {
  const idx = state.wishlist.indexOf(id);
  const g = gameById(id);
  if (idx >= 0) { state.wishlist.splice(idx, 1); toast(`已从愿望单移除「${g.name}」`); }
  else { state.wishlist.push(id); toast(`已将「${g.name}」加入愿望单`, 'success'); }
  persist();
  renderGrid();
  setHero(state.heroIndex);
  if (!$('#detail-modal').hidden) openDetail(id);
}
function addToCart(id) {
  const g = gameById(id);
  if (state.library.includes(id)) { state.view = 'library'; renderGrid(); closeDetail(); toast(`「${g.name}」已在你的游戏库中`, 'success'); return; }
  if (g.price === 0) { buyNow(id); return; }
  if (state.cart.includes(id)) { toast('这款游戏已经在购物车里了', 'warn'); openDrawer(); return; }
  state.cart.push(id);
  persist();
  renderCart();
  toast(`「${g.name}」已加入购物车`, 'success');
  closeDetail();
  openDrawer();
}
function buyNow(id) {
  const g = gameById(id);
  if (!state.library.includes(id)) state.library.push(id);
  state.cart = state.cart.filter((x) => x !== id);
  persist();
  closeDetail();
  toast(g.price === 0 ? `「${g.name}」已免费添加到游戏库` : `购买成功！「${g.name}」已加入游戏库`, 'success');
  state.view = 'library';
  renderGrid();
  window.scrollTo({ top: document.querySelector('#store').offsetTop - 100, behavior: 'smooth' });
}
function checkout() {
  if (!state.cart.length) return;
  const count = state.cart.length;
  state.cart.forEach((id) => { if (!state.library.includes(id)) state.library.push(id); });
  state.cart = [];
  persist();
  closeDrawer();
  toast(`结算成功，${count} 款游戏已加入游戏库`, 'success');
  state.view = 'library';
  renderGrid();
  window.scrollTo({ top: document.querySelector('#store').offsetTop - 100, behavior: 'smooth' });
}

/* ---------------- Events ---------------- */
document.addEventListener('click', (e) => {
  const wish = e.target.closest('[data-wish]');
  if (wish) { e.stopPropagation(); toggleWish(wish.dataset.wish); return; }

  const add = e.target.closest('[data-add]');
  if (add) { addToCart(add.dataset.add); return; }

  const remove = e.target.closest('[data-remove]');
  if (remove) {
    state.cart = state.cart.filter((x) => x !== remove.dataset.remove);
    persist(); renderCart(); toast('已从购物车移除'); return;
  }

  const detail = e.target.closest('[data-detail]');
  if (detail) { e.preventDefault(); openDetail(detail.dataset.detail); return; }

  const heroDot = e.target.closest('[data-hero]');
  if (heroDot) { setHero(Number(heroDot.dataset.hero)); resetHeroTimer(); return; }

  const quick = e.target.closest('[data-quick]');
  if (quick) {
    e.preventDefault();
    state.view = 'store';
    state.genres.clear();
    state.price = 'all';
    state.rating = 0;
    state.onlyDeal = false;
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
  if (toastBtn) { e.preventDefault(); toast(toastBtn.dataset.toast, 'warn'); return; }

});

$('#search-input').addEventListener('input', (e) => {
  state.query = e.target.value.trim();
  state.view = 'store';
  renderGrid();
});
$('#sort-select').addEventListener('change', (e) => { state.sort = e.target.value; renderGrid(); });
$('#genre-filters').addEventListener('change', (e) => {
  if (e.target.type === 'checkbox') {
    e.target.checked ? state.genres.add(e.target.value) : state.genres.delete(e.target.value);
    renderGrid();
  }
});
$('#price-filters').addEventListener('change', (e) => { state.price = e.target.value; renderGrid(); });
$('#rating-filters').addEventListener('change', (e) => { state.rating = Number(e.target.value); renderGrid(); });
$('#reset-filters').addEventListener('click', resetFilters);
$('#empty-reset').addEventListener('click', resetFilters);

$('#hero-prev').addEventListener('click', () => { setHero(state.heroIndex - 1); resetHeroTimer(); });
$('#hero-next').addEventListener('click', () => { setHero(state.heroIndex + 1); resetHeroTimer(); });
$('#hero').addEventListener('mouseenter', () => clearInterval(heroTimer));
$('#hero').addEventListener('mouseleave', resetHeroTimer);

$('#detail-close').addEventListener('click', closeDetail);
$('#detail-modal').addEventListener('click', (e) => { if (e.target.id === 'detail-modal') closeDetail(); });
$('#btn-cart').addEventListener('click', openDrawer);
$('#drawer-close').addEventListener('click', closeDrawer);
$('#drawer-backdrop').addEventListener('click', closeDrawer);
$('#checkout-btn').addEventListener('click', checkout);

$('#btn-wishlist').addEventListener('click', () => {
  state.view = state.view === 'wishlist' ? 'store' : 'wishlist';
  renderGrid();
  document.querySelector('#store').scrollIntoView({ behavior: 'smooth' });
});
$('#btn-library').addEventListener('click', () => {
  state.view = state.view === 'library' ? 'store' : 'library';
  renderGrid();
  document.querySelector('#store').scrollIntoView({ behavior: 'smooth' });
});
$('#btn-login').addEventListener('click', () => toast('演示站点暂未开放登录功能', 'warn'));
document.querySelectorAll('.main-nav a').forEach((a) => a.addEventListener('click', () => {
  if (a.getAttribute('href') !== '#store') return;
  state.view = 'store';
  setTimeout(renderGrid, 0);
}));

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeDetail(); closeDrawer(); }
  if (e.key === '/' && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
    e.preventDefault(); $('#search-input').focus();
  }
});

/* ---------------- Init ---------------- */
renderHero();
renderFilters();
renderGrid();
renderCharts();
updateBadges();
})();
