'use strict';
// Mô hình tính thời lượng xem theo tab (MÔ PHỎNG TRÊN MÔ HÌNH, không phải đo trên người dùng thật).
// Một "thế giới" (world) chạy từng giây theo kịch bản thao tác; đồng thời các sự kiện được đưa vào
// ĐÚNG module/hakiextendsion/service_worker.js (qua harness với chrome giả và đồng hồ giả), nên chuỗi
// postMessage dùng cho S1/S2 là chuỗi mà mã sản phẩm thật sự phát ra.
const path = require('path');
const { createEnv, flush } = require('../service-worker-tests/harness');
const { noDedupe, original } = require('../service-worker-tests/variants');

const BASE_MS = 1_700_000_000_000;
function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const host = (u) => new URL(u).hostname;

// ----------------------------------------------------------------------------- kịch bản
// Mỗi kịch bản: setup (cửa sổ/tab ban đầu, nạp service worker tại t=0), ops (thao tác người dùng), T (giây).
// Thao tác: openWin, newTab, activate, navigate, spa, focusWin, blur, closeWin, audible, away, back, lock, unlock, passive.
function builder() {
  const ops = []; let t = 0;
  const api = { ops, get t() { return t; }, wait(d) { t += d; return api; }, op(o) { ops.push(Object.assign({ t }, o)); return api; } };
  return api;
}
function buildScenarios() {
  const S = [];
  const A = 'https://news.example/home', B = 'https://video.example/watch?v=1', C = 'https://mail.example/inbox';
  const titles = { [A]: 'Tin tuc - Trang chu', [B]: 'Video 1', [C]: 'Thu den' };
  // 1. chuyển tab nhanh (3 tab, 30 lần chuyển, thời gian lưu lại 2-14 s, hạt giống 1)
  {
    const b = builder(); const rnd = mulberry32(1); const ids = [1, 2, 3]; let cur = 0;
    b.wait(Math.round(2 + rnd() * 12));
    for (let i = 0; i < 30; i++) {
      let nx; do { nx = Math.floor(rnd() * 3); } while (nx === cur); cur = nx;
      b.op({ op: 'activate', tab: ids[cur] }).wait(Math.round(2 + rnd() * 12));
    }
    S.push({ id: 'rapid_switch', name: 'Chuyển tab nhanh', T: b.t, ops: b.ops, titles,
      setup: { windows: [{ id: 1, focused: true, active: 1, tabs: [{ id: 1, url: A }, { id: 2, url: B }, { id: 3, url: C }] }] } });
  }
  // 2. đọc lâu một tab (600 s) rồi mở tab cùng tên miền (60 s)
  {
    const L = 'https://blog.example/post/long', R = 'https://blog.example/archive';
    const b = builder(); b.wait(600).op({ op: 'newTab', tab: 2, win: 1, url: R }).wait(60);
    S.push({ id: 'long_read', name: 'Đọc lâu một tab', T: b.t, ops: b.ops, titles: { [L]: 'Bai dai', [R]: 'Luu tru blog' },
      setup: { windows: [{ id: 1, focused: true, active: 1, tabs: [{ id: 1, url: L }] }] } });
  }
  // 3. điều hướng SPA nhiều lần trong một tab (12 bước, 8-40 s, có quay lại URL cũ); tiêu đề lẻ dùng chung
  {
    const seq = [1, 2, 3, 2, 4, 5, 1, 6, 7, 8, 3, 9]; const rnd = mulberry32(3);
    const url = (k) => 'https://spa.example/video/' + k; const tt = {};
    for (let k = 1; k <= 9; k++) tt[url(k)] = k % 2 ? 'SPA App' : 'Video ' + k;
    const b = builder(); b.wait(Math.round(8 + rnd() * 32));
    for (let i = 1; i < seq.length; i++) { b.op({ op: 'spa', tab: 1, url: url(seq[i]) }).wait(Math.round(8 + rnd() * 32)); }
    S.push({ id: 'spa_nav', name: 'Điều hướng SPA', T: b.t, ops: b.ops, titles: tt,
      setup: { windows: [{ id: 1, focused: true, active: 1, tabs: [{ id: 1, url: url(seq[0]) }] }] } });
  }
  // 4. nhiều cửa sổ: chuyển tiêu điểm giữa W1 (tab A, B) và W2 (tab C)
  {
    const b = builder();
    b.wait(40).op({ op: 'focusWin', win: 2 }).wait(30).op({ op: 'focusWin', win: 1 }).wait(25)
      .op({ op: 'activate', tab: 2 }).wait(30).op({ op: 'focusWin', win: 2 }).wait(20).op({ op: 'focusWin', win: 1 }).wait(40)
      .op({ op: 'activate', tab: 1 }).wait(15).op({ op: 'focusWin', win: 2 }).wait(35).op({ op: 'focusWin', win: 1 }).wait(20);
    S.push({ id: 'multi_window', name: 'Nhiều cửa sổ', T: b.t, ops: b.ops, titles,
      setup: { windows: [{ id: 1, focused: true, active: 1, tabs: [{ id: 1, url: A }, { id: 2, url: B }] }, { id: 2, focused: false, active: 3, tabs: [{ id: 3, url: C }] }] } });
  }
  // 5. rời trình duyệt sang ứng dụng khác (mất tiêu điểm) rồi quay lại
  {
    const D = 'https://doc.example/page';
    const b = builder();
    b.wait(60).op({ op: 'blur' }).wait(180).op({ op: 'focusWin', win: 1 }).wait(90).op({ op: 'blur' }).wait(120).op({ op: 'focusWin', win: 1 }).wait(40);
    S.push({ id: 'app_switch', name: 'Rời sang ứng dụng khác', T: b.t, ops: b.ops, titles: { [D]: 'Tai lieu' },
      setup: { windows: [{ id: 1, focused: true, active: 1, tabs: [{ id: 1, url: D }] }] } });
  }
  // 6. người dùng bỏ đi 5 phút (trình duyệt vẫn giữ tiêu điểm)
  {
    const D = 'https://doc.example/page';
    const b = builder(); b.wait(60).op({ op: 'away' }).wait(300).op({ op: 'back' }).wait(60);
    S.push({ id: 'away_5min', name: 'Bỏ đi 5 phút', T: b.t, ops: b.ops, titles: { [D]: 'Tai lieu' },
      setup: { windows: [{ id: 1, focused: true, active: 1, tabs: [{ id: 1, url: D }] }] } });
  }
  // 7. khóa màn hình 4 phút
  {
    const D = 'https://doc.example/page';
    const b = builder(); b.wait(60).op({ op: 'lock' }).wait(240).op({ op: 'unlock' }).wait(60);
    S.push({ id: 'screen_lock', name: 'Khóa màn hình', T: b.t, ops: b.ops, titles: { [D]: 'Tai lieu' },
      setup: { windows: [{ id: 1, focused: true, active: 1, tabs: [{ id: 1, url: D }] }] } });
  }
  // 8. tab nền phát nhạc: M phát 30 s ở tiền cảnh, rồi mở R đọc 300 s trong khi M phát nền
  {
    const M = 'https://music.example/playlist', R = 'https://wiki.example/page';
    const b = builder(); b.wait(30).op({ op: 'newTab', tab: 2, win: 1, url: R }).wait(300);
    S.push({ id: 'bg_music', name: 'Tab nền phát nhạc', T: b.t, ops: b.ops, titles: { [M]: 'Danh sach phat', [R]: 'Bai wiki' },
      setup: { windows: [{ id: 1, focused: true, active: 1, tabs: [{ id: 1, url: M, audible: true }] }] } });
  }
  // 9. ẩn danh: A 30 s, cửa sổ ẩn danh I 120 s, đóng rồi quay lại A 30 s
  {
    const I = 'https://private.example/x', D = 'https://doc.example/page';
    const b = builder(); b.wait(30).op({ op: 'openWin', win: 2, tab: 2, url: I, incognito: true }).wait(120).op({ op: 'closeWin', win: 2, focus: 1 }).wait(30);
    S.push({ id: 'incognito', name: 'Ẩn danh', T: b.t, ops: b.ops, titles: { [I]: 'Rieng tu', [D]: 'Tai lieu' },
      setup: { windows: [{ id: 1, focused: true, active: 1, tabs: [{ id: 1, url: D }] }] } });
  }
  // 10. xem video thụ động 600 s, không có đầu vào, tab phát tiếng
  {
    const V = 'https://video.example/watch?v=99';
    const b = builder(); b.op({ op: 'passive', on: true }).wait(600);
    S.push({ id: 'passive_watch', name: 'Xem thụ động', T: b.t, ops: b.ops, titles: { [V]: 'Video 99' },
      setup: { windows: [{ id: 1, focused: true, active: 1, tabs: [{ id: 1, url: V, audible: true }] }] } });
  }
  // điền tiêu đề mặc định cho tab chưa có
  for (const sc of S) for (const w of sc.setup.windows) for (const tb of w.tabs) { if (!sc.titles[tb.url]) sc.titles[tb.url] = 'Trang ' + host(tb.url); }
  return S;
}

