'use strict';
const { createEnv, flush } = require('./harness');
const fs = require('fs');
const path = require('path');

const cases = [];
function T(id, group, goal, input, expected, fn) { cases.push({ id, group, goal, input, expected, fn }); }
const tab = (o = {}) => Object.assign({ id: 1, windowId: 10, active: true, url: 'https://example.com/', title: 'Example' }, o);
const urls = env => env.posts.map(p => p.url);
const J = JSON.stringify;

async function viaUpdated(url, extra = {}) {
  const env = createEnv(); await env.load();
  const t = tab({ url, ...extra });
  env.ev.tabsOnUpdated.fire(t.id, { url }, t); await flush();
  return env;
}

// ---- Nhóm U: bộ lọc URL (isTrackableUrl) kiểm tra qua đường onUpdated ----
const urlCases = [
  ['chrome://settings', false], ['edge://settings', false], ['about:blank', false], ['file:///C:/a.txt', false],
  ['chrome-extension://abc/page.html', false], ['extension://abc/p', false], ['devtools://devtools/bundled/x.html', false],
  ['http://example.com/', true], ['https://example.com/a?b=1', true], ['', false], [null, false], [12345, false], [undefined, false],
  ['CHROME://Settings', false], ['Edge://Flags', false], ['ABOUT:blank', false], ['HTTPS://Example.COM/', true],
  ['https://vi.wikipedia.org/wiki/Việt_Nam', true],
];
urlCases.forEach(([u, exp], i) => {
  const id = 'SW-U' + String(i + 1).padStart(2, '0');
  const shown = u === undefined ? 'undefined' : J(u);
  T(id, 'U', exp ? 'URL web hợp lệ được gửi' : 'URL nội bộ hoặc không hợp lệ bị bỏ qua', shown, exp ? 'gửi 1 thông điệp' : 'không gửi', async () => {
    const env = await viaUpdated(u);
    const n = env.posts.length;
    return { ok: n === (exp ? 1 : 0), actual: n === 0 ? 'không gửi' : 'gửi ' + n + ' thông điệp' };
  });
});

// ---- Nhóm X: đặc tính của cơ chế danh sách đen theo tiền tố ----
[['brave://settings'], ['view-source:https://a.com/'], ['chrome-untrusted://x/'], ['data:text/html,hi'], ['ftp://a.com/']].forEach(([u], i) => {
  T('SW-X' + String(i + 1).padStart(2, '0'), 'X', 'Đặc tính: scheme không thuộc danh sách tiền tố nội bộ vẫn được gửi (cơ chế danh sách đen)', J(u),
    'gửi 1 thông điệp (không khớp tiền tố nào)', async () => {
      const env = await viaUpdated(u); return { ok: env.posts.length === 1, actual: env.posts.length === 1 ? 'gửi 1 thông điệp' : 'không gửi' };
    });
});

