'use strict';
// Dung: node run.js <env|e1|e3|e4> [chrome|edge|brave]
// Chi dung ho so tam moi, may chu 127.0.0.1 cua chinh script, va example.com/org. Chi dung tien trinh do script khoi chay.
const cp = require('child_process'), http = require('http'), fs = require('fs'), path = require('path'), dns = require('dns');
const SCRATCH = process.env.HAKINET_SCRATCH || path.join(require('os').tmpdir(), 'hakinet-observation');
fs.mkdirSync(SCRATCH, { recursive: true });
const HERE = __dirname;
const RESULT = path.resolve(HERE, '../results/observation-channels.json');
const UIA = path.join(HERE, 'uia.ps1'), HPOLL = path.join(HERE, 'history_poll.py');
const BROWSERS = {
  chrome: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  edge: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  brave: 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe',
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sorted = a => [...a].sort((x, y) => x - y);
const med = a => { const s = sorted(a), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };
const p95 = a => { const s = sorted(a); return s.length ? s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)] : null; };
const r2 = x => x == null ? null : Math.round(x * 100) / 100;
const stat = a => ({ n: a.length, median: r2(med(a)), p95: r2(p95(a)), min: r2(Math.min(...a)), max: r2(Math.max(...a)) });
function save(key, val) {
  let o = {}; try { o = JSON.parse(fs.readFileSync(RESULT, 'utf8')); } catch {}
  o[key] = val; fs.mkdirSync(path.dirname(RESULT), { recursive: true });
  fs.writeFileSync(RESULT, JSON.stringify(o, null, 1));
}

// ---- may chu cuc bo ----
const reqs = [];
function pageFor(u) {
  const p = u.pathname; let title = 'Hakinet test';
  if (p.startsWith('/t/')) title = 'Trang chung';
  else if (p === '/p/news/article-1') title = 'Bai viet A';
  else if (p === '/p/video/watch') title = 'Xem video B';
  else if (p.startsWith('/spa')) title = 'SPA demo';
  else if (p.startsWith('/h/')) title = 'History ' + p;
  return `<!doctype html><meta charset=utf-8><title>${title}</title><body><h1>${title}</h1><p>${p}${u.search}</p>`;
}
function startServer() {
  return new Promise(res => {
    const s = http.createServer((q, r) => {
      const u = new URL(q.url, 'http://x'); if (u.pathname === '/favicon.ico') { r.writeHead(404); return r.end(); }
      reqs.push({ t: Date.now(), url: q.url });
      r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); r.end(pageFor(u));
    });
    s.listen(0, '127.0.0.1', () => res({ s, port: s.address().port }));
  });
}

// ---- CDP ----
class CDP {
  constructor(url) {
    this.ws = new WebSocket(url); this.id = 0; this.p = new Map(); this.h = [];
    this.open = new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
    this.ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && this.p.has(m.id)) { const { res, rej } = this.p.get(m.id); this.p.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
      else if (m.method) for (const f of this.h) f(m);
    };
  }
  send(method, params = {}, sessionId) {
    const id = ++this.id, o = { id, method, params }; if (sessionId) o.sessionId = sessionId;
    this.ws.send(JSON.stringify(o)); return new Promise((res, rej) => this.p.set(id, { res, rej }));
  }
  on(f) { this.h.push(f); }
}
async function startBrowser(name, opts = {}) {
  const exe = BROWSERS[name]; const dir = path.normalize(fs.mkdtempSync(path.join(SCRATCH, `prof-${name}-`)));
  const port = 9300 + Math.floor(Math.random() * 500);
  const args = [`--user-data-dir=${dir}`, `--remote-debugging-port=${port}`, '--no-first-run', '--no-default-browser-check',
    '--disable-sync', '--window-position=60,60', '--window-size=1100,800', 'about:blank'];
  if (opts.incognito) args.push('--incognito');
  const c = cp.spawn(exe, args, { stdio: 'ignore' }); const t0 = Date.now();
  let ver = null;
  for (let i = 0; i < 80 && !ver; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { await sleep(250); } }
  if (!ver) throw new Error('khong ket noi duoc CDP');
  const cdp = new CDP(ver.webSocketDebuggerUrl); await cdp.open;
  return { name, dir, port, pid: c.pid, cdp, version: ver.Browser, ua: ver['User-Agent'], t_launch: t0 };
}
async function firstTab(b) {
  const { targetInfos } = await b.cdp.send('Target.getTargets'); return targetInfos.find(t => t.type === 'page');
}
async function attach(b, targetId) {
  const { sessionId } = await b.cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await b.cdp.send('Page.enable', {}, sessionId); return sessionId;
}
async function realUrl(b, targetId) { return (await b.cdp.send('Target.getTargetInfo', { targetId })).targetInfo.url; }
function leftovers(b) {
  const base = path.basename(b.dir);
  const script = `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and $_.CommandLine.Contains('${base}') -and $_.ProcessId -ne $PID -and $_.Name -notlike 'python*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $_.ProcessId }`;
  return cp.spawnSync('powershell.exe', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).stdout.trim();
}
async function closeBrowser(b, keepDir) {
  try { await b.cdp.send('Browser.close'); } catch {}
  await sleep(3000); const left = leftovers(b); await sleep(1000);
  if (!keepDir) for (let i = 0; i < 5; i++) { try { fs.rmSync(b.dir, { recursive: true, force: true }); break; } catch { await sleep(1000); } }
  return left;
}