// ----------------------------------------------------------------------------- thế giới + service worker thật
async function play(sc, swSrc, opts = {}) {
  const incAllowed = !!opts.incAllowed;
  const env = createEnv({ src: swSrc });
  let clock = BASE_MS;
  const FakeDate = function () { }; FakeDate.now = () => clock; env.ctx.Date = FakeDate;
  const W = new Map(), TABS = new Map(); // world
  let focused = null, presence = 'present', passive = false, lastInputS = 0, seenFocus = true;
  const titleOf = (u) => sc.titles[u] || ('Trang ' + host(u));
  const visits = [], open = new Map(), navs = [];
  const world = { truthUrl: [], fgUrl: [], seenFocus: [], lastInput: [], locked: [], audFg: [], audibleCount: [], navs, visits };
  // thiết lập
  for (const w of sc.setup.windows) {
    W.set(w.id, { id: w.id, incognito: false, tabs: w.tabs.map(t => t.id), active: w.active });
    for (const t of w.tabs) { const o = { id: t.id, url: t.url, windowId: w.id, incognito: false, audible: !!t.audible }; TABS.set(t.id, o); }
    if (w.focused) focused = w.id;
  }
  const vis = (id) => !TABS.get(id).incognito || incAllowed; // tiện ích có thấy không
  const syncEnv = () => {
    env.tabs.clear(); env.windows.length = 0;
    for (const w of W.values()) {
      if (w.incognito && !incAllowed) continue;
      env.windows.push({ id: w.id, focused: focused === w.id, type: 'normal' });
      for (const id of w.tabs) { const t = TABS.get(id); env.tabs.set(id, { id, url: t.url, title: titleOf(t.url), windowId: w.id, active: w.active === id, incognito: t.incognito, audible: t.audible }); }
    }
  };
  const startVisit = (tab, s, dns = true) => { const t = TABS.get(tab); if (open.has(tab)) endVisit(tab, s); if (dns) navs.push({ t: s, domain: host(t.url) }); open.set(tab, { url: t.url, start: s, incognito: t.incognito }); };
  const endVisit = (tab, s) => { const v = open.get(tab); if (!v) return; open.delete(tab); visits.push({ url: v.url, start: v.start, end: s, incognito: v.incognito }); };
  clock = BASE_MS; syncEnv(); await env.load(); // scanFocusedWindow tại t=0
  // tab nền nạp sẵn trước lúc quan sát: lịch sử có lượt truy cập, nhưng DNS không thấy truy vấn mới (đã có trong bộ đệm)
  for (const t of TABS.values()) startVisit(t.id, 0, t.windowId === focused && W.get(t.windowId).active === t.id);
  const fire = async (name, ...a) => { env.ev[name].fire(...a); await flush(); };
  const sees = (winId) => W.get(winId) && (!W.get(winId).incognito || incAllowed);
  const ops = sc.ops.slice().sort((a, b) => a.t - b.t);
  let oi = 0;
  for (let s = 0; s < sc.T; s++) {
    clock = BASE_MS + s * 1000;
    while (oi < ops.length && ops[oi].t === s) {
      const o = ops[oi++];
      if (o.op === 'openWin') {
        const prevFocus = focused;
        W.set(o.win, { id: o.win, incognito: !!o.incognito, tabs: [o.tab], active: o.tab });
        TABS.set(o.tab, { id: o.tab, url: o.url, windowId: o.win, incognito: !!o.incognito, audible: false });
        focused = o.win; startVisit(o.tab, s); syncEnv();
        if (sees(o.win)) {
          await fire('winOnFocus', o.win);
          await fire('navCommitted', { tabId: o.tab, frameId: 0 });
          const tb = env.tabs.get(o.tab); await fire('tabsOnUpdated', o.tab, { url: tb.url }, tb); await fire('tabsOnUpdated', o.tab, { status: 'complete' }, tb);
        }
        if (W.get(o.win).incognito && !incAllowed) seenFocus = seenFocus; // không phát sự kiện
        else seenFocus = true;
        void prevFocus; lastInputS = s;
      } else if (o.op === 'newTab') {
        const w = W.get(o.win); const prev = TABS.get(w.active);
        w.tabs.push(o.tab); w.active = o.tab;
        TABS.set(o.tab, { id: o.tab, url: o.url, windowId: o.win, incognito: w.incognito, audible: false }); void prev;
        startVisit(o.tab, s); syncEnv();
        if (sees(o.win)) {
          await fire('tabsOnActivated', { tabId: o.tab });
          await fire('navCommitted', { tabId: o.tab, frameId: 0 });
          const tb = env.tabs.get(o.tab); await fire('tabsOnUpdated', o.tab, { url: tb.url }, tb); await fire('tabsOnUpdated', o.tab, { status: 'complete' }, tb);
        }
        lastInputS = s;
      } else if (o.op === 'activate') {
        const t = TABS.get(o.tab); const w = W.get(t.windowId); w.active = o.tab; syncEnv();
        if (sees(w.id)) await fire('tabsOnActivated', { tabId: o.tab });
        lastInputS = s;
      } else if (o.op === 'navigate' || o.op === 'spa') {
        const t = TABS.get(o.tab); t.url = o.url; startVisit(o.tab, s); syncEnv();
        if (vis(o.tab)) {
          const tb = env.tabs.get(o.tab);
          if (o.op === 'navigate') { await fire('navCommitted', { tabId: o.tab, frameId: 0 }); await fire('tabsOnUpdated', o.tab, { url: tb.url }, tb); await fire('tabsOnUpdated', o.tab, { status: 'complete' }, tb); }
          else { await fire('navHistory', { tabId: o.tab, frameId: 0 }); await fire('tabsOnUpdated', o.tab, { url: tb.url }, tb); }
        }
        lastInputS = s;
      } else if (o.op === 'focusWin') {
        focused = o.win; syncEnv();
        if (sees(o.win)) { await fire('winOnFocus', o.win); seenFocus = true; }
        lastInputS = s;
      } else if (o.op === 'blur') {
        const wasInc = focused !== null && W.get(focused).incognito && !incAllowed;
        focused = null; syncEnv();
        if (!wasInc) { await fire('winOnFocus', -1); seenFocus = false; }
        lastInputS = s;
      } else if (o.op === 'closeWin') {
        const w = W.get(o.win);
        for (const id of w.tabs) { endVisit(id, s); TABS.delete(id); }
        const visible = !(w.incognito && !incAllowed);
        W.delete(o.win); focused = o.focus; syncEnv();
        if (visible) for (const id of w.tabs) await fire('tabsOnRemoved', id, {});
        await fire('winOnFocus', o.focus); seenFocus = true; lastInputS = s;
      } else if (o.op === 'audible') { TABS.get(o.tab).audible = o.on; syncEnv(); }
      else if (o.op === 'away') { presence = 'away'; lastInputS = s; }
      else if (o.op === 'back') { presence = 'present'; lastInputS = s; }
      else if (o.op === 'lock') { presence = 'locked'; lastInputS = s; }
      else if (o.op === 'unlock') { presence = 'present'; lastInputS = s; }
      else if (o.op === 'passive') { passive = o.on; }
      else throw new Error('op lạ ' + o.op);
    }
    if (presence === 'present' && !passive) lastInputS = s;
    const fw = focused === null ? null : W.get(focused);
    const fgTab = fw ? TABS.get(fw.active) : null;
    world.truthUrl.push(presence === 'present' && fgTab ? fgTab.url : null);
    world.fgUrl.push(presence !== 'locked' && fgTab ? fgTab.url : null);
    world.seenFocus.push(seenFocus); world.lastInput.push(lastInputS); world.locked.push(presence === 'locked');
    world.audFg.push(!!(fgTab && fgTab.audible));
  }
  for (const id of [...open.keys()]) { const v = open.get(id); visits.push({ url: v.url, start: v.start, end: null, incognito: v.incognito }); }
  const posts = env.posts.map(p => ({ t: Math.round((p.timestamp - BASE_MS) / 1000), url: p.url, tabId: p.tabId, windowId: p.windowId, type: p.type }));
  return { world, posts, listenerKinds: Object.keys(env.ev) };
}