// ---- Nhóm D: khử trùng theo tab ----
T('SW-D01', 'D', 'Cùng URL hai lần trên một tab chỉ gửi một thông điệp', 'onUpdated(url) rồi onUpdated(status=complete), cùng URL', '1 thông điệp', async () => {
  const env = createEnv(); await env.load(); const t = env.addTab(tab());
  env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); env.ev.tabsOnUpdated.fire(1, { status: 'complete' }, t); await flush();
  return { ok: env.posts.length === 1, actual: env.posts.length + ' thông điệp' };
});
T('SW-D02', 'D', 'Đổi URL trong cùng tab thì gửi lại', 'URL A rồi URL B trên tab 1', '2 thông điệp (A, B)', async () => {
  const env = createEnv(); await env.load(); const t = env.addTab(tab({ url: 'https://a.com/' }));
  env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush();
  t.url = 'https://b.com/'; env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush();
  return { ok: J(urls(env)) === J(['https://a.com/', 'https://b.com/']), actual: J(urls(env)) };
});
T('SW-D03', 'D', 'Khử trùng độc lập giữa các tab', 'cùng URL trên tab 1 và tab 2', '2 thông điệp', async () => {
  const env = createEnv(); await env.load(); const t1 = tab({ id: 1 }), t2 = tab({ id: 2 });
  env.ev.tabsOnUpdated.fire(1, { url: t1.url }, t1); env.ev.tabsOnUpdated.fire(2, { url: t2.url }, t2); await flush();
  return { ok: env.posts.length === 2, actual: env.posts.length + ' thông điệp' };
});
T('SW-D06', 'D', 'Quay lại URL đã xem trước đó (A, B, A) thì gửi lại A', 'tab 1 URL A; tab 2 URL B; quay lại tab 1', '3 thông điệp (A, B, A)', async () => {
  const env = createEnv(); await env.load(); const t1 = env.addTab(tab({ id: 1, url: 'https://a.com/' })), t2 = env.addTab(tab({ id: 2, url: 'https://b.com/' }));
  env.ev.tabsOnUpdated.fire(1, { url: t1.url }, t1); await flush(); env.ev.tabsOnUpdated.fire(2, { url: t2.url }, t2); await flush();
  env.ev.tabsOnUpdated.fire(1, { status: 'complete' }, t1); await flush();
  return { ok: J(urls(env)) === J(['https://a.com/', 'https://b.com/', 'https://a.com/']), actual: J(urls(env)) };
});
T('SW-D04', 'D', 'onRemoved xóa ghi nhớ của tab', 'gửi A; onRemoved(1); gửi lại A trên tab id 1', '2 thông điệp', async () => {
  const env = createEnv(); await env.load(); const t = tab();
  env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush();
  env.ev.tabsOnRemoved.fire(1); env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush();
  return { ok: env.posts.length === 2, actual: env.posts.length + ' thông điệp' };
});
T('SW-D05', 'D', 'onReplaced xóa ghi nhớ của tab bị thay và gửi tab thay thế', 'tab 1 gửi A; onReplaced(2,1); onUpdated tab 1 cùng URL A', 'tabId lần lượt 1, 2, 1', async () => {
  const env = createEnv(); await env.load(); const t = tab();
  env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush();
  env.addTab(tab({ id: 2 })); env.ev.tabsOnReplaced.fire(2, 1); await flush();
  env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush();
  const ids = env.posts.map(p => p.tabId);
  return { ok: J(ids) === '[1,2,1]', actual: 'tabId ' + J(ids) };
});

// ---- Nhóm A: tab active và các sự kiện tab ----
T('SW-A01', 'A', 'Tab không active không gửi (onUpdated)', 'onUpdated với tab.active=false', 'không gửi', async () => {
  const env = await viaUpdated('https://a.com/', { active: false }); return { ok: env.posts.length === 0, actual: env.posts.length + ' thông điệp' };
});
T('SW-A02', 'A', 'Tab không active không gửi (onActivated rồi tabs.get)', 'tabs.get trả active=false', 'không gửi', async () => {
  const env = createEnv(); await env.load(); env.addTab(tab({ active: false })); env.ev.tabsOnActivated.fire({ tabId: 1 }); await flush();
  return { ok: env.posts.length === 0, actual: env.posts.length + ' thông điệp' };
});
T('SW-A03', 'A', 'onActivated gửi tab đang active', 'tab active', '1 thông điệp', async () => {
  const env = createEnv(); await env.load(); env.addTab(tab()); env.ev.tabsOnActivated.fire({ tabId: 1 }); await flush();
  return { ok: env.posts.length === 1, actual: env.posts.length + ' thông điệp' };
});
T('SW-A04', 'A', 'onUpdated không có url và không có status=complete bị bỏ qua', 'changeInfo {title:"x"}', 'không gửi', async () => {
  const env = createEnv(); await env.load(); const t = tab(); env.ev.tabsOnUpdated.fire(1, { title: 'x' }, t); await flush();
  return { ok: env.posts.length === 0, actual: env.posts.length + ' thông điệp' };
});
T('SW-A05', 'A', 'onUpdated với status=complete gửi khi tab active', 'changeInfo {status:"complete"}', '1 thông điệp', async () => {
  const env = createEnv(); await env.load(); const t = tab(); env.ev.tabsOnUpdated.fire(1, { status: 'complete' }, t); await flush();
  return { ok: env.posts.length === 1, actual: env.posts.length + ' thông điệp' };
});
T('SW-A06', 'A', 'tabs.get từ chối (tab đã đóng) được nuốt lỗi', 'tabs.get reject với tabId không tồn tại', 'không gửi, không ngoại lệ', async () => {
  const env = createEnv(); await env.load(); env.ev.tabsOnActivated.fire({ tabId: 99 }); await flush();
  return { ok: env.posts.length === 0, actual: 'không gửi, không ngoại lệ' };
});

