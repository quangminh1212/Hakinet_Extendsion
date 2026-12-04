const { spawn, spawnSync } = require('child_process'); const fs=require('fs'),os=require('os'),path=require('path');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const mode=process.argv[2]||'secure';
(async()=>{
const prof=fs.mkdtempSync(path.join(os.tmpdir(),'sdns-diag-'));
if(mode==='secure')fs.writeFileSync(path.join(prof,'Local State'),JSON.stringify({dns_over_https:{mode:'secure',templates:'https://cloudflare-dns.com/dns-query'}}));
const etl=path.join(prof,'d.etl'),sess='sdns_diag_'+process.pid;
spawnSync('logman',['create','trace',sess,'-p','Microsoft-Windows-DNS-Client','0xFFFFFFFFFFFFFFFF','0xFF','-o',etl,'-ets']);
const p=spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',[`--user-data-dir=${prof}`,'--remote-debugging-port=0','--no-first-run','--headless=new','about:blank'],{stdio:'ignore'});
let port;for(let i=0;i<100&&!port;i++){await sleep(150);try{port=Number(fs.readFileSync(path.join(prof,'DevToolsActivePort'),'utf8').split('\n')[0])}catch{}}
const v=await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
const ws=new WebSocket(v.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
let id=0;const pend=new Map();ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend.has(d.id)){pend.get(d.id)(d);pend.delete(d.id)}};
const send=(method,params={},sessionId)=>new Promise(r=>{const i=++id;pend.set(i,r);ws.send(JSON.stringify({id:i,method,params,sessionId}))});
const tok='diagtok'+Math.random().toString(36).slice(2,8);
await send('Target.createTarget',{url:`http://${tok}.example.com/`});await sleep(5000);
const kids=spawnSync('powershell',['-NoProfile','-Command',`Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | ? {$_.CommandLine -match 'sdns-diag'} | % { "$($_.ProcessId) $($_.CommandLine.Substring(0,[Math]::Min(110,$_.CommandLine.Length)) -replace '.*chrome.exe','') $(if($_.CommandLine -match '--type=([a-z-]+)'){$matches[1]}else{'browser'}) $(if($_.CommandLine -match 'sub-type=(\S+)'){$matches[1]})" }`],{encoding:'utf8'}).stdout;
console.log('procs\n'+kids);
console.log('NETCONN\n'+spawnSync('powershell',['-NoProfile','-Command',"$p=Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | ? {$_.CommandLine -match 'sdns-diag' -and $_.CommandLine -match 'network.mojom'}; 'netpid '+$p.ProcessId; Get-NetTCPConnection -OwningProcess $p.ProcessId -ErrorAction SilentlyContinue | % { \"$($_.RemoteAddress):$($_.RemotePort) $($_.State)\" }"],{encoding:'utf8'}).stdout);
await send('Browser.close');await sleep(1500);if(p.exitCode===null)spawnSync('taskkill',['/PID',String(p.pid),'/T','/F']);
spawnSync('logman',['stop',sess,'-ets']);
const csv=etl.replace('.etl','.csv');spawnSync('tracerpt',[etl,'-o',csv,'-of','CSV','-y']);
const lines=fs.readFileSync(csv,'utf8').split(/\r?\n/);console.log('hdr',lines[0].slice(0,300));
lines.filter(l=>l.includes(tok)).slice(0,8).forEach(l=>console.log(l.slice(0,400)));
console.log('browserPid',p.pid,'token',tok);
try{fs.rmSync(prof,{recursive:true,force:true})}catch{}
})();