// ----------------------------------------------------------------------------- nhãn theo giây của từng chiến lược
const lastPostLabel = (posts, T) => { const out = new Array(T).fill(null); let j = 0, cur = null; for (let s = 0; s < T; s++) { while (j < posts.length && posts[j].t <= s) { const q = posts[j++]; cur = q.type === 'focusLost' ? null : q.url; } out[s] = cur; } return out; };

function s1Labels(posts, T) { return lastPostLabel(posts, T); }
function s2Labels(posts, world, T, idleT, audibleExempt) {
  const base = lastPostLabel(posts, T);
  return base.map((u, s) => {
    if (!world.seenFocus[s]) return null;
    if (world.locked[s]) return null;
    const idle = s - world.lastInput[s] >= idleT;
    if (idle && !(audibleExempt && world.audFg[s])) return null;
    return u;
  });
}
function titleOfMode(sc, u, mode) { return mode === 'unique' ? sc.titles[u] + ' | ' + u : mode === 'domain' ? host(u) : sc.titles[u]; }
function allPages(sc) { return Object.keys(sc.titles); }
function s3Labels(sc, world, T, N, offset, mode) {
  const byTitle = new Map(); for (const u of allPages(sc)) { const t = titleOfMode(sc, u, mode); if (!byTitle.has(t)) byTitle.set(t, []); byTitle.get(t).push(u); }
  const url = new Array(T).fill(null), dom = new Array(T).fill(null);
  for (let s = offset; s < T; s++) {
    const p = offset + Math.floor((s - offset) / N) * N; const u = world.fgUrl[p];
    if (u === null) continue;
    const cands = byTitle.get(titleOfMode(sc, u, mode));
    if (cands.length === 1) { url[s] = cands[0]; dom[s] = host(cands[0]); }
    else { url[s] = 'title?:' + titleOfMode(sc, u, mode); const hs = new Set(cands.map(host)); dom[s] = hs.size === 1 ? [...hs][0] : null; }
  }
  return { url, dom };
}
function s4Labels(world, T, ttl, pDoh, lambdaPerMin, seed) {
  const rnd = mulberry32(seed * 7919 + 13); const cache = new Map(); const q = [];
  for (const n of world.navs.slice().sort((a, b) => a.t - b.t)) {
    const exp = cache.get(n.domain);
    if (exp === undefined || exp <= n.t) { cache.set(n.domain, n.t + ttl); if (rnd() >= pDoh) q.push({ t: n.t, d: n.domain }); }
  }
  if (lambdaPerMin > 0) { let t = 0; for (;;) { t += -Math.log(1 - rnd()) / (lambdaPerMin / 60); if (t >= T) break; if (rnd() >= pDoh) q.push({ t: Math.floor(t), d: 'thirdparty-' + Math.floor(rnd() * 20) + '.example' }); } }
  q.sort((a, b) => a.t - b.t);
  const dom = new Array(T).fill(null); let j = 0, cur = null;
  for (let s = 0; s < T; s++) { while (j < q.length && q[j].t <= s) cur = q[j++].d; dom[s] = cur; }
  return { url: dom.map(d => d === null ? null : 'dns:' + d), dom };
}
// S5: lịch sử trình duyệt. dW: độ trễ ghi hàng; dD: độ trễ visit_duration xuất hiện sau khi rời trang.
function s5Eval(world, T, dW, dD, flush) {
  const vs = world.visits.filter(v => !v.incognito); // ẩn danh không ghi lịch sử (đo E3)
  const totals = {};
  for (const v of vs) {
    const end = v.end === null ? (flush ? T : null) : v.end;
    if (end === null) continue;
    if (!flush && end + dD > T) continue;
    totals[v.url] = (totals[v.url] || 0) + Math.round(end - v.start);
  }
  const url = new Array(T).fill(null);
  for (let s = 0; s < T; s++) {
    let best = null;
    for (const v of vs) {
      if (v.start + dW > s) continue; if (v.end !== null && v.end + dD <= s) continue;
      if (best === null || v.start > best.start) best = v;
    }
    url[s] = best ? best.url : null;
  }
  return { totals, url, dom: url.map(u => u === null ? null : host(u)) };
}

