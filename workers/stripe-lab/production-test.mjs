import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createHmac} from 'node:crypto';
import live from './production.mjs';
import {manage} from './open-lab.mjs';
import {plans,priceFor} from './index.mjs';
const db=new DatabaseSync(':memory:');
for(const file of ['schema','ledger','lifecycle','open-lab','lab-login','verify-lab','jotform-test','january-2027','inventory'])
 db.exec(readFileSync(new URL(file+'.sql',import.meta.url),'utf8'));
const start=Date.parse('2027-01-05T08:00:00-05:00')/1000;
const now=start-86400;
Date.now=()=>now*1000;
const dates={};
for(const {time,staffed,basic,printer,teen_robotics,teen_gpu,gpu} of db.prepare('SELECT * FROM ol_slots ORDER BY time').all()){
 const d=new Date((time-18000)*1000);
 (dates[d.getUTCDate()]??=[]).push(d.getUTCHours()*60+d.getUTCMinutes());
 assert.deepEqual([staffed,basic,printer,teen_robotics,gpu+teen_gpu],[2,1,1,1,1]);
}
assert.deepEqual(Object.keys(dates).map(Number),[5,6,10,12,13,17,19,20,24,26,27,31]);
for(const [d,slots] of Object.entries(dates)){
 const sun=[10,17,24,31].includes(Number(d));
 assert.deepEqual(slots,Array.from({length:sun?8:12},(_,i)=>(sun?600:480)+30*i));
}
console.log('12 January dates, 128 half-hour blocks, Tuesday/Wednesday/Sunday only');
const env={MODE:'live',ENABLE_CHECKOUT:'yes',AUTO_LAB:'yes',BOOKING:'yes',JOTFORM_LIVE:'yes',LAUNCH_CAPS:'yes',WRITE_CREDITS:'yes',SUMMER_PAUSE:'yes',
 STRIPE_KEY:'rk_live_fixture',STRIPE_WEBHOOK_SECRET:'whsec_fixture',DISCOUNT_PATH:'fixture'.repeat(8),JOTFORM_API_KEY:'fixture',ECWID_TOKEN:'fixture',ECWID_STORE_ID:'106136041',SITE:'https://blueridgeboost.com',LAB_MAIL_URL:'https://test.environment.api.powerplatform.com/mail?sig=fixture',STAFF_EMAIL:'owner@example.org',
 DB:{prepare(q){return {bind(...p){const s=db.prepare(q);return {first:()=>s.get(...p),run:()=>({meta:s.run(...p)}),all:()=>({results:s.all(...p)})}}}},batch(xs){db.exec('BEGIN');try{const r=xs.map(x=>x.run());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}}};
for(let i=1;i<=6;i++){
 db.prepare('INSERT INTO credits VALUES(?,?,?,?,?,?,?)').run('s'+i,'i'+i,i,now-10,now+900000,240,now);
 db.prepare('INSERT INTO ol_plans VALUES(?,?,?)').run('i'+i,i>3?'open_workshop':'core_robotics',240);
}
db.exec('INSERT INTO ol_sync VALUES(1,unixepoch(),6,0)');
db.prepare('UPDATE ol_sync SET checked=?').run(now);
const book=(n,activity,at=start)=>manage(env,{role:'member',customer:n},{action:'book',invoice:'i'+n,id:crypto.randomUUID(),student:'Example',age:11,activity,start:at,adult:true,minutes:90},now);
await book(1,'robotics');await assert.rejects(book(2,'robotics',start+1800),/full or closed/);
await book(2,'math');await assert.rejects(book(3,'basic'),/full or closed/);
await book(4,'basic');await assert.rejects(book(5,'basic'),/full or closed/);
await book(5,'printer');
const free=(await manage(env,{role:'member',customer:3},{action:'list'},now)).free;
assert.equal(free.find(s=>s.time===start).spots.staffed60gpu,undefined);
assert.equal(free.find(s=>s.time===start).spots.solo60robotics,undefined);
assert.equal(free.find(s=>s.time===start+5400).spots.staffed60robotics,1);
console.log('Overlaps, equipment limits, two staffed places, and start after prior booking passed');
const staff={customer:-1,role:'staff'};
const change=(resource,quantity)=>manage(env,staff,{action:'capacity',resource,quantity},now);
const count=changes=>manage(env,staff,{action:'sets',changes},now);
const when=start+10800;
const robot=(i,age,kit,t=when,action='book')=>manage(env,{customer:i,role:'member'},
 {action,id:crypto.randomUUID(),invoice:'i'+i,student:'Bob',age,start:t,minutes:90,activity:age<13?'robotics':'teen_robotics',kit,adult:true},now);
const before=db.prepare('SELECT count(*) AS n FROM ol_slots').get().n;
await assert.rejects(manage(env,{customer:1,role:'member'},{action:'sets',changes:{'VEX IQ':2}},now),/Staff/);
await assert.rejects(count({'VEX IQ':2.2}),/number/);
await assert.rejects(change('unknown',1));
await assert.rejects(change('staffed',1),/Capacity below/);
await change('robotics',5);
await change('teen',5);
await change('teen_robotics',4);
assert.equal(db.prepare('SELECT count(*) AS n FROM ol_slots').get().n,before);
const r1=await robot(1,10,'VEX IQ');
await assert.rejects(robot(3,15,'VEX IQ',when+1800,'reference'),/full/);
await assert.rejects(robot(3,15,'VEX IQ',when+1800),/full/);
const second=await robot(2,11,'VEX GO');
await assert.rejects(robot(3,15,'Arduino Uno'),/full/);
await count({'VEX IQ':2});
const r3=await robot(6,14,'VEX IQ',when+1800);
await assert.rejects(count({'VEX GO':4,'VEX IQ':1}),/Capacity below/);
assert.equal(db.prepare("SELECT quantity FROM ol_sets WHERE model='VEX GO'").get().quantity,1);
await assert.rejects(change('robotics',1),/Capacity below/);
assert.equal(db.prepare('SELECT MIN(robotics) AS n FROM ol_slots').get().n,5);
const getSet=async()=> (await manage(env,staff,{action:'list'},now)).free.find(s=>s.time===when+1800).sets['VEX IQ'];
assert.equal(await getSet(),0);
await manage(env,staff,{action:'attendance',id:r3.id,state:'staff_cancel'},now);
assert.equal(await getSet(),1);
await count({'VEX IQ':1});assert.equal(await getSet(),0);
await manage(env,staff,{action:'attendance',id:r1.id,state:'staff_cancel'},now);
await manage(env,staff,{action:'attendance',id:second.id,state:'staff_cancel'},now);
await count({'VEX IQ':0});
await assert.rejects(robot(3,15,'VEX IQ',when,'reference'),/full/);
console.log('Shared kit inventory, staffing across models, mixed ages, atomic edits, access control and restored stock passed');
let outgoing=[],checkoutCount=0;
global.fetch=async(url,o={})=>{
 if(String(url).startsWith('https://app.ecwid.com/')){
  const email=new URL(url).searchParams.get('email');
  return Response.json(email==='member@example.org'?{total:1,items:[{email,id:1}]}:{total:0,items:[]});
 }
 if(String(url)===env.LAB_MAIL_URL){outgoing.push(JSON.parse(o.body));return new Response(null,{status:202})}
 if(url.includes('/prices/')){
  const id=url.split('/').at(-1);
  const name=Object.keys(plans).find(k=>priceFor(env,k)===id);
  return Response.json({id,livemode:true,active:true,currency:'usd',unit_amount:plans[name][1],recurring:{interval:'month',interval_count:1}});
 }
 if(url.endsWith('/checkout/sessions')){
  const f=new URLSearchParams(o.body);assert.equal(f.get('customer_email'),'member@example.org');assert.equal(f.get('automatic_tax[enabled]'),'false');
  assert.equal(f.get('metadata[program]'),'brb-lab-v1');checkoutCount++;return Response.json({url:'https://checkout.stripe.com/fixture'});
 }
 throw Error('Unexpected API request');
};
const post=(path,body,headers={},options=env)=>live.fetch(new Request('https://example.org'+path,{method:'POST',body,headers:{Origin:env.SITE,...headers}}),options);
const guest=await post('/discount/'+env.DISCOUNT_PATH,JSON.stringify({storeId:106136041,cart:{items:[],subtotal:0}}));
assert.deepEqual(await guest.json(),{discounts:[]});
assert.equal((await post('/discount/invalid','{}')).status,404);
const login=async body=>(await post('/open-lab',JSON.stringify(body),{'Content-Type':'application/json'})).json();
for(const [email,staff] of [['other@example.org',false],['member@example.org',true],['owner@example.org',false]])await login({action:'ecwid-start',email,staff});
assert.equal(outgoing.length,0);
for(const [email,staff] of [['member@example.org',false],['owner@example.org',true]]){
 const {challenge}=await login({action:'ecwid-start',email,staff});
 const msg=outgoing.at(-1);assert.equal(msg.email,email);
 const body={action:'ecwid-finish',challenge,code:msg.code};
 const {token}=await login(body);assert(token);assert(!(await login(body)).token);
 const list=await (await post('/open-lab',JSON.stringify({action:'list'}),{'Content-Type':'application/json',Authorization:'Bearer '+token})).json();
 assert.equal(list.staff,staff);assert.equal(list.plans.length,staff?6:1);
}
for(const plan of Object.keys(plans))assert.equal((await post('/checkout/'+plan,new URLSearchParams({email:'member@example.org'}))).status,303);
await post('/checkout/open_workshop',new URLSearchParams({email:'absent@example.org'}));
assert.equal(checkoutCount,4);
assert.equal((await post('/checkout/core_robotics',null,{}, {...env,JOTFORM_API_KEY:''})).status,503);
const event=JSON.stringify({livemode:true,object:'event',type:'invoice.paid',data:{object:{}}});
const signature=t=>'t='+t+',v1='+createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(t+'.'+event).digest('hex');
const send=(raw,t)=>post('/stripe/events',raw,{'Stripe-Signature':signature(t)});
assert.equal((await send(event,now)).status,204);
assert.equal((await send(event+' ',now)).status,400);
assert.equal((await send(event,now-301)).status,400);
console.log('Live routing with mocked providers passed: verified email, staff isolation, four checkouts, inactive controls, signed webhook handling');