// ---- UIA ----
function uia(b, mode, extra = []) {
  const out = path.join(SCRATCH, `uia-${mode}-${Date.now()}.jsonl`);
  const r = cp.spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', UIA, '-ProcId', String(b.pid), '-Mode', mode, '-OutFile', out, ...extra], { encoding: 'utf8', timeout: 120000 });
  let lines = []; try { lines = fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)); fs.unlinkSync(out); } catch {}
  if (!lines.length) lines = [{ ok: false, err: 'khong co dau ra', stderr: (r.stderr || '').slice(0, 300) }];
  return lines;
}
function startPoll(b, maxSec = 240, mode = 'poll') {
  const stop = path.join(SCRATCH, `stop-${Date.now()}`), out = stop + '.jsonl';
  const proc = cp.spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', UIA, '-ProcId', String(b.pid), '-Mode', mode, '-StopFile', stop, '-OutFile', out, '-MaxSec', String(maxSec)], { stdio: 'ignore' });
  const done = new Promise(r => proc.on('exit', r));
  return { async stop() { fs.writeFileSync(stop, '1'); await done; const l = fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x)); fs.unlinkSync(out); fs.unlinkSync(stop); return l; } };
}
function benchSummary(label, real, rows) {
  const ok = rows.filter(x => x.ok);
  return {
    label, real_url: real, n: rows.length, success: ok.length,
    values: [...new Set(ok.map(x => x.value))], titles: [...new Set(ok.map(x => x.title))],
    ms_find_and_read: ok.length ? stat(ok.map(x => x.ms_full)) : null, ms_cached_read: ok.length ? stat(ok.map(x => x.ms_cached)) : null,
    fg_true: ok.filter(x => x.fg).length, focus_true: ok.filter(x => x.focus).length, errors: [...new Set(rows.filter(x => !x.ok).map(x => x.err))],
  };
}

function envInfo() {
  const sh = c => cp.spawnSync('powershell.exe', ['-NoProfile', '-Command', c], { encoding: 'utf8' }).stdout.trim();
  const e = {
    windows: sh('(Get-CimInstance Win32_OperatingSystem | % { $_.Caption + " build " + $_.BuildNumber })') + ' / DisplayVersion ' + sh('(Get-ItemProperty "HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion").DisplayVersion'),
    powershell: sh('$PSVersionTable.PSVersion.ToString()'), node: process.version, python: cp.spawnSync('python', ['--version'], { encoding: 'utf8' }).stdout.trim(),
    date: new Date().toISOString(), browsers: {},
    policies_doh: sh('foreach($k in "HKLM:\\SOFTWARE\\Policies\\Google\\Chrome","HKCU:\\SOFTWARE\\Policies\\Google\\Chrome","HKLM:\\SOFTWARE\\Policies\\Microsoft\\Edge","HKLM:\\SOFTWARE\\Policies\\BraveSoftware\\Brave"){ if(Test-Path $k){ $p=Get-ItemProperty $k; "$k DnsOverHttpsMode=" + $p.DnsOverHttpsMode } else { "$k (khong co chinh sach)" } }'),
  };
  for (const [n, p] of Object.entries(BROWSERS)) if (fs.existsSync(p)) e.browsers[n] = sh(`(Get-Item '${p}').VersionInfo.ProductVersion`);
  return e;
}

