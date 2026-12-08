import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const URL_ = 'http://127.0.0.1:8766/';

async function waitTarget(port) {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* 还没起来 */ }
    await sleep(250);
  }
  throw new Error('CDP 目标未就绪');
}

function connect(url) {
  const ws = new WebSocket(url);
  let seq = 0;
  const pending = new Map();
  const errors = [];
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Runtime.exceptionThrown') {
      errors.push(msg.params?.exceptionDetails?.exception?.description || 'unknown exception');
    }
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  });
  const send = (method, params = {}) => new Promise((resolve) => {
    const id = ++seq;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
  return new Promise((resolve) => {
    ws.addEventListener('open', () => resolve({ send, errors, ws }));
  });
}

async function evaluate(ctx, expression) {
  const r = await ctx.send('Runtime.evaluate', {
    expression, returnByValue: true, awaitPromise: true
  });
  if (r.result?.exceptionDetails) {
    throw new Error(r.result.exceptionDetails.exception?.description || 'evaluate failed');
  }
  return r.result?.result?.value;
}

async function run(label, extraArgs, port) {
  const profile = `C:/Users/源/WorkBuddy/2026-12-07-16-42-59/.smoke-${label}`;
  const proc = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
    '--window-size=1440,900', ...extraArgs, URL_
  ], { stdio: 'ignore' });

  const wsUrl = await waitTarget(port);
  const ctx = await connect(wsUrl);
  await ctx.send('Runtime.enable');

  const result = await evaluate(ctx, `(async () => {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    await wait(1800);
    const out = {};
    out.title = document.title;
    out.cards = document.querySelectorAll('.game-card').length;
    out.statGames = document.getElementById('stat-games')?.textContent?.trim();
    out.dealName = document.querySelector('#deal-body strong')?.textContent?.trim();
    out.dealBadge = document.querySelector('#deal-body .deal-badge')?.textContent?.trim();
    out.loginHidden = !!document.getElementById('btn-login')?.hidden;
    out.sdkPresent = !!window.WorkBuddyCloud;
    out.heroTitle = document.getElementById('hero-title')?.textContent?.trim();
    // 游客点收藏：正常模式应弹登录，本地模式应直接写入
    const wish = document.querySelector('[data-wish="neon"]');
    if (wish) wish.click();
    await wait(700);
    out.wishBadge = document.getElementById('wishlist-count')?.textContent?.trim();
    out.authOpen = !document.getElementById('auth-modal')?.hidden;
    // 详情弹窗
    document.querySelector('.game-card')?.click();
    await wait(300);
    out.detailOpen = !document.getElementById('detail-modal')?.hidden;

    // 本地模式：完整走一遍加购 → 结算 → 入库 → 订单快照
    if (!out.sdkPresent) {
      document.querySelector('#detail-content [data-add]')?.click();
      await wait(600);
      out.cartBadge = document.getElementById('cart-count')?.textContent?.trim();
      document.getElementById('btn-cart')?.click();
      await wait(200);
      out.drawerOpen = document.getElementById('cart-drawer')?.classList.contains('open');
      document.getElementById('checkout-btn')?.click();
      await wait(900);
      out.libraryTitle = document.getElementById('section-title')?.textContent?.trim();
      out.libCards = document.querySelectorAll('.game-card').length;
      document.getElementById('btn-orders')?.click();
      await wait(400);
      out.ordersShown = !document.getElementById('orders-modal')?.hidden;
      out.orderText = document.getElementById('orders-content')?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 80);
    }
    return out;
  })()`);

  const errors = ctx.errors.filter((e) => !/favicon|ERR_|net::/i.test(e));
  proc.kill();
  return { label, ...result, jsErrors: errors };
}

const normal = await run('normal', [], 9332);
const fallback = await run('fallback', ['--host-resolver-rules=MAP cdn.jsdelivr.net 127.0.0.1'], 9333);

console.log(JSON.stringify({ normal, fallback }, null, 2));