// ---- Nhóm W: cửa sổ và khởi động ----
T('SW-W01', 'W', 'windows.onFocusChanged với WINDOW_ID_NONE không truy vấn tab và gửi đúng một thông điệp focusLost', 'windowId = -1', '1 thông điệp type=focusLost, không có url', async () => {
  const env = createEnv(); await env.load(); env.addTab(tab({ windowId: -1 })); env.ev.winOnFocus.fire(-1); await flush();
  return { ok: env.posts.length === 1 && env.posts[0].type === 'focusLost' && env.posts[0].url === undefined, actual: J(env.posts.map(p => [p.type, p.url])) };
});
T('SW-W05', 'W', 'Mất tiêu điểm rồi quay lại đúng tab cũ thì gửi lại URL', 'gửi A; focus = NONE; focus lại cửa sổ 10', '3 thông điệp: activeTab A, focusLost, activeTab A', async () => {
  const env = createEnv(); await env.load(); const t = env.addTab(tab({ url: 'https://a.com/' }));
  env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush(); env.ev.winOnFocus.fire(-1); await flush(); env.ev.winOnFocus.fire(10); await flush();
  return { ok: J(env.posts.map(p => p.type)) === J(['activeTab', 'focusLost', 'activeTab']), actual: J(env.posts.map(p => [p.type, p.url])) };
});
T('SW-W02', 'W', 'windows.onFocusChanged với cửa sổ hợp lệ gửi tab active', 'windowId = 10', '1 thông điệp, windowId=10', async () => {
  const env = createEnv(); await env.load(); env.addTab(tab()); env.ev.winOnFocus.fire(10); await flush();
  return { ok: env.posts.length === 1 && env.posts[0].windowId === 10, actual: env.posts.length + ' thông điệp' };
});
T('SW-W03', 'W', 'Khi nạp, scanFocusedWindow gửi tab của cửa sổ đang focus', 'getAll trả hai cửa sổ, cửa sổ 11 focused', 'chỉ URL của cửa sổ 11', async () => {
  const env = createEnv(); env.addTab(tab());
  env.windows = [{ id: 10, focused: false }, { id: 11, focused: true }];
  env.addTab(tab({ id: 5, windowId: 11, url: 'https://focused.example/' })); await env.load();
  return { ok: J(urls(env)) === '["https://focused.example/"]', actual: J(urls(env)) };
});
T('SW-W04', 'W', 'windows.getAll lỗi lúc khởi động được nuốt lỗi', 'getAll reject', 'nạp thành công, không gửi', async () => {
  const env = createEnv(); env.windowsGetAllThrows = true; await env.load();
  return { ok: env.posts.length === 0, actual: 'nạp thành công, ' + env.posts.length + ' thông điệp' };
});

// ---- Nhóm N: webNavigation ----
T('SW-N01', 'N', 'webNavigation.onCommitted bỏ qua frame con', 'frameId = 3', 'không gửi', async () => {
  const env = createEnv(); await env.load(); env.addTab(tab()); env.ev.navCommitted.fire({ tabId: 1, frameId: 3 }); await flush();
  return { ok: env.posts.length === 0, actual: env.posts.length + ' thông điệp' };
});
T('SW-N02', 'N', 'webNavigation.onCommitted với frameId 0 gửi tab', 'frameId = 0', '1 thông điệp', async () => {
  const env = createEnv(); await env.load(); env.addTab(tab()); env.ev.navCommitted.fire({ tabId: 1, frameId: 0 }); await flush();
  return { ok: env.posts.length === 1, actual: env.posts.length + ' thông điệp' };
});
T('SW-N03', 'N', 'onHistoryStateUpdated (SPA) chỉ xử lý frameId 0', 'frameId 2 rồi frameId 0', '0 rồi 1 thông điệp', async () => {
  const env = createEnv(); await env.load(); env.addTab(tab({ url: 'https://spa.com/a' }));
  env.ev.navHistory.fire({ tabId: 1, frameId: 2 }); await flush(); const n0 = env.posts.length;
  env.ev.navHistory.fire({ tabId: 1, frameId: 0 }); await flush();
  return { ok: n0 === 0 && env.posts.length === 1, actual: n0 + ' rồi ' + env.posts.length + ' thông điệp' };
});

