const { spawn, spawnSync } = require('child_process'); const fs=require('fs'),os=require('os'),path=require('path');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
const prof=fs.mkdtempSync(path.join(os.tmpdir(),'sdns-diag-'));
fs.writeFileSync(path.join(prof,'Local State'),JSON.stringify({dns_over_https:{mode:'secure',templates:'https://cloudflare-dns.com/dns-query'}}));
const p=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[`--user-data-dir=${prof}`,'--remote-debugging-port=0','--no-first-run','--headless=new','about:blank'],{stdio:'ignore'});
let port;for(let i=0;i<100&&!port;i++){await sleep(150);try{port=Number(fs.readFileSync(path.join(prof,'DevToolsActivePort'),'utf8').split('\n')[0])}catch{}}
const v=await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
const ws=new WebSocket(v.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
let id=0;const pend=new Map();ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend.has(d.id)){pend.get(d.id)(d);pend.delete(d.id)}};
const send=(method,params={},sessionId)=>new Promise(r=>{const i=++id;pend.set(i,r);ws.send(JSON.stringify({id:i,method,params,sessionId}))});
for(const u of ['http://example.com/','chrome://histograms/','chrome://net-internals/#dns']){
 const {result}=await send('Target.createTarget',{url:u});
 const a=(await send('Target.attachToTarget',{targetId:result.targetId,flatten:true})).result;
 await sleep(2500);
 const ev=await send('Runtime.evaluate',{expression:'document.body.innerText',returnByValue:true},a.sessionId);
 const t=(ev.result&&ev.result.result&&ev.result.result.value)||JSON.stringify(ev).slice(0,300);
 console.log('==',u,t.length);
 if(u.includes('histograms')) console.log(t.split('\n').filter(l=>/Histogram: (Net\.DNS|Net\.Dns|Net\.Doh|Net\.Secure)/i.test(l)).slice(0,80).join('\n'));
 else if(u.includes('net-int')) console.log(t.slice(0,1500));
}
await send('Browser.close');await sleep(1500);if(p.exitCode===null)spawnSync('taskkill',['/PID',String(p.pid),'/T','/F']);
try{fs.rmSync(prof,{recursive:true,force:true})}catch{}
})();
