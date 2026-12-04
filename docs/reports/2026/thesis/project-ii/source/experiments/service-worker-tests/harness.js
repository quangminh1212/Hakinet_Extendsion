'use strict';
// Harness: nạp module/hakiextendsion/service_worker.js nguyên văn vào một ngữ cảnh vm
// với đối tượng chrome/browser giả (tabs, windows, webNavigation, runtime.connectNative).
const vm = require('vm');
const fs = require('fs');
const path = require('path');
// Có thể trỏ sang bản nguồn khác (bản vá, bản ablation) qua biến môi trường HAKINET_SW_PATH.
const SW_PATH = process.env.HAKINET_SW_PATH
  ? path.resolve(process.env.HAKINET_SW_PATH)
  : path.resolve(__dirname, '../../../../../../../../module/hakiextendsion/service_worker.js');
const SW_SRC = fs.readFileSync(SW_PATH, 'utf8');

function makeEvent() {
  const ls = [];
  return { addListener: f => ls.push(f), fire: (...a) => ls.map(f => f(...a)), count: () => ls.length };
}
const flush = async () => { for (let i = 0; i < 5; i++) await new Promise(r => setImmediate(r)); };

function createEnv(opts = {}) {
  const env = {
    tabs: new Map(), windows: [], posts: [], ports: [], connectCalls: 0, warnings: [],
    connectFailTimes: opts.connectFailTimes || 0, postThrowTimes: opts.postThrowTimes || 0,
    windowsGetAllThrows: false,
  };
  const ev = {};
  ['tabsOnActivated', 'tabsOnUpdated', 'tabsOnReplaced', 'tabsOnRemoved', 'winOnFocus',
    'navCommitted', 'navHistory', 'onInstalled', 'onStartup'].forEach(k => { ev[k] = makeEvent(); });
  env.ev = ev;
  const api = {
    runtime: {
      connectNative(name) {
        env.connectCalls++; env.lastHostName = name;
        if (env.connectFailTimes > 0) { env.connectFailTimes--; throw new Error('Native host has exited / not found'); }
        const port = {
          onDisconnect: makeEvent(), disconnected: false,
          postMessage(m) {
            if (env.postThrowTimes > 0) { env.postThrowTimes--; throw new Error('port closed'); }
            env.posts.push(JSON.parse(JSON.stringify(m)));
          },
          disconnect() { port.disconnected = true; },
        };
        env.ports.push(port); return port;
      },
      onInstalled: ev.onInstalled, onStartup: ev.onStartup,
    },
    tabs: {
      async get(id) { if (!env.tabs.has(id)) throw new Error('No tab with id'); return env.tabs.get(id); },
      async query(q) { return [...env.tabs.values()].filter(t => t.active === q.active && t.windowId === q.windowId); },
      onActivated: ev.tabsOnActivated, onUpdated: ev.tabsOnUpdated, onReplaced: ev.tabsOnReplaced, onRemoved: ev.tabsOnRemoved,
    },
    windows: {
      WINDOW_ID_NONE: -1,
      async getAll() { if (env.windowsGetAllThrows) throw new Error('closing'); return env.windows; },
      onFocusChanged: ev.winOnFocus,
    },
    webNavigation: { onCommitted: ev.navCommitted, onHistoryStateUpdated: ev.navHistory },
  };
  env.api = api;
  const ctx = {
    console: { warn: (...a) => env.warnings.push(a.map(String).join(' ')), log() {}, error() {} },
    Date, Number, Map, Promise, JSON, Error, setTimeout,
  };
  ctx.globalThis = ctx;
  if (opts.namespace === 'browser') ctx.browser = api;
  else if (opts.namespace === 'both-chrome-no-runtime') { ctx.chrome = {}; ctx.browser = api; }
  else if (opts.namespace === 'none') { /* không có chrome lẫn browser */ }
  else ctx.chrome = api;
  env.ctx = vm.createContext(ctx);
  env.addTab = t => { env.tabs.set(t.id, t); return t; };
  env.load = async () => { vm.runInContext(opts.src || SW_SRC, env.ctx, { filename: 'service_worker.js' }); await flush(); };
  return env;
}
module.exports = { createEnv, flush, SW_PATH, SW_SRC };