// ================= E1 + E2 =================
async function e1(bname) {
  const { s, port } = await startServer(); const base = `http://127.0.0.1:${port}`;
  const b = await startBrowser(bname); const out = { browser: b.version, base_url_note: 'cong may chu cuc bo ngau nhien', states: [] };
  try {
    const tab = await firstTab(b); const sess = await attach(b, tab.targetId); const A = tab.targetId;
    out.ready = uia(b, 'ready')[0];
    const nav = async (u, wait = 1800) => { await b.cdp.send('Page.navigate', { url: u }, sess); await sleep(wait); };
    const state = async (label, u, n) => { await nav(u); const real = await realUrl(b, A); const rows = uia(b, 'bench', ['-N', String(n)]); const sm = benchSummary(label, real, rows); out.states.push(sm); console.log(label, sm.success + '/' + sm.n, JSON.stringify(sm.values)); };
    await state('http_local_path_query_fragment', `${base}/p/video/watch?v=1&t=2#frag`, 30);
    await state('http_local_root', `${base}/`, 10);
    await state('https_example_com_query_fragment', 'https://example.com/?q=1&r=2#frag', 10);
    await state('https_example_org_root', 'https://example.org/', 10);

    // --- poll: dieu huong that + SPA (E1) va tieu de (E2) ---
    const poll = startPoll(b); await sleep(3000);
    const steps = []; let prevTitle = null;
    const title = p => p.startsWith('/t/') ? 'Trang chung' : p === '/p/news/article-1' ? 'Bai viet A' : p === '/p/video/watch' ? 'Xem video B' : p.startsWith('/spa') ? 'SPA demo' : 'Hakinet test';
    for (let rep = 1; rep <= 5; rep++) {
      const list = [
        { kind: 'nav', path: '/t/one' }, { kind: 'nav', path: '/t/two' }, { kind: 'nav', path: '/p/news/article-1', q: `?x=${rep}` },
        { kind: 'nav', path: '/p/video/watch', q: `?v=${rep}` }, { kind: 'nav', path: `/spa/start`, q: `?r=${rep}` },
        { kind: 'spa', path: `/spa/v${rep}/a` }, { kind: 'spa', path: `/spa/v${rep}/b` }, { kind: 'spa_title', path: `/spa/v${rep}/c`, newTitle: 'SPA view C' },
      ];
      for (const st of list) {
        const t0 = Date.now(); st.t0 = t0; st.q = st.q || '';
        if (st.kind === 'nav') await b.cdp.send('Page.navigate', { url: base + st.path + st.q }, sess);
        else await b.cdp.send('Runtime.evaluate', { expression: `history.pushState({},'',${JSON.stringify(st.path)});` + (st.newTitle ? `document.title=${JSON.stringify(st.newTitle)};` : '') }, sess);
        st.t_ret = Date.now();
        st.expTitle = st.newTitle || (st.kind === 'nav' ? title(st.path) : prevTitle); st.prevTitle = prevTitle; prevTitle = st.expTitle;
        steps.push(st); await sleep(1800);
      }
    }
    const ev = await poll.stop(); const summ = ev.find(x => x.ev === 'summary'); const changes = ev.filter(x => x.ev === 'change');
    const results = steps.map(st => {
      const exp = st.path + st.q; const nextT0 = steps[steps.indexOf(st) + 1]?.t0 ?? Infinity;
      const u = changes.find(c => c.t > st.t0 && c.t < nextT0 && c.url.endsWith(exp));
      let tl = null, titleChanged = st.expTitle !== st.prevTitle;
      if (titleChanged) { const c = changes.find(c => c.t > st.t0 && c.t < nextT0 && c.title.includes(st.expTitle)); tl = c ? { ms: c.t - st.t0, title: c.title } : { ms: null }; }
      return { kind: st.kind, path: exp, url_seen: u ? u.url : null, url_ms: u ? r2(u.t - st.t0) : null, title_expected_changed: titleChanged, title_seen: tl && tl.title, title_ms: tl ? r2(tl.ms) : null,
        title_at_change: (changes.filter(c => c.t > st.t0 && c.t < nextT0).pop() || {}).title };
    });
    const group = k => results.filter(x => x.kind === k);
    out.nav_poll = {
      poll_reads: summ.reads, poll_errors: summ.errs, poll_read_ms: stat(summ.lat), fg_fraction: r2(changes.filter(c => c.fg).length / changes.length),
      raw_url_examples: changes.slice(0, 6).map(c => ({ url: c.url, title: c.title })),
      full_navigation: { n: group('nav').length, url_updated: group('nav').filter(x => x.url_ms != null).length, url_ms: stat(group('nav').filter(x => x.url_ms != null).map(x => x.url_ms)) },
      spa_pushstate_title_unchanged: { n: group('spa').length, url_updated: group('spa').filter(x => x.url_ms != null).length, url_ms: group('spa').some(x => x.url_ms != null) ? stat(group('spa').filter(x => x.url_ms != null).map(x => x.url_ms)) : null, title_changed_events: group('spa').filter(x => x.title_ms != null).length },
      spa_pushstate_title_changed: { n: group('spa_title').length, url_updated: group('spa_title').filter(x => x.url_ms != null).length, url_ms: group('spa_title').some(x => x.url_ms != null) ? stat(group('spa_title').filter(x => x.url_ms != null).map(x => x.url_ms)) : null, title_updated: group('spa_title').filter(x => x.title_ms != null).length, title_ms: group('spa_title').some(x => x.title_ms != null) ? stat(group('spa_title').filter(x => x.title_ms != null).map(x => x.title_ms)) : null },
      title_latency_full_nav_when_title_differs: (() => { const a = group('nav').filter(x => x.title_expected_changed); const ok = a.filter(x => x.title_ms != null); return { n: a.length, updated: ok.length, ms: ok.length ? stat(ok.map(x => x.title_ms)) : null }; })(),
      same_title_pair_t_two: { n: results.filter(x => x.path === '/t/two').length, title_changed_events: results.filter(x => x.path === '/t/two' && x.title_ms != null).length, url_distinguishable_by_bar: results.filter(x => x.path === '/t/two' && x.url_ms != null).length },
      title_formats: [...new Set(changes.map(c => c.title))],
      per_step: results,
    };
    // --- tab nen ---
    await b.cdp.send('Page.navigate', { url: `${base}/p/news/article-1?bg=1` }, sess); await sleep(1500);
    const { targetId: B } = await b.cdp.send('Target.createTarget', { url: `${base}/p/video/watch?v=bgB` }); await sleep(2000);
    const tabsFg = uia(b, 'tabs', ['-Text', 'article-1,bg=1,watch,v=bgB'])[0];
    const barB = uia(b, 'bench', ['-N', '3']);
    await b.cdp.send('Target.activateTarget', { targetId: A }); await sleep(1500);
    const barA = uia(b, 'bench', ['-N', '3']);
    out.background_tab = { note: 'tab A (article-1) o nen, tab B (watch?v=bgB) o truoc', ui_tree_scan_when_B_active: tabsFg, address_bar_when_B_active: barB.map(x => x.value), address_bar_when_A_active_again: barA.map(x => x.value) };
    // --- go vao thanh dia chi ---
    await b.cdp.send('Page.navigate', { url: `${base}/p/news/article-1?typing=1` }, sess); await sleep(1500);
    const sv = uia(b, 'setvalue', ['-Text', 'typed-by-uia-setvalue'])[0];
    await b.cdp.send('Page.navigate', { url: `${base}/p/video/watch?typing=2` }, sess); await sleep(1800);
    const after = uia(b, 'bench', ['-N', '3']);
    const tk = uia(b, 'typekeys', ['-Text', 'zq'])[0];
    await b.cdp.send('Page.navigate', { url: `${base}/p/news/article-1?typing=3` }, sess); await sleep(1800);
    const after2 = uia(b, 'bench', ['-N', '3']);
    out.typing = { setvalue_result: sv, real_url_after_nav: await realUrl(b, A), bar_after_nav_following_setvalue: after.map(x => ({ v: x.value, title: x.title })), typekeys_result: tk, bar_after_nav_following_typekeys: after2.map(x => ({ v: x.value, title: x.title })) };
  } finally { out.cleanup_pids = await closeBrowser(b); s.close(); }
  save(`e1_e2_${bname}`, out); console.log('E1/E2 xong');
}