// ---- Nhóm C: cổng native và cấu trúc thông điệp ----
T('SW-C01', 'C', 'Cấu trúc thông điệp gửi đi', 'tab {id:7, windowId:3, title:"Tiêu đề"}',
  'type=activeTab, url, title, tabId=7, windowId=3, browser=chromium, timestamp nguyên; tên host com.hakinet.kids.browser', async () => {
    const env = createEnv(); await env.load(); const before = Date.now();
    const t = tab({ id: 7, windowId: 3, title: 'Tiêu đề', url: 'https://a.com/' }); env.ev.tabsOnUpdated.fire(7, { url: t.url }, t); await flush();
    const m = env.posts[0] || {}; const keys = Object.keys(m).sort().join(',');
    const ok = m.type === 'activeTab' && m.url === t.url && m.title === 'Tiêu đề' && m.tabId === 7 && m.windowId === 3 &&
      m.browser === 'chromium' && Number.isInteger(m.timestamp) && m.timestamp >= before &&
      keys === 'browser,tabId,timestamp,title,type,url,windowId' && env.lastHostName === 'com.hakinet.kids.browser';
    return { ok, actual: J({ keys, host: env.lastHostName, type: m.type, tabId: m.tabId, windowId: m.windowId, browser: m.browser }) };
  });
T('SW-C02', 'C', 'Giá trị mặc định: title thiếu thành chuỗi rỗng, tabId/windowId không nguyên thành -1', 'tab {id:"x", windowId:undefined, title:undefined}',
  'title="", tabId=-1, windowId=-1', async () => {
    const env = createEnv(); await env.load(); const t = { id: 'x', active: true, url: 'https://a.com/' };
    env.ev.tabsOnUpdated.fire('x', { url: t.url }, t); await flush();
    const m = env.posts[0] || {}; return { ok: m.title === '' && m.tabId === -1 && m.windowId === -1, actual: J({ title: m.title, tabId: m.tabId, windowId: m.windowId }) };
  });
T('SW-C03', 'C', 'Tái sử dụng một cổng native cho nhiều thông điệp', '3 URL khác nhau lần lượt', 'connectNative gọi 1 lần, 3 thông điệp', async () => {
  const env = createEnv(); await env.load();
  for (const u of ['https://a.com/', 'https://b.com/', 'https://c.com/']) { const t = tab({ url: u }); env.ev.tabsOnUpdated.fire(1, { url: u }, t); }
  await flush(); return { ok: env.connectCalls === 1 && env.posts.length === 3, actual: `connect=${env.connectCalls}, posts=${env.posts.length}` };
});
T('SW-C04', 'C', 'Kết nối native thất bại: ghi cảnh báo, không ném ngoại lệ, tự kết nối lại ở lần gửi sau', 'connectNative ném lỗi 1 lần; gửi A rồi B',
  'lần 1 không gửi; lần 2 kết nối lại và gửi B; 1 cảnh báo', async () => {
    const env = createEnv({ connectFailTimes: 1 }); await env.load();
    let t = tab({ url: 'https://a.com/' }); env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush();
    t = tab({ url: 'https://b.com/' }); env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush();
    return { ok: env.connectCalls === 2 && J(urls(env)) === '["https://b.com/"]' && env.warnings.length === 1,
      actual: `connect=${env.connectCalls}, posts=${J(urls(env))}, warn=${env.warnings.length}` };
  });
