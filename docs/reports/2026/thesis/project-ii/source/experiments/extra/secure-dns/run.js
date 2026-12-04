// secure-dns: what does an OS-level DNS observer see when Chrome browses, DoH off vs forced on.
// Temp profile only; only PIDs started here are stopped. Node 22+ (global WebSocket).
const { spawn, spawnSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const N = Number(process.env.N || 10);
const SITES = ['example.com', 'example.org'];
const DOH = 'https://cloudflare-dns.com/dns-query';
const OUT = path.resolve(__dirname, '../../results/extra-secure-dns.json');
const sleep = ms => new Promise(r => setTimeout(r, ms));

function ps(cmd) {
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', cmd], { encoding: 'utf8', maxBuffer: 1 << 26 });
  return { out: (r.stdout || '').trim(), err: (r.stderr || '').trim(), code: r.status };
}
function cacheSnapshot() {
  const r = ps('$e=@(Get-DnsClientCache | Select-Object Entry,Type,Status,TimeToLive,Data); if($e.Count -eq 0){"[]"}else{ConvertTo-Json -InputObject $e -Compress}');
  try { return JSON.parse(r.out).map(x => ({ entry: String(x.Entry).toLowerCase(), type: x.Type, status: x.Status, ttl: x.TimeToLive, data: x.Data })); }
  catch (e) { return { error: r.out.slice(0, 200) + r.err.slice(0, 200) }; }
}
const isVisited = e => /(^|\.)example\.(com|org)$/.test(e);

async function cdp(port) {
  const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pend = new Map(); const handlers = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } else handlers.forEach(h => h(d)); };
  const send = (method, params = {}, sessionId) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
  return { send, on: h => handlers.push(h), ws };
}

async function browse(c, host) {
  const { result } = (await c.send('Target.createTarget', { url: 'about:blank' }));
  const targetId = result.targetId;
  const { result: a } = await c.send('Target.attachToTarget', { targetId, flatten: true });
  const sid = a.sessionId;
  await c.send('Network.enable', {}, sid); await c.send('Page.enable', {}, sid);
  let remote = null, status = null, loaded = false, failed = null;
  c.on(d => {
    if (d.sessionId !== sid) return;
    if (d.method === 'Network.responseReceived' && d.params.type === 'Document') { remote = d.params.response.remoteIPAddress; status = d.params.response.status; }
    if (d.method === 'Page.loadEventFired') loaded = true;
    if (d.method === 'Network.loadingFailed') failed = d.params.errorText;
  });
  await c.send('Page.navigate', { url: `http://${host}/` }, sid);
  for (let i = 0; i < 100 && !loaded && !failed; i++) await sleep(100);
  await sleep(1200);
  return { host, loaded, failed, status, remoteIPAddress: remote, targetId };
}

function etwStart(name, file) {
  const r = spawnSync('logman', ['create', 'trace', name, '-p', 'Microsoft-Windows-DNS-Client', '0xFFFFFFFFFFFFFFFF', '0xFF', '-o', file, '-ets'], { encoding: 'utf8' });
  return (r.stdout + r.stderr).trim();
}
function etwStopAndCount(name, file, token) {
  const s = spawnSync('logman', ['stop', name, '-ets'], { encoding: 'utf8' });
  const csv = file.replace(/\.etl$/, '.csv');
  const t = spawnSync('tracerpt', [file, '-o', csv, '-of', 'CSV', '-y', '-summary', file + '.sum'], { encoding: 'utf8' });
  let text = ''; try { text = fs.readFileSync(csv, 'utf8'); } catch {}
  const lines = text.split(/\r?\n/);
  const hits = {}; SITES.forEach(h => hits[h] = lines.filter(l => l.toLowerCase().includes(h)).length);
  const tokenLines = token ? lines.filter(l => l.toLowerCase().includes(token)).length : null;
  const cf = lines.filter(l => l.toLowerCase().includes('cloudflare-dns.com')).length;
  return { stop: (s.stdout + s.stderr).trim().split('\n').pop(), tracerptCode: t.status, eventLines: Math.max(0, lines.length - 1), hits, tokenLines, cloudflareLines: cf };
}

