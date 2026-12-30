// Local owner preview. Requires authenticated Wrangler on this computer.
import http from 'node:http';
import {randomBytes,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cwd=fileURLToPath(new URL('.',import.meta.url));
const origin='http://localhost:1313';
const code=randomBytes(32).toString('hex'),hash=createHash('sha256').update(code).digest('hex');
const sql="INSERT INTO ol_access SELECT '"+hash+"',customer,'staff',unixepoch()+600,'code' FROM staging_owner WHERE id=1 AND status='verified' AND updated>=unixepoch()-1200";
const wrangler=process.env.WRANGLER_JS;
if(!wrangler)throw Error('Set WRANGLER_JS to the installed Wrangler CLI entry file');
const result=JSON.parse(execFileSync(process.execPath,[wrangler,'d1','execute','brb-stripe-lab-staging','--config','wrangler.staging.toml','--remote','--command',sql,'--json'],{cwd,encoding:'utf8'}));
if(result[0]?.meta?.changes!==1)throw Error('Owner membership needs a fresh sync.');
import assert from 'node:assert/strict';
async function call(token,action,data={}){
 const r=await fetch('https://brb-stripe-lab-staging.stripe-lab.workers.dev/open-lab',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({action,...data})});
 const body=await r.json();
 if(!r.ok)throw Error(action+' '+body.error);
 return body;
}
const login=async code=>(await call(null,'login',{code})).token;
const staff=await login(code);
const s=await call(staff,'list');
const member=await login((await call(staff,'invite',{customer:s.customer})).code);
const plan=async()=> (await call(member,'list')).plans.find(p=>p.customer===s.customer&&p.allowance===240);
const p=await plan();
const check=async n=>{
 const b=await plan();
 assert.equal(b.used-p.used,n);
 assert.equal(b.class_left,p.class_left);
 console.log('Open Lab minutes remaining',b.allowance+b.adjustments-b.used,'class balance unchanged');
};
const start=Date.parse('2026-12-21T15:00:00Z')/1000;
const shift={start,end:start+10800,quiet:2,middle:0,teen:0,basic:0,gpu:0,teen_gpu:0,staffed:1};
await check(0);
if(!s.slots.some(x=>x.time>=start&&x.time<shift.end))await call(staff,'shift',shift);
const post=ref=>fetch("https://brb-stripe-lab-staging.stripe-lab.workers.dev/jotform-test",{method:'POST',body:ref+'|Quiet room ? math'});
const sqlRun=q=>JSON.parse(execFileSync(process.execPath,[wrangler,'d1','execute','brb-stripe-lab-staging','--config','wrangler.staging.toml','--remote','--command',q,'--json'],{cwd,encoding:'utf8'}));
for(const minutes of [60,90]){
 const ref=BigInt('0x'+randomBytes(10).toString('hex')).toString();
 const d=createHash('sha256').update('263526615266057:'+ref).digest('hex');
 const id=d.slice(0,36);
 assert.equal((await post(ref)).status,403);
 const t=start+(minutes===60?0:3600);
 const insert="INSERT INTO ol_test_requests SELECT '"+d+"',b.customer,b.invoice,"+t+","+minutes+",unixepoch()+300 FROM ol_balance b JOIN staging_owner o ON b.customer=o.customer WHERE o.id=1 AND b.allowance=240 AND o.status='verified'";
 assert.equal(sqlRun(insert)[0].meta.changes,1);
 try{
 const r=await post(ref);
 assert.equal(r.status,200);
 const times=await r.json();
 assert.equal(times.availableBeforeBooking,1);console.log(times);
 assert.equal(Date.parse(times.start+'-05:00')/1000,t);
 assert.equal(Date.parse(times.end+'-05:00')/1000,t+minutes*60);
 assert.equal((await post(ref)).status,409);
 await check(minutes);
 }finally{
 if((await call(member,'list')).bookings.some(b=>b.id===id&&b.state==='booked'))await call(member,'cancel',{id});
 sqlRun("DELETE FROM ol_test_requests WHERE digest='"+d+"'");
 }
 await check(0);
}
await call(member,'logout');
await call(staff,'logout');