T('SW-C05', 'C', 'URL gặp lỗi kết nối không bị coi là đã gửi nên được gửi lại ở lần sau', 'connectNative ném lỗi 1 lần; cùng URL A xuất hiện hai lần',
  'gửi lại A ở lần 2 (1 thông điệp)', async () => {
    const env = createEnv({ connectFailTimes: 1 }); await env.load();
    const t = tab({ url: 'https://a.com/' }); env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush();
    env.ev.tabsOnUpdated.fire(1, { status: 'complete' }, t); await flush();
    return { ok: env.posts.length === 1, actual: `posts=${env.posts.length}, connect=${env.connectCalls}` };
  });
T('SW-C06', 'C', 'onDisconnect đặt lại cổng; lần gửi sau kết nối lại', 'port.onDisconnect kích hoạt rồi gửi B', 'connectNative 2 lần, 2 thông điệp', async () => {
  const env = createEnv(); await env.load();
  let t = tab({ url: 'https://a.com/' }); env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush();
  env.ports[0].onDisconnect.fire(); t = tab({ url: 'https://b.com/' }); env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush();
  return { ok: env.connectCalls === 2 && !!env.ports[1] && env.posts.length === 2, actual: `connect=${env.connectCalls}, posts=${env.posts.length}` };
});
T('SW-C07', 'C', 'postMessage ném lỗi: ngắt cổng và kết nối lại ở lần sau', 'postMessage ném lỗi 1 lần; gửi A rồi B',
  'cổng 1 bị disconnect; B gửi qua cổng 2; 1 cảnh báo', async () => {
    const env = createEnv({ postThrowTimes: 1 }); await env.load();
    let t = tab({ url: 'https://a.com/' }); env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush();
    t = tab({ url: 'https://b.com/' }); env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush();
    return { ok: env.ports[0].disconnected && env.connectCalls === 2 && J(urls(env)) === '["https://b.com/"]' && env.warnings.length === 1,
      actual: `p0.disconnected=${env.ports[0].disconnected}, connect=${env.connectCalls}, posts=${J(urls(env))}` };
  });
T('SW-C08', 'C', 'onDisconnect trễ của cổng cũ không xóa cổng mới (so sánh nativePort === port)', 'cổng 0 phát onDisconnect sau khi cổng 1 đã được tạo; gửi C',
  'chỉ 2 lần connectNative', async () => {
    const env = createEnv({ postThrowTimes: 1 }); await env.load();
    let t = tab({ url: 'https://a.com/' }); env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush();
    t = tab({ url: 'https://b.com/' }); env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush();
    env.ports[0].onDisconnect.fire(); t = tab({ url: 'https://c.com/' }); env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush();
    return { ok: env.connectCalls === 2 && env.posts.length === 2, actual: `connect=${env.connectCalls}, posts=${J(urls(env))}` };
  });
T('SW-C09', 'C', 'URL gặp lỗi postMessage không bị coi là đã gửi nên được gửi lại ở lần sau', 'postMessage ném lỗi 1 lần; cùng URL A xuất hiện hai lần',
  'gửi lại A (1 thông điệp)', async () => {
    const env = createEnv({ postThrowTimes: 1 }); await env.load();
    const t = tab({ url: 'https://a.com/' }); env.ev.tabsOnUpdated.fire(1, { url: t.url }, t); await flush();
    env.ev.tabsOnUpdated.fire(1, { status: 'complete' }, t); await flush();
    return { ok: env.posts.length === 1, actual: `posts=${env.posts.length}` };
  });
T('SW-C10', 'C', 'Mã không đăng ký trình nhận phản hồi từ host (không có port.onMessage)', 'quét mã nguồn tìm onMessage', 'không có (Blocked trong phản hồi không được extension sử dụng)', async () => {
  const src = fs.readFileSync(require('./harness').SW_PATH, 'utf8'); const has = /onMessage/.test(src);
  return { ok: !has, actual: has ? 'có onMessage' : 'không có onMessage' };
});

