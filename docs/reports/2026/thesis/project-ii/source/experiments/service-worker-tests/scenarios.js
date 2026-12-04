'use strict';
// E1: ablation khử trùng. Chạy 4 kịch bản tab (chuỗi sự kiện tổng hợp theo thứ tự sự kiện của API
// chrome.tabs / chrome.webNavigation / chrome.windows) trên service_worker.js gốc và bản bỏ khử trùng,
// đếm số sự kiện đưa vào so với số postMessage tới native host.
// Chạy: node service-worker-tests/scenarios.js  ->  results/dedupe-ablation.json
const fs = require('fs');
const path = require('path');
const os = require('os');
const { createEnv, flush } = require('./harness');
const { noDedupe, original } = require('./variants');

const mk = (o = {}) => Object.assign({ id: 1, windowId: 10, active: true, url: 'https://example.com/', title: 'Example' }, o);

// Mỗi kịch bản: hàm async nhận env, trả về số sự kiện đã bắn.
const scenarios = [
  {
    id: 'S1', name: 'Tải một trang mới trong tab đang active',
    desc: 'Với một lần tải trang: onCommitted (frame chính), hai onCommitted của iframe, onUpdated(url), onUpdated(title), onUpdated(status=complete).',
    async run(env) {
      let n = 0; const t = env.addTab(mk({ url: 'https://vi.wikipedia.org/wiki/Hakinet' }));
      const fire = (e, ...a) => { env.ev[e].fire(...a); n++; };
      fire('navCommitted', { tabId: 1, frameId: 0 });
      fire('navCommitted', { tabId: 1, frameId: 3 }); fire('navCommitted', { tabId: 1, frameId: 4 });
      fire('tabsOnUpdated', 1, { url: t.url }, t);
      fire('tabsOnUpdated', 1, { title: t.title }, t);
      fire('tabsOnUpdated', 1, { status: 'complete' }, t);
      await flush(); return n;
    },
  },
  {
    id: 'S2', name: 'Chuyển qua lại giữa hai tab 20 vòng',
    desc: 'Tab 1 và tab 2 cùng cửa sổ, mỗi tab giữ nguyên URL; 40 sự kiện onActivated luân phiên.',
    async run(env) {
      let n = 0; const a = env.addTab(mk({ id: 1, url: 'https://a.example/' })), b = env.addTab(mk({ id: 2, url: 'https://b.example/', active: false }));
      for (let i = 0; i < 20; i++) {
        a.active = false; b.active = true; env.ev.tabsOnActivated.fire({ tabId: 2 }); n++; await flush();
        b.active = false; a.active = true; env.ev.tabsOnActivated.fire({ tabId: 1 }); n++; await flush();
      }
      return n;
    },
  },
  {
    id: 'S3', name: 'Điều hướng trang đơn (SPA) 10 bước kèm 5 lần cập nhật cùng URL',
    desc: 'Mỗi bước pushState: onHistoryStateUpdated(frame chính) rồi onUpdated(url) với URL mới; sau đó 5 onHistoryStateUpdated mà URL không đổi.',
    async run(env) {
      let n = 0; const t = env.addTab(mk({ url: 'https://spa.example/' }));
      for (let i = 1; i <= 10; i++) {
        t.url = 'https://spa.example/video/' + i;
        env.ev.navHistory.fire({ tabId: 1, frameId: 0 }); n++; await flush();
        env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); n++; await flush();
      }
      for (let i = 0; i < 5; i++) { env.ev.navHistory.fire({ tabId: 1, frameId: 0 }); n++; await flush(); }
      return n;
    },
  },
  {
    id: 'S4', name: 'Chuyển tiêu điểm giữa trình duyệt và ứng dụng khác 30 lần',
    desc: 'windows.onFocusChanged luân phiên giữa windowId=10 và WINDOW_ID_NONE (-1), tab active không đổi URL.',
    async run(env) {
      let n = 0; env.addTab(mk());
      for (let i = 0; i < 30; i++) {
        env.ev.winOnFocus.fire(10); n++; await flush();
        env.ev.winOnFocus.fire(-1); n++; await flush();
      }
      return n;
    },
  },
];

async function runVariant(src, sc) {
  const env = createEnv({ src }); await env.load();
  const loadPosts = env.posts.length; // lúc nạp scanFocusedWindow không có cửa sổ nên phải là 0
  const events = await sc.run(env);
  return { events, posts: env.posts.length - loadPosts, urls: env.posts.map(p => p.url) };
}

(async () => {
  const REPS = 20;
  const out = [];
  for (const sc of scenarios) {
    const orig = await runVariant(original(), sc);
    const abl = await runVariant(noDedupe(), sc);
    let stable = true;
    for (let i = 0; i < REPS; i++) {
      const o = await runVariant(original(), sc), a = await runVariant(noDedupe(), sc);
      if (o.posts !== orig.posts || a.posts !== abl.posts || o.events !== orig.events) stable = false;
    }
    out.push({
      id: sc.id, name: sc.name, desc: sc.desc, events: orig.events,
      postsOriginal: orig.posts, postsNoDedupe: abl.posts,
      reductionPercent: abl.posts === 0 ? 0 : +(100 * (abl.posts - orig.posts) / abl.posts).toFixed(1),
      uniqueUrlsOriginal: new Set(orig.urls).size, uniqueUrlsNoDedupe: new Set(abl.urls).size,
      urlSequenceOriginal: orig.urls, repeatsIdentical: stable,
    });
  }
  const doc = {
    experiment: 'E1 dedupe ablation', node: process.version,
    os: `${os.type()} ${os.release()} ${os.arch()}`, cpu: os.cpus()[0].model, repetitions: REPS, warmup: 0,
    note: 'Số đếm xác định (không đo thời gian); chuỗi sự kiện là tổng hợp theo thứ tự sự kiện API, không ghi từ trình duyệt thật.',
    variants: { original: 'baseline/service_worker.v1.0.0.js (bản đã phát hành, đóng băng)', noDedupe: 'bản gốc bỏ khối previousUrl === tab.url (variants.js)' },
    scenarios: out,
  };
  fs.writeFileSync(path.join(__dirname, '../results/dedupe-ablation.json'), JSON.stringify(doc, null, 2), 'utf8');
  out.forEach(o => console.log(o.id, 'events=' + o.events, 'orig=' + o.postsOriginal, 'nodedupe=' + o.postsNoDedupe, 'red%=' + o.reductionPercent, 'stable=' + o.repeatsIdentical));
})();
