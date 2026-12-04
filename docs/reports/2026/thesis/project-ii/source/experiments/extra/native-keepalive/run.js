// Test: SW lifetime with/without runtime port; chrome.alarms real intervals. Chrome temp profile, CDP pipe.
const { spawn, execSync } = require('child_process');
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const DUR = +(process.env.DUR_S || 360) * 1000;
const T = () => Number(process.hrtime.bigint() / 1000n) / 1000; // ms monotonic
const INST = [
  { id: 'A-noport', mode: 'none', ping: true },
  { id: 'B1-sw-connect-idle', mode: 'sw-connect', ping: true, page: true },
  { id: 'B2-page-connect-idle', mode: 'page-connect', ping: true, page: true },
  { id: 'B3-page-connect-msg20s', mode: 'page-connect-msg', ping: true, page: true },
  { id: 'C-alarms-30s-60s', mode: 'alarm', ping: false, alarms: [{ name: 'a30', period: 0.5 }, { name: 'a60', period: 1 }] },
  { id: 'D-alarm-1s', mode: 'alarm', ping: false, alarms: [{ name: 'a1s', period: 1 / 60 }] },
  { id: 'E-alarm-60s-only', mode: 'alarm', ping: false, alarms: [{ name: 'a60', period: 1 }] },
];
const SEL = process.env.ONLY ? process.env.ONLY.split(',') : INST.filter(i => i.id[0] !== 'E').map(i => i.id); const ACT = INST.filter(i => SEL.includes(i.id)); INST.length = 0; INST.push(...ACT);
const events = []; const t0 = {};
const server = http.createServer((req, res) => {
  let b = ''; req.on('data', d => b += d);
  req.on('end', () => { try { const e = JSON.parse(b); e.t = T(); events.push(e); } catch (x) {} res.writeHead(200, { 'access-control-allow-origin': '*' }); res.end('ok'); });
});
class Cdp {
  constructor(proc) { this.id = 0; this.cb = new Map(); this.buf = ''; proc.stdio[4].on('data', d => { this.buf += d.toString('utf8'); let i; while ((i = this.buf.indexOf('\0')) >= 0) { const m = JSON.parse(this.buf.slice(0, i)); this.buf = this.buf.slice(i + 1); if (m.id && this.cb.has(m.id)) { this.cb.get(m.id)(m); this.cb.delete(m.id); } } }); this.w = proc.stdio[3]; }
  send(method, params = {}) { return new Promise((r, j) => { const id = ++this.id; this.cb.set(id, m => m.error ? j(new Error(method + ': ' + JSON.stringify(m.error))) : r(m.result)); this.w.write(JSON.stringify({ id, method, params }) + '\0'); }); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const meta = { pids: [], inst: {}, swPresence: {}, errors: [] };
  const procs = [];
  for (const I of INST) {
    const dir = path.join(__dirname, 'ext-' + I.id);
    fs.rmSync(dir, { recursive: true, force: true }); fs.cpSync(path.join(__dirname, 'ext-src'), dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'config.js'), 'self.CFG=' + JSON.stringify({ inst: I.id, mode: I.mode, ping: !!I.ping, alarms: I.alarms || null, port }) + ';');
    const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'nk-' + I.id.split('-')[0] + '-'));
    const p = spawn(CHROME, ['--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
    meta.pids.push(p.pid);
    procs.push({ I, p, prof, dir, cdp: new Cdp(p) });
  }
  await sleep(3000);
  // load extension in each, open page where needed
  for (const x of procs) {
    try {
      const r = await x.cdp.send('Extensions.loadUnpacked', { path: x.dir });
      x.extId = r.id; t0[x.I.id] = T();
      if (x.I.page) await x.cdp.send('Target.createTarget', { url: `chrome-extension://${r.id}/page.html` });
    } catch (e) { meta.errors.push(x.I.id + ' ' + e.message); }
  }
  console.log('loaded', procs.map(x => x.extId), meta.errors);
  // poll targets
  const end = T() + DUR;
  while (T() < end) {
    await Promise.all(procs.map(async x => {
      if (!x.extId) return;
      try {
        const r = await x.cdp.send('Target.getTargets');
        const sw = r.targetInfos.filter(t => t.type === 'service_worker' && t.url.includes(x.extId)).length;
        (meta.swPresence[x.I.id] = meta.swPresence[x.I.id] || []).push([Math.round(T() - t0[x.I.id]), sw]);
      } catch (e) {}
    }));
    await sleep(2000);
  }
  // shutdown only our PIDs
  for (const x of procs) { try { await Promise.race([x.cdp.send('Browser.close'), sleep(3000)]); } catch (e) {} }
  await sleep(2000);
  for (const pid of meta.pids) { try { execSync(`taskkill /PID ${pid} /T /F`, { stdio: 'ignore' }); } catch (e) {} }
  for (const x of procs) { try { fs.rmSync(x.prof, { recursive: true, force: true }); } catch (e) {} fs.rmSync(x.dir, { recursive: true, force: true }); }
  server.close();
  const out = { meta: { chromeVersion: '149 (branded, headless=new, temp profile)', duration_s: DUR / 1000, pids_started: meta.pids, errors: meta.errors }, instances: {} };
  for (const I of INST) {
    const ev = events.filter(e => e.inst === I.id).map(e => Object.assign({}, e, { t: Math.round(e.t - t0[I.id]) }));
    out.instances[I.id] = { config: I, events: ev, swTargetPresence: meta.swPresence[I.id] || [] };
  }
  fs.writeFileSync(path.join(__dirname, process.env.RAW || 'raw.json'), JSON.stringify(out));
  console.log('done', events.length);
  process.exit(0);
})();