async function e1incog(bname) {
  const { s, port } = await startServer(); const base = `http://127.0.0.1:${port}`;
  const b = await startBrowser(bname, { incognito: true }); const out = { browser: b.version };
  try {
    const tab = await firstTab(b); const sess = await attach(b, tab.targetId);
    out.ready = uia(b, 'ready')[0];
    await b.cdp.send('Page.navigate', { url: `${base}/p/video/watch?v=incog` }, sess); await sleep(1800);
    const rows = uia(b, 'bench', ['-N', '15']); out.bench = benchSummary('incognito', await realUrl(b, tab.targetId), rows);
  } finally { out.cleanup_pids = await closeBrowser(b); s.close(); }
  save(`e1_incognito_${bname}`, out); console.log('incognito', JSON.stringify(out.bench.values), out.bench.success + '/' + out.bench.n);
}


// ================= E1 bo sung: gia tri Document (URL day du) =================
async function e1doc(bname) {
  const { s, port } = await startServer(); const base = `http://127.0.0.1:${port}`;
  const out = { states: [] };
  const sum = (label, real, rows) => { const ok = rows.filter(x => x.ok); return { label, real_url: real, n: rows.length, success: ok.length, doc_values: [...new Set(ok.map(x => x.doc))], bar_values: [...new Set(ok.map(x => x.bar))], ms_doc_find_and_read: ok.length ? stat(ok.map(x => x.ms_doc)) : null, errors: [...new Set(rows.filter(x => !x.ok).map(x => x.err))] }; };
  let b = await startBrowser(bname); out.browser = b.version;
  try {
    const tab = await firstTab(b); const sess = await attach(b, tab.targetId); const A = tab.targetId;
    uia(b, 'ready');
    const nav = async (u, w = 1800) => { await b.cdp.send('Page.navigate', { url: u }, sess); await sleep(w); };
    for (const [label, u, n] of [['http_local_path_query_fragment', `${base}/p/video/watch?v=1&t=2#frag`, 20], ['https_example_com_query_fragment', 'https://example.com/?q=1&r=2#frag', 10], ['https_example_org_root', 'https://example.org/', 10]]) {
      await nav(u); const rows = uia(b, 'docbench', ['-N', String(n)]); out.states.push(sum(label, await realUrl(b, A), rows)); console.log(label, JSON.stringify(out.states.at(-1).doc_values));
    }
    const poll = startPoll(b, 200, 'poll2'); await sleep(3000); const steps = [];
    for (let rep = 1; rep <= 5; rep++) {
      for (const st of [{ k: 'nav', p: '/p/news/article-1', q: `?x=${rep}` }, { k: 'spa', p: `/spa/v${rep}/a`, q: '' }, { k: 'spa', p: `/spa/v${rep}/b`, q: '' }, { k: 'nav', p: '/t/one', q: `?z=${rep}` }]) {
        st.t0 = Date.now();
        if (st.k === 'nav') await b.cdp.send('Page.navigate', { url: base + st.p + st.q }, sess); else await b.cdp.send('Runtime.evaluate', { expression: `history.pushState({},'',${JSON.stringify(st.p)})` }, sess);
        steps.push(st); await sleep(1800);
      }
    }
    const ev = await poll.stop(); const ch = ev.filter(x => x.ev === 'change'), sm = ev.find(x => x.ev === 'summary');
    const lat = (k, f) => { const v = steps.filter(x => x.k === k).map(st => { const nx = steps[steps.indexOf(st) + 1]?.t0 ?? Infinity; const c = ch.find(c => c.t > st.t0 && c.t < nx && f(c).endsWith(st.p + st.q)); return c ? c.t - st.t0 : null; }); const ok = v.filter(x => x != null); return { n: v.length, updated: ok.length, ms: ok.length ? stat(ok) : null }; };
    out.poll2 = { reads: sm.reads, errs: sm.errs, read_ms: stat(sm.lat), nav_bar: lat('nav', c => c.url || ''), nav_document: lat('nav', c => c.doc || ''), spa_bar: lat('spa', c => c.url || ''), spa_document: lat('spa', c => c.doc || ''), examples: ch.slice(2, 6) };
    // go vao thanh dia chi roi dieu huong: Document co giu URL that khong
    await nav(`${base}/p/news/article-1?typing=1`); uia(b, 'setvalue', ['-Text', 'dang-go-vao-thanh-dia-chi']);
    await nav(`${base}/p/video/watch?typing=2`); out.typing_state = sum('after_nav_while_bar_edited', await realUrl(b, A), uia(b, 'docbench', ['-N', '5']));
    // tab nen: document cua tab nen co trong cay khong
    await nav(`${base}/p/news/article-1?bg=1`); await b.cdp.send('Target.createTarget', { url: `${base}/p/video/watch?v=bgB` }); await sleep(2000);
    const scan = uia(b, 'tabs', ['-Text', 'article-1,bg=1'])[0]; out.background_tab_scan_for_article1 = { tabs: scan.tabs, hits_for_background_url: scan.hits.length, elements: scan.elements };
  } finally { out.cleanup_pids = await closeBrowser(b); }
  b = await startBrowser(bname, { incognito: true });
  try {
    const tab = await firstTab(b); const sess = await attach(b, tab.targetId); uia(b, 'ready');
    await b.cdp.send('Page.navigate', { url: `${base}/p/video/watch?v=incog2` }, sess); await sleep(1800);
    out.incognito = sum('incognito', await realUrl(b, tab.targetId), uia(b, 'docbench', ['-N', '10']));
  } finally { out.cleanup_pids_incog = await closeBrowser(b); s.close(); }
  save(`e1doc_${bname}`, out); console.log('e1doc xong');
}