// ----------------------------------------------------------------------------- chỉ số
function totalsOf(lab) { const m = {}; for (const x of lab) if (x !== null) m[x] = (m[x] || 0) + 1; return m; }
function domTotals(urlTot) { const m = {}; for (const [u, v] of Object.entries(urlTot)) { const d = u.startsWith('dns:') ? u.slice(4) : u.startsWith('title?:') ? '?' : host(u); m[d] = (m[d] || 0) + v; } return m; }
function level(truthArr, estTotals, truthTotals, labArr) {
  const keys = new Set([...Object.keys(truthTotals), ...Object.keys(estTotals)]);
  let O = 0, U = 0, M = 0, Est = 0, Tr = 0;
  for (const k of keys) { const t = truthTotals[k] || 0, e = estTotals[k] || 0; O += Math.max(0, e - t); U += Math.max(0, t - e); M += Math.min(t, e); Est += e; Tr += t; }
  const r = { O, U, M, Est, Tr, corr: 0, swap: 0, phan: 0, miss: 0, latStart: [], latStop: [], trans: 0, stopTrans: 0, stopDet: 0, startTrans: 0, startDet: 0 };
  if (labArr) {
    for (let s = 0; s < truthArr.length; s++) {
      const t = truthArr[s], x = labArr[s];
      if (t !== null) { if (x === null) r.miss++; else if (x === t) r.corr++; else r.swap++; } else if (x !== null) r.phan++;
    }
    const T = truthArr.length;
    for (let s = 1; s < T; s++) {
      if (truthArr[s] === truthArr[s - 1]) continue;
      let e = s + 1; while (e < T && truthArr[e] === truthArr[s]) e++;
      let d = -1; for (let q = s; q < e; q++) if (labArr[q] === truthArr[s]) { d = q - s; break; }
      r.trans++;
      if (truthArr[s] === null) { r.stopTrans++; if (d >= 0) { r.stopDet++; r.latStop.push(d); } }
      else { r.startTrans++; if (d >= 0) { r.startDet++; r.latStart.push(d); } }
    }
  }
  return r;
}
function mergeLevel(a, b) {
  if (!a) return { ...b, latStart: b.latStart.slice(), latStop: b.latStop.slice() };
  const o = { ...a }; for (const k of Object.keys(b)) { if (k === 'latStart' || k === 'latStop') o[k] = a[k].concat(b[k]); else o[k] = a[k] + b[k]; } return o;
}
const med = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const p95 = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]; };
function finLevel(r) {
  const pc = (x, d) => d > 0 ? 100 * x / d : null;
  const hasLab = r.trans > 0 || r.corr + r.swap + r.phan + r.miss > 0;
  return {
    truthSeconds: r.Tr, estSeconds: r.Est, overSeconds: r.O, underSeconds: r.U,
    absErrPct: pc(r.O + r.U, r.Tr), overPct: pc(r.O, r.Tr), underPct: pc(r.U, r.Tr),
    coveragePct: pc(r.M, r.Tr), misattributedSharePct: pc(r.Est - r.M, r.Est),
    timeline: hasLab ? { correctPct: pc(r.corr, r.Tr), swapPct: pc(r.swap, r.Tr), missedPct: pc(r.miss, r.Tr), phantomPct: pc(r.phan, r.Tr) } : null,
    latency: hasLab ? { transitions: r.trans, startTransitions: r.startTrans, startDetectedPct: pc(r.startDet, r.startTrans), stopTransitions: r.stopTrans, stopDetectedPct: pc(r.stopDet, r.stopTrans), startMedianS: med(r.latStart), startMeanS: mean(r.latStart), startP95S: p95(r.latStart), stopMedianS: med(r.latStop), stopMeanS: mean(r.latStop) } : null,
  };
}
function pairSep(truthUrlTotals, estUrlTotals, thr = 0.5) {
  const urls = Object.keys(truthUrlTotals); let pairs = 0, ok = 0; const rec = [];
  const recovery = (u) => Math.min(truthUrlTotals[u], estUrlTotals[u] || 0) / truthUrlTotals[u];
  for (let i = 0; i < urls.length; i++) for (let j = i + 1; j < urls.length; j++) {
    if (host(urls[i]) !== host(urls[j])) continue; pairs++;
    const a = recovery(urls[i]), b = recovery(urls[j]); rec.push((a + b) / 2); if (a >= thr && b >= thr) ok++;
  }
  return { pairs, ok, rec };
}
module.exports = { buildScenarios, play, s1Labels, s2Labels, s3Labels, s4Labels, s5Eval, totalsOf, domTotals, level, mergeLevel, finLevel, pairSep, noDedupe, original, host, mulberry32 };
