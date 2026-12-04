const CFG = self.CFG;
function log(type, extra) {
  fetch(`http://127.0.0.1:${CFG.port}/ev`, { method: 'POST', headers: { 'content-type': 'text/plain' },
    body: JSON.stringify(Object.assign({ inst: CFG.inst, src: 'page', type }, extra || {})) }).catch(() => {});
}
log('page_ready');
chrome.runtime.onConnect.addListener(port => {
  log('page_onConnect', { name: port.name });
  port.onDisconnect.addListener(() => log('page_port_disconnect', { lastError: (chrome.runtime.lastError && chrome.runtime.lastError.message) || null }));
});
if (CFG.mode === 'page-connect' || CFG.mode === 'page-connect-msg') {
  const port = chrome.runtime.connect({ name: 'page-to-sw' });
  log('page_connect_called');
  port.onDisconnect.addListener(() => log('page_port_disconnect', { lastError: (chrome.runtime.lastError && chrome.runtime.lastError.message) || null }));
  if (CFG.mode === 'page-connect-msg') setInterval(() => { try { port.postMessage('hi'); log('page_msg_sent'); } catch (e) { log('page_msg_error', { e: String(e) }); } }, 20000);
}
