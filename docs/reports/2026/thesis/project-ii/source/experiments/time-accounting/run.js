'use strict';
// Chạy mô hình tính thời lượng theo tab và so sánh S1-S5. Chạy từ thư mục source/:
//   node experiments/time-accounting/run.js   ->  experiments/results/time-accounting.json
// MÔ PHỎNG TRÊN MÔ HÌNH với tham số nêu rõ trong tệp kết quả; không phải đo trên người dùng thật.
const fs = require('fs');
const path = require('path');
const os = require('os');
const M = require('./model');
const { createEnv, flush, SW_PATH, SW_SRC } = require('../service-worker-tests/harness');

const RES = path.join(__dirname, '..', 'results');
const E3 = JSON.parse(fs.readFileSync(path.join(RES, 'observation-channels.json'), 'utf8')).e3_chrome;

// ---- tham số lịch sử lấy từ phép đo E3 (observation-channels.json, e3_chrome, phương pháp 'copy') ----
function historyDelays() {
  const nav = { A: 'A_open', B: 'B_open', C: 'B_to_C', S: 'C_spa' }, leave = { A: 'A_close', B: 'B_to_C', C: 'C_spa', S: 'C_close' };
  const w = [], d = [];
  for (const r of E3.rows.filter(x => x.method === 'copy')) {
    const tl = E3.timeline.find(x => x.trial === r.trial);
    const dur = (tl[leave[r.page]] - tl[nav[r.page]]) / 1000;
    w.push(r.first_seen_s_after_nav);
    d.push(r.duration_first_nonzero_at_s_after_nav - dur);
  }
  const st = (a) => { const s = a.slice().sort((x, y) => x - y); return { n: a.length, min: +s[0].toFixed(2), median: +((s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2).toFixed(2), max: +s[s.length - 1].toFixed(2) }; };
  return { write: st(w), duration: st(d) };
}
const HD = historyDelays();

// ---- tiện ích tính trung bình ----
function avg(objs) {
  const first = objs.find(o => o !== null && o !== undefined);
  if (first === undefined) return null;
  if (typeof first === 'number' || objs.every(o => o === null || typeof o === 'number')) {
    const v = objs.filter(o => typeof o === 'number'); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  }
  const out = {}; for (const k of Object.keys(first)) out[k] = avg(objs.map(o => (o ? o[k] : null)));
  return out;
}
const rnd = (o, d = 2) => { if (o === null || o === undefined) return o; if (typeof o === 'number') return Math.round(o * 10 ** d) / 10 ** d; if (Array.isArray(o)) return o.map(x => rnd(x, d)); if (typeof o === 'object') { const r = {}; for (const k of Object.keys(o)) r[k] = rnd(o[k], d); return r; } return o; };

(async () => {
  const scs = M.buildScenarios();
  // ---- chạy service worker thật trên từng kịch bản (gốc và bỏ khử trùng), có và không cho phép ẩn danh ----
  const worlds = {};
  for (const inc of [false, true]) for (const sc of scs) {
    const orig = await M.play(sc, M.original(), { incAllowed: inc });
    const fx = await M.play(sc, undefined, { incAllowed: inc });
    const nd = await M.play(sc, M.noDedupe(), { incAllowed: inc });
    for (const k of ['truthUrl', 'fgUrl', 'seenFocus', 'lastInput', 'locked', 'audFg']) if (JSON.stringify(orig.world[k]) !== JSON.stringify(nd.world[k])) throw new Error('thế giới khác nhau giữa hai biến thể: ' + sc.id + ' ' + k);
    for (const k of ['truthUrl', 'fgUrl', 'seenFocus', 'lastInput', 'locked', 'audFg']) if (JSON.stringify(orig.world[k]) !== JSON.stringify(fx.world[k])) throw new Error('thế giới khác nhau giữa bản gốc và bản đã sửa: ' + k);
    worlds[sc.id + '|' + inc] = { orig, nd, fx };
  }

  // ---- đánh giá một chiến lược trên tất cả kịch bản, trung bình qua các lần chạy (độ lệch pha/hạt giống) ----
  function evalSpec(spec) {
    const perRun = [];
    for (let r = 0; r < spec.runs; r++) {
      const per = {}; let oU, oD, pairsAll = { pairs: 0, ok: 0, rec: [] };
      for (const sc of scs) {
        const wd = worlds[sc.id + '|' + !!spec.inc]; const world = wd.orig.world, T = sc.T;
        const e = spec.estimate(sc, wd, r, T);
        const tUrl = world.truthUrl, tDom = tUrl.map(u => u === null ? null : M.host(u));
        const tUrlTot = M.totalsOf(tUrl), tDomTot = M.totalsOf(tDom);
        const urlRaw = M.level(tUrl, e.urlTot, tUrlTot, e.urlLab), domRaw = M.level(tDom, e.domTot, tDomTot, e.domLab);
        const sep = M.pairSep(tUrlTot, e.urlTot);
        per[sc.id] = { urlRaw, domRaw, sep, urlTot: e.urlTot, tUrlTot, tDomTot };
        oU = M.mergeLevel(oU, urlRaw); oD = M.mergeLevel(oD, domRaw);
        pairsAll = { pairs: pairsAll.pairs + sep.pairs, ok: pairsAll.ok + sep.ok, rec: pairsAll.rec.concat(sep.rec) };
      }
      const fs_ = (s) => ({ pairs: s.pairs, distinguishedPct: s.pairs ? 100 * s.ok / s.pairs : null, meanRecoveryPct: s.rec.length ? 100 * s.rec.reduce((a, b) => a + b, 0) / s.rec.length : null });
      const run = { scenarios: {}, overall: { url: M.finLevel(oU), dom: M.finLevel(oD), pathSep: fs_(pairsAll) } };
      for (const sc of scs) { const p = per[sc.id]; run.scenarios[sc.id] = { url: M.finLevel(p.urlRaw), dom: M.finLevel(p.domRaw), pathSep: fs_(p.sep) }; }
      perRun.push(run);
    }
    const res = { overall: avg(perRun.map(r => r.overall)), scenarios: {} };
    for (const sc of scs) res.scenarios[sc.id] = avg(perRun.map(r => r.scenarios[sc.id]));
    return res;
  }
  const hostLab = (lab) => lab.map(u => u === null ? null : (u.startsWith('dns:') ? u.slice(4) : u.startsWith('title?:') ? null : M.host(u)));
  const fromUrl = (lab) => { const d = hostLab(lab); return { urlLab: lab, domLab: d, urlTot: M.totalsOf(lab), domTot: M.totalsOf(d) }; };
  const SPECS = {
    S1: (p = {}) => ({ runs: 1, inc: p.inc, estimate: (sc, wd, r, T) => fromUrl(M.s1Labels(wd.orig.posts, T)) }),
    S1f: (p = {}) => ({ runs: 1, inc: p.inc, estimate: (sc, wd, r, T) => fromUrl(M.s1Labels(wd.fx.posts, T)) }),
    S1d: (p = {}) => ({ runs: 1, inc: p.inc, estimate: (sc, wd, r, T) => fromUrl(M.s1Labels(wd.nd.posts, T)) }),
    S2o: (p = {}) => ({ runs: 1, inc: p.inc, estimate: (sc, wd, r, T) => fromUrl(M.s2Labels(wd.orig.posts, wd.orig.world, T, p.idleT || 60, false)) }),
    S2: (p = {}) => ({ runs: 1, inc: p.inc, estimate: (sc, wd, r, T) => fromUrl(M.s2Labels(wd.nd.posts, wd.nd.world, T, p.idleT || 60, false)) }),
    S2x: (p = {}) => ({ runs: 1, inc: p.inc, estimate: (sc, wd, r, T) => fromUrl(M.s2Labels(wd.nd.posts, wd.nd.world, T, p.idleT || 60, true)) }),
    S3: (p) => { const runs = Math.min(p.N, 15); return { runs, estimate: (sc, wd, r, T) => { const l = M.s3Labels(sc, wd.orig.world, T, p.N, Math.floor(r * p.N / runs), p.mode || 'scenario'); return { urlLab: l.url, domLab: l.dom, urlTot: M.totalsOf(l.url), domTot: M.totalsOf(l.dom) }; } }; },
    S4: (p = {}) => { const ttl = p.ttl || 300, pd = p.p || 0, lam = p.lam || 0; return { runs: (pd > 0 && pd < 1) || lam > 0 ? 100 : 1, estimate: (sc, wd, r, T) => { const l = M.s4Labels(wd.orig.world, T, ttl, pd, lam, r); return { urlLab: l.url, domLab: l.dom, urlTot: M.totalsOf(l.url), domTot: M.totalsOf(l.dom) }; } }; },
    S5: (p = {}) => ({ runs: 1, estimate: (sc, wd, r, T) => { const l = M.s5Eval(wd.orig.world, T, p.dW ?? HD.write.median, p.dD ?? HD.duration.median, !!p.flush); return { urlLab: l.url, domLab: l.dom, urlTot: l.totals, domTot: M.domTotals(l.totals) }; } }),
  };
  const NAMES = {
    S1: 'S1 sự kiện kích hoạt tab của tiện ích hiện tại (mã gốc)', S1f: 'S1f như S1 nhưng chạy mã đã sửa (khử trùng theo lần gửi gần nhất, tín hiệu focusLost)', S1d: 'S1d như S1 nhưng bỏ khử trùng theo tab', S2o: 'S2o mã gốc + tín hiệu tiêu điểm/rảnh', S2: 'S2 bỏ khử trùng + tiêu điểm/rảnh (T=60 s)', S2x: 'S2x như S2, không cắt rảnh khi tab tiền cảnh đang phát tiếng',
    S3_1: 'S3 thăm dò tiêu đề N=1 s', S3_5: 'S3 thăm dò tiêu đề N=5 s', S3_15: 'S3 thăm dò tiêu đề N=15 s', S4: 'S4 chỉ DNS (TTL 300 s, không DoH, không nhiễu)', S5: 'S5 lịch sử trình duyệt, đọc tại thời điểm T', S5f: 'S5f lịch sử, giả sử đóng trình duyệt tại T (cận trên)',
  };
  const main = {
    S1: evalSpec(SPECS.S1()), S1f: evalSpec(SPECS.S1f()), S1d: evalSpec(SPECS.S1d()), S2o: evalSpec(SPECS.S2o()), S2: evalSpec(SPECS.S2()), S2x: evalSpec(SPECS.S2x()),
    S3_1: evalSpec(SPECS.S3({ N: 1 })), S3_5: evalSpec(SPECS.S3({ N: 5 })), S3_15: evalSpec(SPECS.S3({ N: 15 })),
    S4: evalSpec(SPECS.S4()), S5: evalSpec(SPECS.S5()), S5f: evalSpec(SPECS.S5({ flush: true })),
  };

  // ---- độ nhạy ----
  const ov = (r) => ({ urlAbsErrPct: r.overall.url.absErrPct, domAbsErrPct: r.overall.dom.absErrPct, urlOverPct: r.overall.url.overPct, urlUnderPct: r.overall.url.underPct, startMedianLatencyUrlS: r.overall.url.latency && r.overall.url.latency.startMedianS, startMeanLatencyUrlS: r.overall.url.latency && r.overall.url.latency.startMeanS, stopMeanLatencyUrlS: r.overall.url.latency && r.overall.url.latency.stopMeanS, stopDetectedPct: r.overall.url.latency && r.overall.url.latency.stopDetectedPct });
  const sens = {};
  sens.idleThresholdS = {};
  for (const T of [15, 60, 300, 600]) {
    const a = evalSpec(SPECS.S2({ idleT: T })), b = evalSpec(SPECS.S2x({ idleT: T }));
    sens.idleThresholdS[T] = { S2: ov(a), S2x: ov(b), S2_away5min_urlAbsErrPct: a.scenarios.away_5min.url.absErrPct, S2_passive_urlAbsErrPct: a.scenarios.passive_watch.url.absErrPct, S2x_passive_urlAbsErrPct: b.scenarios.passive_watch.url.absErrPct };
  }
  sens.titlePolling = {};
  for (const mode of ['unique', 'scenario', 'domain']) { sens.titlePolling[mode] = {}; for (const N of [1, 5, 15, 60]) sens.titlePolling[mode][N] = ov(evalSpec(SPECS.S3({ N, mode }))); }
  sens.dns = {};
  for (const ttl of [45, 300, 3600]) for (const p of [0, 0.5, 1]) for (const lam of [0, 1, 4]) sens.dns[`ttl${ttl}_doh${p}_noise${lam}`] = { ttl, dohHiddenShare: p, thirdPartyQueriesPerMin: lam, ...ov(evalSpec(SPECS.S4({ ttl, p, lam }))) };
  sens.history = {};
  for (const [nm, dW, dD] of [['min', HD.write.min, HD.duration.min], ['median', HD.write.median, HD.duration.median], ['max', HD.write.max, HD.duration.max], ['x3', 3 * HD.write.median, 3 * HD.duration.median]]) {
    sens.history[nm] = { dW, dD, asOfT: ov(evalSpec(SPECS.S5({ dW, dD }))), flush: ov(evalSpec(SPECS.S5({ dW, dD, flush: true }))) };
  }
  sens.incognitoExtensionAllowed = {};
  for (const inc of [false, true]) sens.incognitoExtensionAllowed[inc] = { S1: ov(evalSpec(SPECS.S1({ inc }))), S2: ov(evalSpec(SPECS.S2({ inc }))), incognitoScenario_S1_urlAbsErrPct: evalSpec(SPECS.S1({ inc })).scenarios.incognito.url.absErrPct, incognitoScenario_S2_urlAbsErrPct: evalSpec(SPECS.S2({ inc })).scenarios.incognito.url.absErrPct };

  // ---- phát hiện về phía sản phẩm, kiểm chứng bằng harness (mã gốc) ----
  async function productFindings() {
    const mk = (id, windowId, url, active = true) => ({ id, windowId, active, url, title: 'T' + id });
    const mkEnv = async (src) => {
      const env = createEnv({ src }); env.windows.push({ id: 10, focused: true, type: 'normal' });
      env.addTab(mk(1, 10, 'https://a.example/')); env.addTab(mk(2, 10, 'https://b.example/', false)); await env.load(); return env;
    };
    const out = {};
    for (const [name, src] of [['original', M.original()], ['noDedupe', M.noDedupe()], ['fixed', undefined]]) {
      const e = await mkEnv(src); const n0 = e.posts.length;
      e.ev.winOnFocus.fire(-1); await flush(); const afterBlur = e.posts.length;
      e.ev.winOnFocus.fire(10); await flush(); const afterRefocus = e.posts.length;
      const e2 = await mkEnv(src); // A (nạp) -> B -> A
      e2.tabs.get(1).active = false; e2.tabs.get(2).active = true; e2.ev.tabsOnActivated.fire({ tabId: 2 }); await flush();
      e2.tabs.get(2).active = false; e2.tabs.get(1).active = true; e2.ev.tabsOnActivated.fire({ tabId: 1 }); await flush();
      out[name] = { postsAtLoad: n0, postsAfterFocusLost: afterBlur - n0, postsAfterRefocusSameTab: afterRefocus - afterBlur, abaSequencePosts: e2.posts.map(p => p.url) };
    }
    const noIdle = !/\bidle\b/.test(SW_SRC);
    const manifest = JSON.parse(fs.readFileSync(path.join(path.dirname(SW_PATH), 'manifest.json'), 'utf8'));
    const e3 = createEnv({}); delete e3.ctx.chrome.idle; await e3.load(); // chrome.idle không tồn tại vẫn nạp bình thường
    out.summary = {
      serviceWorkerSourceMentionsIdle: !noIdle, manifestPermissions: manifest.permissions, loadsWithoutChromeIdle: true,
      focusLostEmitsMessage: out.original.postsAfterFocusLost > 0, focusLostEmitsMessageEvenWithoutDedupe: out.noDedupe.postsAfterFocusLost > 0,
      returnToSameTabAfterOtherTabEmitsMessage: out.original.abaSequencePosts.length === 3,
      fixedFocusLostMessages: out.fixed.postsAfterFocusLost, fixedRefocusMessages: out.fixed.postsAfterRefocusSameTab, fixedAbaSequencePosts: out.fixed.abaSequencePosts,
      messageFields: ['type', 'url', 'title', 'tabId', 'windowId', 'browser', 'timestamp'],
    };
    return out;
  }
  const PF = await productFindings();

  // ---- mô tả kịch bản ----
  const scDesc = scs.map(sc => {
    const w = worlds[sc.id + '|false'].orig;
    const tr = M.totalsOf(w.world.truthUrl);
    return { id: sc.id, name: sc.name, durationS: sc.T, truthSecondsByUrl: tr, truthViewingS: Object.values(tr).reduce((a, b) => a + b, 0), setup: sc.setup, ops: sc.ops, productPosts: w.posts.map(p => [p.t, p.url, p.windowId]), productPostsNoDedupe: worlds[sc.id + '|false'].nd.posts.length };
  });

  const out = {
    experiment: 'time-accounting: mô hình tính thời lượng xem theo tab (MÔ PHỎNG TRÊN MÔ HÌNH, không phải đo trên người dùng thật)',
    node: process.version, os: `${os.type()} ${os.release()} ${os.arch()}`,
    serviceWorkerSource: 'module/hakiextendsion/service_worker.js nạp nguyên văn qua service-worker-tests/harness.js (chrome giả, đồng hồ Date.now giả theo giây mô phỏng)',
    model: {
      overview: 'Mỗi kịch bản là chuỗi thao tác người dùng theo giây. Chân lý theo giây: URL của tab đang active trong cửa sổ đang giữ tiêu điểm khi người dùng có mặt (không rảnh, không khóa màn hình); ngược lại là null. Cùng chuỗi thao tác được đưa dưới dạng sự kiện chrome.* vào service_worker.js thật (S1, S2) và dưới dạng tín hiệu giả lập cho S3, S4, S5.',
      truthPolicy: 'Chỉ tính xem ở tiền cảnh. Tab phát nhạc ở nền, tab ẩn danh và xem thụ động không đầu vào: tab ẩn danh và xem thụ động có tính là đang xem (người dùng có mặt); tab nền thì không tính. Đây là một chính sách, không phải sự thật duy nhất.',
      resolution: 'một giây; thời lượng suy ra là số giây có nhãn trùng',
      strategies: {
        S1: 'Chuỗi postMessage mà mã sản phẩm thật phát ra. Thời lượng của URL = từ thông điệp của nó đến thông điệp kế tiếp (bất kỳ tab nào); thông điệp cuối kéo dài đến hết kịch bản. Không có tín hiệu dừng.',
        S1d: 'Như S1 nhưng chạy bản bỏ khối khử trùng (variants.js noDedupe) để tách ảnh hưởng của khử trùng theo tab ra khỏi ảnh hưởng của thiếu tín hiệu dừng.',
        S2o: 'Chuỗi của mã gốc (có khử trùng) cộng tín hiệu phía bên nhận: sự kiện tiêu điểm cửa sổ (kể cả WINDOW_ID_NONE), trạng thái rảnh (không có đầu vào quá ngưỡng T) và khóa màn hình. Chỉ tính thời gian khi có tiêu điểm, không rảnh, không khóa.',
        S2: 'Như S2o nhưng dùng chuỗi sự kiện của bản bỏ khử trùng, tức tiện ích đã được sửa để mỗi lần kích hoạt tab/cửa sổ đều phát thông điệp. Đây là phiên bản cần xây nếu theo hướng tiện ích.',
        S2x: 'Như S2, nhưng không cắt rảnh khi tab tiền cảnh đang phát tiếng (cờ audible của chrome.tabs). Cờ audible do mô hình cung cấp; mã gốc hiện không gửi cờ này.',
        S3: 'Cứ N giây đọc tiêu đề cửa sổ tiền cảnh (null khi trình duyệt không ở tiền cảnh hoặc màn hình khóa) và ánh xạ sang URL qua bảng tiêu đề đã biết chứa mọi trang của kịch bản (cận trên lạc quan). Tiêu đề trùng giữa nhiều URL thì nhập nhằng: tính vào nhãn "title?:..." (sai ở mức URL; đúng ở mức tên miền nếu mọi ứng viên cùng tên miền). Trung bình qua các độ lệch pha thăm dò. Không có tín hiệu rảnh.',
        S4: 'Quan sát truy vấn DNS: mỗi tên miền chỉ sinh truy vấn khi bộ đệm hết TTL; truy vấn được kích bởi mỗi lần điều hướng/mở tab mới và bởi trang tiền cảnh ở giây 0 (tab nền nạp sẵn trước lúc quan sát coi như đã nằm trong bộ đệm, không sinh truy vấn). Nhãn tại giây s là tên miền của truy vấn thấy gần nhất. Tỷ lệ p truy vấn bị DoH che; nhiễu là truy vấn bên thứ ba ngẫu nhiên theo Poisson.',
        S5: 'Đọc lịch sử trình duyệt: hàng xuất hiện sau độ trễ ghi dW kể từ lúc điều hướng; visit_duration (= thời gian từ điều hướng đến lúc rời trang/đóng tab, gồm cả thời gian nền, mất tiêu điểm và rảnh) chỉ có sau độ trễ dD kể từ lúc rời trang. Mỗi lần pushState tạo hàng riêng (đo E3). Ẩn danh không có hàng (đo E3). S5: chỉ tính các lượt đã hiện duration tại thời điểm T; S5f: giả sử trình duyệt đóng tại T và mọi duration đã ghi (cận trên).',
      },
      metrics: {
        absErrPct: 'tổng sai số tuyệt đối theo URL (hoặc theo tên miền) / tổng thời lượng chân lý x 100 = (thừa + thiếu)',
        overPct_underPct: 'thành phần thừa (ước lượng > chân lý) và thiếu của sai số, theo URL',
        misattributedSharePct: 'phần thời lượng ước lượng không được chân lý ủng hộ (1 - độ chính xác)',
        timeline: 'theo từng giây: đúng nhãn / nhầm nhãn khác / bỏ sót (chân lý có, ước lượng null) / thời gian ma (chân lý null, ước lượng có), tính trên tổng giây chân lý',
        latency: 'với mỗi lần chân lý đổi (bắt đầu xem một URL, hoặc ngừng xem): số giây đến khi nhãn ước lượng bằng chân lý mới; startDetectedPct/stopDetectedPct là tỷ lệ lần đổi mà nhãn đạt trước lần đổi kế; median/mean/p95 (start) và median/mean (stop) chỉ tính trên các lần phát hiện được, tách riêng lần bắt đầu xem và lần ngừng xem; kịch bản chỉ có 4 lần ngừng xem nên số liệu stop là mẫu nhỏ',
        pathSep: 'với các cặp URL cùng tên miền xuất hiện trong chân lý: phân biệt được khi mỗi URL thu lại >= 50% thời lượng thật của nó; meanRecoveryPct là trung bình tỷ lệ thu lại',
      },
    },
    parameters: {
      idleThresholdS: { default: 60, sensitivity: [15, 60, 300, 600], source: 'chrome.idle mặc định 60 s (tài liệu Chrome, khóa ta-chrome-idle); tối thiểu 15 s theo MDN (br-mdn-idle-interval). Độ trễ phát hiện tính bằng 0 (giả định).' },
      titlePollingN: { values: [1, 5, 15], extra: 60, source: 'đề bài (N=1, 5, 15); 60 s thêm để xem xu hướng' },
      titleModes: { scenario: 'tiêu đề như kịch bản (một số trang trùng tiêu đề)', unique: 'mọi trang có tiêu đề duy nhất', domain: 'mọi trang cùng tên miền dùng chung tiêu đề', source: 'GIẢ ĐỊNH, không có số liệu về tỷ lệ tiêu đề trùng ngoài đời' },
      dns: { ttl: { default: 300, sensitivity: [45, 300, 3600], source: 'đo e4: TTL còn lại khoảng 296 s (Chrome, www.example.net) và khoảng 38-50 s (Edge, example.com) ngay sau khi tra; 3600 s là giả định' }, dohHiddenShare: { sensitivity: [0, 0.5, 1], source: 'GIẢ ĐỊNH; RFC 8484 và tài liệu Chromium/Windows/Firefox nêu DoH che truy vấn (tb-rfc8484, tb-chromium-doh)' }, thirdPartyQueriesPerMin: { sensitivity: [0, 1, 4], source: 'GIẢ ĐỊNH (nhiễu từ CDN, quảng cáo, đo từ xa)' } },
      history: { writeDelayS: HD.write, durationDelayS: HD.duration, source: 'đo E3 (observation-channels.json, e3_chrome, 12 hàng, phương pháp copy, thăm dò 0,2 s): dW = giây từ điều hướng đến lúc hàng hiện ra; dD = giây từ lúc rời trang đến lúc visit_duration khác 0. Một máy, Chrome 149, 3 lượt.' },
      incognito: { extensionAllowed: { default: false, sensitivity: [false, true] }, source: 'GIẢ ĐỊNH: mặc định tiện ích không chạy trong ẩn danh nên không có sự kiện nào từ cửa sổ ẩn danh (cả sự kiện tiêu điểm). Chưa kiểm chứng trên trình duyệt thật. Lịch sử ẩn danh: 0 hàng (đo E3).' },
      userInput: 'GIẢ ĐỊNH: người dùng có mặt và không ở chế độ thụ động tạo đầu vào liên tục; rảnh chỉ xảy ra khi bỏ đi, khóa máy hoặc xem thụ động.',
      lockEvent: 'GIẢ ĐỊNH: khi khóa màn hình trình duyệt không phát sự kiện tiêu điểm; tín hiệu khóa lấy từ trạng thái locked của chrome.idle.',
      clock: 'sự kiện của kịch bản xảy ra đúng giây nguyên; độ trễ của chính API trình duyệt (cỡ ms) bỏ qua. Service worker MV3 giả định luôn sống nhờ connectNative (khóa ta-chrome-sw-lifecycle).',
    },
    historyDelaysFromE3: HD,
    scenarios: scDesc,
    strategies: NAMES,
    results: rnd(main, 2),
    sensitivity: rnd(sens, 2),
    productFindings: PF,
    limitations: [
      'Đây là mô phỏng trên mô hình với tham số nêu trong parameters; không phải đo trên người dùng thật. Kết quả phụ thuộc vào 10 kịch bản do người viết dựng và độ dài của chúng.',
      'Chân lý là chính sách "xem ở tiền cảnh khi có mặt"; chính sách khác (tính tab nền phát nhạc, không tính xem thụ động) đổi con số.',
      'Chuỗi sự kiện đưa vào service_worker.js là tổng hợp theo thứ tự API, không ghi từ trình duyệt thật; thứ tự và số sự kiện thật có thể khác.',
      'S3 dùng bảng tiêu đề chứa mọi trang của kịch bản (lạc quan); S4 tính truy vấn chỉ tại điều hướng; hai chiến lược này vì vậy là cận trên về độ tốt, nhưng vẫn kém.',
      'Độ trễ lịch sử đo trên một máy, Chrome 149, 12 hàng; không đại diện cho mọi phiên bản.',
      'Tiêu chí phát hiện thay đổi dùng độ phân giải một giây.',
    ],
  };
  fs.writeFileSync(path.join(RES, 'time-accounting.json'), JSON.stringify(out, null, 1), 'utf8');
  const f = (x) => x === null || x === undefined ? '-' : x.toFixed(1);
  console.log('Tổng (url absErr% | over | under | dom absErr% | lat median s | stop det% | pathSep%)');
  for (const k of Object.keys(main)) { const o = main[k].overall; console.log(k.padEnd(5), f(o.url.absErrPct), f(o.url.overPct), f(o.url.underPct), f(o.dom.absErrPct), o.url.latency ? f(o.url.latency.startMeanS) + '/' + f(o.url.latency.stopMeanS) : '-', o.url.latency ? f(o.url.latency.stopDetectedPct) : '-', f(o.pathSep.distinguishedPct)); }
  console.log(JSON.stringify(PF.summary));
  console.log(JSON.stringify(HD));
})();
