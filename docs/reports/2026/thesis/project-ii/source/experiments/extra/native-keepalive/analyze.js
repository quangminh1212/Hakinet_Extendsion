const fs=require('fs');const r=JSON.parse(fs.readFileSync(__dirname+'/raw-main.json'));const e2=JSON.parse(fs.readFileSync(__dirname+'/raw-E.json'));Object.assign(r.instances,e2.instances);r.meta.pids_started=[...r.meta.pids_started,...e2.meta.pids_started];r.meta.run2_duration_s=e2.meta.duration_s;
const st=a=>{if(!a.length)return null;const s=[...a].sort((x,y)=>x-y);const m=a.reduce((p,c)=>p+c,0)/a.length;return{n:a.length,min:s[0],median:s[s.length>>1],mean:Math.round(m),max:s[s.length-1]}};
const out={meta:r.meta,instances:{},summary:{}};
for(const[k,v]of Object.entries(r.instances)){
  const ev=v.events.filter(e=>e.src==='sw');
  const boots=ev.filter(e=>e.type==='boot').map(e=>({bootId:e.bootId,t_ms:e.t}));
  const per={};for(const b of boots){const mine=ev.filter(e=>e.bootId===b.bootId);const pings=mine.filter(e=>e.type==='ping').map(e=>e.t);const al=mine.filter(e=>e.type==='alarm');const last=Math.max(...mine.map(e=>e.t));per[b.bootId]={boot_t_ms:b.t_ms,last_event_t_ms:last,alive_span_s:+((last-b.t_ms)/1000).toFixed(1),n_pings:pings.length,n_alarms:al.length};}
  const pings=ev.filter(e=>e.type==='ping').map(e=>e.t);
  const pg=pings.slice(1).map((t,i)=>t-pings[i]);
  const alarms={};ev.filter(e=>e.type==='alarm').forEach(e=>(alarms[e.name]=alarms[e.name]||[]).push(e.t));
  const al={};for(const[n,ts]of Object.entries(alarms)){const iv=ts.slice(1).map((t,i)=>t-ts[i]);al[n]={firings:ts.length,intervals_ms:iv,stats:st(iv)};}
  const pres=v.swTargetPresence;const first0=pres.find(p=>p[1]===0);
  const pageEv=v.events.filter(e=>e.src==='page'&&e.type!=='page_msg_sent').map(e=>({type:e.type,t_ms:e.t,lastError:e.lastError}));
  out.instances[k]={config:v.config,boots:per,ping_gap_ms:st(pg),max_ping_gap_ms:pg.length?Math.max(...pg):null,alarms:al,sw_target_first_absent_ms:first0?first0[0]:null,sw_target_samples:pres.length,sw_target_present_samples:pres.filter(p=>p[1]>0).length,page_events:pageEv,raw_events:v.events,sw_target_presence:pres};
  out.summary[k]={boots:boots.length,alive_span_s_first_boot:Object.values(per)[0]?.alive_span_s,sw_target_first_absent_ms:first0?first0[0]:null,sw_present_fraction:+(pres.filter(p=>p[1]>0).length/pres.length).toFixed(3),alarm_stats:Object.fromEntries(Object.entries(al).map(([n,a])=>[n,a.stats&&{firings:a.firings,...a.stats}]))};
}
fs.writeFileSync(__dirname+'/../../results/extra-native-keepalive.json',JSON.stringify(out,null,1));
console.log(JSON.stringify(out.summary,null,1));
for(const k of Object.keys(out.instances))console.log(k,JSON.stringify(out.instances[k].boots),JSON.stringify(out.instances[k].page_events.slice(0,6)));