// ---- Nhóm B: chọn không gian tên API ----
T('SW-B01', 'B', 'chrome.runtime có mặt thì dùng chrome', 'chrome có runtime', 'gửi bình thường', async () => {
  const env = createEnv({ namespace: 'chrome' }); await env.load(); env.addTab(tab()); env.ev.tabsOnActivated.fire({ tabId: 1 }); await flush();
  return { ok: env.posts.length === 1, actual: env.posts.length + ' thông điệp' };
});
T('SW-B02', 'B', 'Chỉ có browser (Cốc Cốc) thì dùng browser', 'chrome undefined, browser có runtime', 'nạp và gửi bình thường', async () => {
  const env = createEnv({ namespace: 'browser' }); await env.load(); env.addTab(tab()); env.ev.tabsOnActivated.fire({ tabId: 1 }); await flush();
  return { ok: env.posts.length === 1, actual: env.posts.length + ' thông điệp' };
});
T('SW-B03', 'B', 'chrome tồn tại nhưng thiếu runtime thì dùng browser', 'chrome={}, browser có runtime', 'nạp và gửi bình thường', async () => {
  const env = createEnv({ namespace: 'both-chrome-no-runtime' }); await env.load(); env.addTab(tab()); env.ev.tabsOnActivated.fire({ tabId: 1 }); await flush();
  return { ok: env.posts.length === 1, actual: env.posts.length + ' thông điệp' };
});
T('SW-B04', 'B', 'Không có không gian tên nào: nạp ném TypeError (ghi nhận hành vi)', 'không có chrome và browser', 'TypeError khi nạp', async () => {
  const env = createEnv({ namespace: 'none' }); let err = null; try { await env.load(); } catch (e) { err = e; }
  const name = err ? (err.name || 'Error') : 'không lỗi';
  return { ok: !!err && /TypeError/.test(String(err.constructor && err.constructor.name) + name + String(err)), actual: name };
});

// ---- Nhóm E ----
T('SW-E01', 'E', 'Đăng ký đúng 9 trình lắng nghe sự kiện, mỗi loại một lần', 'đếm listener', '9 sự kiện, mỗi sự kiện 1', async () => {
  const env = createEnv(); await env.load(); const c = Object.entries(env.ev).map(([k, v]) => [k, v.count()]);
  return { ok: c.every(([, n]) => n === 1) && c.length === 9, actual: J(Object.fromEntries(c)) };
});
T('SW-E02', 'E', 'Hai tab liên tiếp không trộn lẫn tabId', 'tab 1 URL A, tab 2 URL B', 'tabId khớp URL', async () => {
  const env = createEnv(); await env.load(); const a = tab({ id: 1, url: 'https://a.com/' }), b = tab({ id: 2, url: 'https://b.com/' });
  env.ev.tabsOnUpdated.fire(1, { url: a.url }, a); env.ev.tabsOnUpdated.fire(2, { url: b.url }, b); await flush();
  return { ok: env.posts[0].tabId === 1 && env.posts[1].tabId === 2, actual: J(env.posts.map(p => [p.tabId, p.url])) };
});

(async () => {
  const out = []; let pass = 0;
  for (const t of cases) {
    let r; try { r = await t.fn(); } catch (e) { r = { ok: false, actual: 'ngoại lệ: ' + e.message }; }
    out.push({ id: t.id, group: t.group, goal: t.goal, input: t.input, expected: t.expected, actual: r.actual, pass: !!r.ok });
    if (r.ok) pass++;
  }
  const doc = { node: process.version, total: out.length, passed: pass, failed: out.length - pass, cases: out };
  const outPath = process.env.HAKINET_RESULTS_OUT ? path.resolve(process.env.HAKINET_RESULTS_OUT) : path.join(__dirname, '../results/service-worker-tests.json');
  doc.source = require('./harness').SW_PATH;
  fs.writeFileSync(outPath, JSON.stringify(doc, null, 2), 'utf8');
  console.log(`total=${out.length} passed=${pass} failed=${out.length - pass}`);
  out.filter(o => !o.pass).forEach(o => console.log('FAIL', o.id, o.goal, '|', o.actual));
})();