// ================= E3 =================
async function e3(bname) {
  const { s, port } = await startServer(); const base = `http://127.0.0.1:${port}`;
  const b = await startBrowser(bname); const out = { browser: b.version, trials: [] };
  const hist = path.join(b.dir, 'Default', 'History');
  const stop = path.join(SCRATCH, 'hstop-' + Date.now()), hout = stop + '.jsonl';
  const pyErr = fs.openSync(path.join(SCRATCH, 'hpoll.err'), 'w');
  const py = cp.spawn('python', ['-I', HPOLL, hist, hout, stop, '0.2', '400'], { stdio: ['ignore', 'ignore', pyErr], env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  const pyDone = new Promise(r => py.on('exit', r));
  const tl = [];
  try {
    await sleep(1500);
    for (let i = 1; i <= 3; i++) {
      const T = { trial: i }; const t = () => Date.now();
      T.A_open = t(); const A = (await b.cdp.send('Target.createTarget', { url: `${base}/h/A${i}` })).targetId; await sleep(10000);
      T.B_open = t(); const B = (await b.cdp.send('Target.createTarget', { url: `${base}/h/B${i}` })).targetId; await sleep(5000);
      T.A_close = t(); await b.cdp.send('Target.closeTarget', { targetId: A }); await sleep(12000);
      const sB = await attach(b, B);
      T.B_to_C = t(); await b.cdp.send('Page.navigate', { url: `${base}/h/C${i}` }, sB); await sleep(2000);
      T.C_spa = t(); await b.cdp.send('Runtime.evaluate', { expression: `history.pushState({},'','/h/S${i}')` }, sB); await sleep(4000);
      T.C_close = t(); await b.cdp.send('Target.closeTarget', { targetId: B }); await sleep(8000);
      tl.push(T);
    }
    out.browser_close_at = Date.now();
  } finally { out.cleanup_pids = await closeBrowser(b, true); }
  await sleep(2500); fs.writeFileSync(stop, '1'); await pyDone;
  const ev = fs.readFileSync(hout, 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x)); fs.copyFileSync(hout, path.join(SCRATCH, 'hpoll-last.jsonl'));
  out.poll_summary = (ev.find(x => x.summary) || {}).summary; const evs = ev.filter(x => x.method);
  out.timeline = tl; out.server_requests = reqs.filter(r => r.url.startsWith('/h/'));
  const pathsOf = i => ({ A: `/h/A${i}`, B: `/h/B${i}`, C: `/h/C${i}`, S: `/h/S${i}` });
  const expectFg = { A: 10, B: 17, C: 6, S: 4 }; // gia thuyet: thoi gian tab chua roi; gia tri dua tren lich thao tac
  out.rows = [];
  for (const T of tl) {
    for (const [k, pth] of Object.entries(pathsOf(T.trial))) {
      const open = { A: T.A_open, B: T.B_open, C: T.B_to_C, S: T.C_spa }[k];
      const reqT = (reqs.find(r => r.url === pth) || {}).t;
      for (const m of ['copy', 'mode_ro', 'immutable']) {
        const seen = evs.filter(e => e.method === m && e.rows.some(r => r[1].endsWith(pth)));
        const first = seen[0]; const row = f => f && f.rows.find(r => r[1].endsWith(pth));
        const firstDur = seen.find(e => row(e)[3] > 0);
        const last = seen[seen.length - 1];
        out.rows.push({ trial: T.trial, page: k, path: pth, method: m, first_seen_s_after_nav: first ? r2((first.t - open) / 1000) : null,
          visit_time_minus_request_ms: first && reqT ? r2(row(first)[2] - reqT) : null,
          duration_first_nonzero_at_s_after_nav: firstDur ? r2((firstDur.t - open) / 1000) : null, duration_final_s: last ? r2(row(last)[3]) : null,
          duration_first_nonzero_value_s: firstDur ? r2(row(firstDur)[3]) : null });
      }
    }
  }
  out.expected_note = 'A: 10 s truoc plan tab B mo, 15 s tinh den luc dong; B: 5+12 s=17 s o truoc tab A bi dong, den luc dieu huong sang C: 19 s tong (17 s + A dong khong anh huong); C: 2+4 s=6 s sau dieu huong den khi dong; S(pushState): vao luc 2 s sau C, 4 s con lai';
  out.timeline_exact = 'xem timeline (ms epoch): A_open,B_open,A_close,B_to_C,C_spa,C_close';
  // sau khi thoat: doc bang History
  const fin = cp.spawnSync('python', ['-I', '-c', `import sqlite3,sys;from pathlib import Path;c=sqlite3.connect(Path(sys.argv[1]).as_uri()+'?immutable=1',uri=True);print([ (r[0],r[1],round(r[2]/1e6,2)) for r in c.execute("select v.id,u.url,v.visit_duration from visits v join urls u on u.id=v.url where u.url like 'http://127.0.0.1%' order by v.id")])`, hist], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
  out.final_after_exit = fin.stdout.trim() || fin.stderr.slice(0, 300);
  out.history_table_visits_total = null;
  s.close();
  for (let i = 0; i < 5; i++) { try { fs.rmSync(b.dir, { recursive: true, force: true }); break; } catch { await sleep(1000); } }
  save(`e3_${bname}`, out); console.log('E3 xong', out.final_after_exit.slice(0, 300));
}
async function e3incog(bname) {
  const { s, port } = await startServer(); const base = `http://127.0.0.1:${port}`;
  const b = await startBrowser(bname, { incognito: true }); const out = { browser: b.version };
  const tab = await firstTab(b); const sess = await attach(b, tab.targetId);
  await b.cdp.send('Page.navigate', { url: `${base}/h/incog1` }, sess); await sleep(3000);
  await b.cdp.send('Page.navigate', { url: `${base}/h/incog2` }, sess); await sleep(3000);
  out.cleanup_pids = await closeBrowser(b, true); await sleep(1500);
  const hist = path.join(b.dir, 'Default', 'History');
  out.history_file_exists = fs.existsSync(hist);
  if (out.history_file_exists) {
    const r = cp.spawnSync('python', ['-I', '-c', `import sqlite3,sys;from pathlib import Path;c=sqlite3.connect(Path(sys.argv[1]).as_uri()+'?immutable=1',uri=True);print(c.execute("select count(*) from urls where url like 'http://127.0.0.1%'").fetchone())`, hist], { encoding: 'utf8' });
    out.rows_for_incognito_urls = r.stdout.trim() || r.stderr.slice(0, 200);
  }
  s.close(); for (let i = 0; i < 5; i++) { try { fs.rmSync(b.dir, { recursive: true, force: true }); break; } catch { await sleep(1000); } }
  save(`e3_incognito_${bname}`, out); console.log('e3 incog', JSON.stringify(out));
}

// ================= E4 =================
function dnsCache() {
  const ip = cp.spawnSync('ipconfig', ['/displaydns'], { encoding: 'utf8' }).stdout;
  const ent = []; const re = /Record Name[ .]*:\s*(\S+)[\s\S]*?Record Type[ .]*:\s*(\d+)[\s\S]*?Time To Live[ .]*:\s*(\d+)/g; let m;
  const blocks = ip.split(/\r?\n\s*\r?\n/);
  for (const bl of blocks) { const n = /Record Name[ .]*:\s*(\S+)/.exec(bl), tt = /Time To Live[ .]*:\s*(\d+)/.exec(bl), ty = /Record Type[ .]*:\s*(\d+)/.exec(bl); if (n && /example\.(com|org|net)/i.test(n[1])) ent.push({ name: n[1], type: ty && +ty[1], ttl: tt && +tt[1] }); }
  const gc = cp.spawnSync('powershell.exe', ['-NoProfile', '-Command', "Get-DnsClientCache | Where-Object { $_.Entry -like '*example.*' } | Select-Object Entry,Type,TimeToLive | ConvertTo-Json -Compress"], { encoding: 'utf8' }).stdout.trim();
  return { t: Date.now(), displaydns_total_chars: ip.length, displaydns_example_entries: ent, get_dnsclientcache_example: gc || null };
}
async function e4(bname) {
  const out = { browser: null, steps: [] };
  out.before = dnsCache();
  // doi chung duong: getaddrinfo cua he thong -> co xuat hien trong cache khong
  await new Promise(r => dns.lookup('www.example.net', () => r())); await sleep(500);
  out.positive_control_getaddrinfo_example_net = dnsCache();
  const b = await startBrowser(bname); out.browser = b.version;
  try {
    const tab = await firstTab(b); const sess = await attach(b, tab.targetId);
    const timings = []; b.cdp.on(m => { if (m.method === 'Network.responseReceived' && m.params.type === 'Document') timings.push({ url: m.params.response.url, ip: m.params.response.remoteIPAddress, protocol: m.params.response.protocol, timing: m.params.response.timing && { dnsStart: m.params.response.timing.dnsStart, dnsEnd: m.params.response.timing.dnsEnd, connectStart: m.params.response.timing.connectStart, connectEnd: m.params.response.timing.connectEnd }, reused: m.params.response.connectionReused }); });
    await b.cdp.send('Network.enable', {}, sess);
    const step = async (label, fn, waitMs) => { const n0 = timings.length; const t0 = Date.now(); await fn(); await sleep(waitMs); const c1 = dnsCache(); out.steps.push({ label, t_since_start_s: r2((t0 - b.t_launch) / 1000), nav_timing: timings.slice(n0), dnscache_after: c1 }); console.log(label, JSON.stringify(c1.displaydns_example_entries), JSON.stringify(timings.slice(n0).map(x => x.timing))); };
    await step('1_first_open_example.com', () => b.cdp.send('Page.navigate', { url: 'https://example.com/?r=1' }, sess), 2500);
    await step('2_reload_same_tab_example.com', () => b.cdp.send('Page.navigate', { url: 'https://example.com/?r=2' }, sess), 2500);
    const nt = await b.cdp.send('Target.createTarget', { url: 'about:blank' }); const s2 = await attach(b, nt.targetId); await b.cdp.send('Network.enable', {}, s2);
    await step('3_new_tab_example.com', () => b.cdp.send('Page.navigate', { url: 'https://example.com/?r=3' }, s2), 2500);
    await sleep(65000);
    await step('4_after_65s_example.com', () => b.cdp.send('Page.navigate', { url: 'https://example.com/?r=4' }, s2), 2500);
    await step('5_first_open_example.org', () => b.cdp.send('Page.navigate', { url: 'https://example.org/' }, s2), 2500);
    await step('6_after_65s_wait_cache_snapshot_only', () => sleep(1), 100);
  } finally { out.cleanup_pids = await closeBrowser(b, true); }
  try { const ls = JSON.parse(fs.readFileSync(path.join(b.dir, 'Local State'), 'utf8')); out.local_state_dns_over_https = ls.dns_over_https ?? 'khong co khoa dns_over_https trong Local State'; out.local_state_keys_with_dns = Object.keys(ls).filter(k => /dns|doh/i.test(k)); } catch (e) { out.local_state_error = e.message; }
  for (let i = 0; i < 5; i++) { try { fs.rmSync(b.dir, { recursive: true, force: true }); break; } catch { await sleep(1000); } }
  out.after_all = dnsCache();
  save(`e4_${bname}`, out); console.log('E4 xong');
}

(async () => {
  const [, , what, br = 'chrome'] = process.argv;
  if (what === 'env') { save('environment', envInfo()); console.log('env ok'); }
  else if (what === 'e1') await e1(br);
  else if (what === 'e1doc') await e1doc(br);
  else if (what === 'e1incog') await e1incog(br);
  else if (what === 'e3') await e3(br);
  else if (what === 'e3incog') await e3incog(br);
  else if (what === 'e4') await e4(br);
  process.exit(0);
})().catch(e => { console.error('LOI', e); process.exit(1); });
