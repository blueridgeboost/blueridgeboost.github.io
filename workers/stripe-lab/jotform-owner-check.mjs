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
const sqlRun=q=>JSON.parse(execFileSync(process.execPath,[wrangler,'d1','execute','brb-stripe-lab-staging','--config','wrangler.staging.toml','--remote','--command',q,'--json'],{cwd,encoding:'utf8'}));
const refs=[process.argv[3]];
const start=Number(process.argv[4]),minutes=Number(process.argv[5]);
assert(/^\d{19}$/.test(refs[0])&&Number.isInteger(start)&&[60,90,120].includes(minutes));
if(process.argv[2]==='approve'&&!s.slots.some(x=>x.time>=start&&x.time<start+minutes*60))
 await call(staff,'shift',{start,end:start+minutes*60,quiet:2,middle:0,teen:0,basic:0,gpu:0,teen_gpu:0,staffed:1});
for(const [i,ref] of refs.entries()){
 const d=createHash('sha256').update('263526615266057:'+ref).digest('hex');
 const id=d.slice(0,36);
 const t=start;
if(process.argv[2]==='probe'){
 const ins="INSERT INTO ol_test_requests SELECT '"+d+"',b.customer,b.invoice,"+t+","+minutes+",unixepoch()+90 FROM ol_balance b JOIN staging_owner o ON b.customer=o.customer WHERE o.id=1 AND b.allowance=240 AND o.status='verified'";
 assert.equal(sqlRun(ins)[0].meta.changes,1);
 try{const response=await fetch("https://brb-stripe-lab-staging.stripe-lab.workers.dev/jotform-test",{method:"POST",body:ref});console.log(response.status,response.status===502?await response.text():"")}finally{sqlRun("DELETE FROM ol_test_requests WHERE digest='"+d+"'")}
}

 if(process.argv[2]==='approve'){
 const insert="INSERT INTO ol_test_requests SELECT '"+d+"',b.customer,b.invoice,"+t+","+minutes+",unixepoch()+1800 FROM ol_balance b JOIN staging_owner o ON b.customer=o.customer WHERE o.id=1 AND b.allowance=240 AND o.status='verified'";
 assert.equal(sqlRun(insert)[0].meta.changes,1);
 console.log('approved',minutes);
 }else if(process.argv[2]==='cancel'){
 sqlRun("DELETE FROM ol_test_requests WHERE digest='"+d+"'");
 const booking=(await call(member,'list')).bookings.find(b=>b.id===id&&b.state==='booked');
 if(booking){assert.equal(booking.start,t);assert.equal(booking.minutes,minutes);await call(member,'cancel',{id});console.log('cancelled',minutes,'remaining',240-(await plan()).used)}
 }
}
await call(member,'logout');
await call(staff,'logout');