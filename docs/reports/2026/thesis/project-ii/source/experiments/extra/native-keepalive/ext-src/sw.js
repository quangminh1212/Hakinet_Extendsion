importScripts('config.js');
const CFG = self.CFG;
const bootId = Math.random().toString(36).slice(2, 8);
let seq = 0;
function log(type, extra) {
  try {
    fetch(`http://127.0.0.1:${CFG.port}/ev`, { method: 'POST', headers: { 'content-type': 'text/plain' },
      body: JSON.stringify(Object.assign({ inst: CFG.inst, src: 'sw', type, bootId, seq: seq++ }, extra || {})) }).catch(() => {});
  } catch (e) {}
}
log('boot');
if (CFG.ping) setInterval(() => log('ping'), 5000);
if (CFG.alarms) {
  chrome.alarms.getAll().then(list => {
    for (const a of CFG.alarms) if (!list.find(x => x.name === a.name)) chrome.alarms.create(a.name, { periodInMinutes: a.period });
    log('alarms_state', { existing: list.map(x => x.name) });
  });
  chrome.alarms.onAlarm.addListener(a => log('alarm', { name: a.name }));
}
if (CFG.mode === 'sw-connect') {
  let opened = false, tries = 0;
  const attempt = () => {
    if (opened || tries++ >= 5) return;
    const p = chrome.runtime.connect({ name: 'sw-to-page' });
    const t0 = Date.now();
    p.onDisconnect.addListener(() => {
      const le = chrome.runtime.lastError && chrome.runtime.lastError.message;
      log('port_disconnect', { lastError: le || null, openMs: Date.now() - t0 });
      if (Date.now() - t0 < 1500) setTimeout(attempt, 2000);
    });
    setTimeout(() => { if (!opened && Date.now() - t0 >= 1000) { opened = true; log('port_open'); } }, 1100);
  };
  setTimeout(attempt, 4000);
}
chrome.runtime.onConnect.addListener(port => {
  log('port_open_incoming', { name: port.name });
  port.onMessage.addListener(m => log('port_msg', { m }));
  port.onDisconnect.addListener(() => log('port_disconnect_incoming'));
});
