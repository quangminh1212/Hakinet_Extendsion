'use strict';
const cp = require('child_process'), http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const HERE = __dirname, OBS = path.resolve(HERE, '../../observation-channels/uia.ps1');
const OUT = path.resolve(HERE, '../../results/extra-brave.json');
const EXE = 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sorted = a => [...a].sort((x, y) => x - y);
const med = a => { const s = sorted(a), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
const p95 = a => { const s = sorted(a); return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)]; };
const r2 = x => Math.round(x * 100) / 100;
const stat = a => a.length ? ({ n: a.length, median: r2(med(a)), p95: r2(p95(a)), min: r2(Math.min(...a)), max: r2(Math.max(...a)) }) : null;
const started = [];
class CDP {
  constructor(url) { this.ws = new WebSocket(url); this.id = 0; this.p = new Map();
    this.open = new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = rej; });
    this.ws.onmessage = ev => { const m = JSON.parse(ev.data); if (m.id && this.p.has(m.id)) { const { res, rej } = this.p.get(m.id); this.p.delete(m.id); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); } }; }
  send(method, params = {}, sessionId) { const id = ++this.id, o = { id, method, params }; if (sessionId) o.sessionId = sessionId; this.ws.send(JSON.stringify(o)); return new Promise((res, rej) => this.p.set(id, { res, rej })); }
}
async function launch(extraArgs, port) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brave-extra-'));
  const args = [`--user-data-dir=${dir}`, `--remote-debugging-port=${port}`, '--no-first-run', '--no-default-browser-check', '--disable-sync', '--window-position=60,60', '--window-size=1100,800', ...extraArgs, 'about:blank'];
  const c = cp.spawn(EXE, args, { stdio: 'ignore' }); started.push(c.pid);
  let ver = null;
  for (let i = 0; i < 80 && !ver; i++) { try { ver = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch { await sleep(250); } }
  if (!ver) throw new Error('no CDP');
  const cdp = new CDP(ver.webSocketDebuggerUrl); await cdp.open;
  return { dir, port, pid: c.pid, cdp, version: ver.Browser };
}
function descendants(root) {
  const s = `$all=Get-CimInstance Win32_Process; $set=@(${root}); $ch=$true; while($ch){$ch=$false; foreach($p in $all){ if($set -contains $p.ParentProcessId -and $set -notcontains $p.ProcessId){$set+=$p.ProcessId;$ch=$true} } }; $set -join ','`;
  return cp.spawnSync('powershell.exe', ['-NoProfile', '-Command', s], { encoding: 'utf8' }).stdout.trim().split(',').filter(Boolean).map(Number);
}
async function shutdown(b) {
  const pids = descendants(b.pid);
  try { await b.cdp.send('Browser.close'); } catch {}
  await sleep(3000);
  const left = [];
  for (const p of pids) { const r = cp.spawnSync('powershell.exe', ['-NoProfile', '-Command', `if(Get-Process -Id ${p} -ErrorAction SilentlyContinue){Stop-Process -Id ${p} -Force; "killed"}`], { encoding: 'utf8' }).stdout.trim(); if (r) left.push(p); }
  await sleep(1000);
  for (let i = 0; i < 5; i++) { try { fs.rmSync(b.dir, { recursive: true, force: true }); break; } catch { await sleep(1000); } }
  return { pids_seen: pids.length, force_killed_after_close: left };
}
function uia(b, mode, extra = []) {
  const out = path.join(os.tmpdir(), `uia-brave-${mode}-${process.pid}-${Math.random().toString(36).slice(2)}.jsonl`);
  const r = cp.spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', OBS, '-ProcId', String(b.pid), '-Mode', mode, '-OutFile', out, ...extra], { encoding: 'utf8', timeout: 120000 });
  let lines = []; try { lines = fs.readFileSync(out, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)); fs.unlinkSync(out); } catch {}
  if (!lines.length) lines = [{ ok: false, err: 'no output', stderr: (r.stderr || '').slice(0, 300) }];
  return lines;
}
function summ(label, real, rows) {
  const ok = rows.filter(x => x.ok);
  const vals = [...new Set(ok.map(x => x.value))];
  return { label, real_url: real, n: rows.length, success: ok.length, success_rate: r2(ok.length / rows.length), values: vals,
    scheme_stripped: vals.length ? vals.every(v => !/^https?:\/\//.test(v)) : null,
    titles: [...new Set(ok.map(x => x.title))], ms_find_and_read: stat(ok.map(x => x.ms_full)), ms_cached_read: stat(ok.map(x => x.ms_cached)),
    fg_true: ok.filter(x => x.fg).length, focus_true: ok.filter(x => x.focus).length, errors: [...new Set(rows.filter(x => !x.ok).map(x => x.err))],
    raw_ms_full: ok.map(x => r2(x.ms_full)), raw_ms_cached: ok.map(x => r2(x.ms_cached)) };
}
async function runStates(b, base, n) {
  const { targetInfos } = await b.cdp.send('Target.getTargets'); const tab = targetInfos.find(t => t.type === 'page');
  const { sessionId } = await b.cdp.send('Target.attachToTarget', { targetId: tab.targetId, flatten: true });
  await b.cdp.send('Page.enable', {}, sessionId);
  const states = [], doc = [];
  for (const [lab, u] of [['http_local_path_query_fragment', `${base}/p/video/watch?v=1&t=2#frag`], ['https_example_com_query_fragment', 'https://example.com/?q=1&r=2#frag'], ['https_example_org_root', 'https://example.org/']]) {
    await b.cdp.send('Page.navigate', { url: u }, sessionId); await sleep(2500);
    const real = (await b.cdp.send('Target.getTargetInfo', { targetId: tab.targetId })).targetInfo.url;
    const rows = uia(b, 'bench', ['-N', String(n)]); states.push(summ(lab, real, rows));
    const d = uia(b, 'docbench', ['-N', '5']);
    const dok = d.filter(x => x.ok);
    doc.push({ label: lab, n: d.length, success: dok.length, doc_values: [...new Set(dok.map(x => x.doc))], bar_values: [...new Set(dok.map(x => x.bar))], errors: [...new Set(d.filter(x => !x.ok).map(x => x.err))], ms_doc: stat(dok.map(x => x.ms_doc)) });
    console.log(lab, 'bench', states.at(-1).success + '/' + n, JSON.stringify(states.at(-1).values), 'doc', JSON.stringify(doc.at(-1).doc_values));
  }
  return { states, document_element: doc };
}
(async () => {
  const res = { browser_note: 'Brave, temporary profile, UI Automation address-bar read; script: experiments/extra/brave/run.js', cases_tested: [] };
  const srv = http.createServer((q, r) => { if (q.url.startsWith('/favicon')) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': 'text/html' }); r.end('<!doctype html><title>Xem video B</title><h1>t</h1>'); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}`;
  let b;
  try {
    b = await launch([], 9811 + Math.floor(Math.random() * 100)); res.version = b.version;
    res.ready = uia(b, 'ready')[0];
    res.normal = await runStates(b, base, 20);
    res.cases_tested.push('normal window, 3 URL states x20 reads');
    res.shutdown_normal = await shutdown(b);
    b = await launch(['--incognito'], 9911 + Math.floor(Math.random() * 100));
    res.private_ready = uia(b, 'ready')[0];
    const priv = await runStates(b, base, 10);
    res.private = { launched_with: '--incognito', ...priv };
    res.cases_tested.push('private window (--incognito), 3 URL states x10 reads');
    res.shutdown_private = await shutdown(b);
    const extDir = path.join(HERE, 'ext').replace(/\//g, '\\');
    b = await launch([`--load-extension=${extDir}`], 9711 + Math.floor(Math.random() * 100));
    await sleep(4000);
    const tg = (await b.cdp.send('Target.getTargets')).targetInfos;
    const extTargets = tg.filter(t => t.url.startsWith('chrome-extension://')).map(t => ({ type: t.type, url: t.url }));
    res.extension_load = { flag: '--load-extension=<unpacked MV3 dir with windows.onFocusChanged service worker>', targets_with_extension_scheme: extTargets, loaded: extTargets.length > 0 };
    try { const r = await b.cdp.send('Extensions.loadUnpacked', { path: extDir }); res.extension_load.cdp_loadUnpacked = { ok: true, r }; } catch (e) { res.extension_load.cdp_loadUnpacked = { ok: false, err: String(e.message).slice(0, 200) }; }
    res.cases_tested.push('--load-extension of unpacked MV3 extension with windows.onFocusChanged listener');
    res.shutdown_ext = await shutdown(b);
  } catch (e) { res.error = String(e.stack || e); if (b) try { res.shutdown_err = await shutdown(b); } catch {} }
  srv.close();
  res.pids_started = started;
  fs.writeFileSync(OUT, JSON.stringify(res, null, 1));
  console.log('done', res.error || '');
  process.exit(0);
})();