async function trial(config, idx, etwOK) {
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), `sdns-${config}-`));
  fs.mkdirSync(path.join(prof, 'Default'), { recursive: true });
  if (config === 'doh_secure') {
    fs.writeFileSync(path.join(prof, 'Local State'), JSON.stringify({ dns_over_https: { mode: 'secure', templates: DOH } }));
  }
  const etl = path.join(prof, 'dns.etl'), sess = `sdns_${config}_${idx}_${process.pid}`;
  let etwStartMsg = null; if (etwOK) etwStartMsg = etwStart(sess, etl);
  const before = cacheSnapshot();
  const p = spawn(CHROME, [`--user-data-dir=${prof}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--headless=new', 'about:blank'], { stdio: 'ignore', detached: false });
  const pid = p.pid; const rec = { config, trial: idx + 1, pid, etwStart: etwStartMsg };
  try {
    let port = null;
    for (let i = 0; i < 100 && !port; i++) { await sleep(150); try { port = Number(fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch {} }
    const c = await cdp(port);
    rec.pages = [];
    const token = `sdns${config === 'default' ? 'a' : 'b'}${idx}x${Math.random().toString(36).slice(2, 8)}`;
    rec.token = token;
    for (const h of [...SITES, `${token}.example.com`]) rec.pages.push(await browse(c, h));
    await sleep(1500);
    rec.cacheAfter = cacheSnapshot();
    try { await c.send('Browser.close'); } catch {}
    for (let i = 0; i < 40; i++) { await sleep(250); if (p.exitCode !== null) break; }
  } catch (e) { rec.error = String(e); }
  if (p.exitCode === null) spawnSync('taskkill', ['/PID', String(pid), '/T', '/F']);
  rec.exitedGracefully = p.exitCode === 0;
  if (etwOK) rec.etw = etwStopAndCount(sess, etl, rec.token);
  rec.before = Array.isArray(before) ? before : before;
  // local state after exit
  try { const ls = JSON.parse(fs.readFileSync(path.join(prof, 'Local State'), 'utf8')); rec.localStateDoh = ls.dns_over_https || null; rec.localStateBuiltInDns = ls.dns_client || null; } catch (e) { rec.localStateError = String(e); }
  try { fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5 }); } catch {}
  const bArr = Array.isArray(before) ? before : [], aArr = Array.isArray(rec.cacheAfter) ? rec.cacheAfter : [];
  rec.visitedBefore = bArr.filter(x => isVisited(x.entry)).length;
  rec.visitedAfter = aArr.filter(x => isVisited(x.entry)).length;
  const bk = new Set(bArr.map(x => x.entry + '|' + x.type));
  rec.newEntries = aArr.filter(x => !bk.has(x.entry + '|' + x.type)).map(x => x.entry);
  rec.tokenInOsCache = aArr.filter(x => rec.token && x.entry.includes(rec.token)).length;
  rec.newVisited = rec.newEntries.filter(isVisited);
  rec.newCloudflare = rec.newEntries.filter(e => /cloudflare/.test(e));
  delete rec.before; // keep size small: counts + new entries retained
  rec.cacheAfterVisited = aArr.filter(x => isVisited(x.entry));
  delete rec.cacheAfter;
  return rec;
}

(async () => {
  const meta = { chromeVersion: ps("(Get-Item '"+CHROME+"').VersionInfo.ProductVersion").out, n: N, sites: SITES, dohTemplate: DOH };
  meta.isAdmin = ps('([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)').out;
  // Clear-DnsClientCache needed no elevation in an earlier probe; it flushes the whole OS cache.
  const clr = ps('Clear-DnsClientCache; "ok"'); meta.clearDnsClientCache = { out: clr.out, err: clr.err.slice(0, 200) };
  const probe = etwStart('sdns_probe_' + process.pid, path.join(os.tmpdir(), 'sdns_probe.etl'));
  meta.etwProbe = { start: probe, stop: spawnSync('logman', ['stop', 'sdns_probe_' + process.pid, '-ets'], { encoding: 'utf8' }).stdout.trim().split('\n').pop() };
  try { fs.rmSync(path.join(os.tmpdir(), 'sdns_probe.etl'), { force: true }); } catch {}
  const etwOK = /completed successfully/i.test(probe);
  const trials = [];
  for (let i = 0; i < N; i++) for (const cfg of ['default', 'doh_secure']) {
    // flush before each trial so that stale entries do not mask a new resolution
    ps('Clear-DnsClientCache');
    trials.push(await trial(cfg, i, etwOK));
    console.log(cfg, i + 1, 'newVisited', trials[trials.length - 1].newVisited.length, 'etw', JSON.stringify(trials[trials.length - 1].etw && trials[trials.length - 1].etw.hits));
  }
  // positive control: an OS-resolver lookup must show up in the cache snapshot method
  ps('Clear-DnsClientCache');
  const b = cacheSnapshot().filter(x => isVisited(x.entry)).length;
  ps('Resolve-DnsName example.com -Type A | Out-Null');
  const ctl = { visitedBefore: b, visitedAfter: cacheSnapshot().filter(x => isVisited(x.entry)).length };
  const summary = {};
  for (const cfg of ['default', 'doh_secure']) {
    const t = trials.filter(x => x.config === cfg);
    summary[cfg] = {
      trials: t.length,
      apexPagesLoaded200: t.every(x => x.pages && x.pages.slice(0, 2).every(p => p.loaded && p.status === 200)),
      trialsWithNewVisitedEntryInOsCache: t.filter(x => x.newVisited.length > 0).length,
      totalVisitedEntriesAfter: t.reduce((s, x) => s + x.visitedAfter, 0),
      trialsWithUniqueNameInOsCache: t.filter(x => x.tokenInOsCache > 0).length,
      etwTrialsWithUniqueName: etwOK ? t.filter(x => x.etw && x.etw.tokenLines > 0).length : null,
      trialsWithCloudflareDnsNameInOsCache: t.filter(x => x.newCloudflare.length > 0).length,
      etwTrialsWithVisitedNameInEvents: etwOK ? t.filter(x => x.etw && (x.etw.hits['example.com'] + x.etw.hits['example.org']) > 0).length : null,
      etwTotalEventLines: etwOK ? t.reduce((s, x) => s + (x.etw ? x.etw.eventLines : 0), 0) : null,
      localStateDoh: t[0] && t[0].localStateDoh,
    };
  }
  fs.writeFileSync(OUT, JSON.stringify({ name: 'secure-dns', meta, positiveControlResolveDnsName: ctl, summary, trials }, null, 1));
  console.log(JSON.stringify(summary, null, 1), ctl);
})();
