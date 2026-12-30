import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {quote,record,settleOrders} from './ledger.mjs';
import {catalog} from './catalog.mjs';
const sql=new DatabaseSync(':memory:');
for(const f of ['schema.sql','ledger.sql','ledger.sql','lifecycle.sql','lifecycle.sql'])sql.exec(readFileSync(new URL(f,import.meta.url),'utf8'));
const DB={prepare(query){return {bind(...args){
 const st=sql.prepare(query);
 const p=query.includes('?1')?[Object.fromEntries(args.map((x,i)=>['?'+(i+1),x]))]:args;
 return {all:()=>({results:st.all(...p)}),run:()=>({meta:st.run(...p)})};
}}},batch(statements){sql.exec('BEGIN');try{const out=statements.map(s=>s.all());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}};
const env={DB,ECWID_STORE_ID:'101',ECWID_TOKEN:'fixture'};
const now=1800000000;
function credit(id,m=240){
 sql.prepare('INSERT INTO credits VALUES(?,?,?,?,?,?,?)').run('sub'+id,'inv'+id,id,now-100,now+3600,m,now);
}
const line=r=>({productId:r.product,amount:1,quantity:6,price:r.cents/100,selectedOptions:[{name:r.option,value:r.session}]});
function payload(id,r){
 return {storeId:101,cart:{customerId:id,subtotal:r.cents/100,items:[line(r)]}};
}
const q=b=>quote(b,env,now);
const state=ref=>sql.prepare('SELECT state FROM claims WHERE cart=?').get(ref).state;
const holds=id=>sql.prepare('SELECT * FROM lab_reservations WHERE customer=?').all(id);
function paid(b,d,id){
 return {id,customerId:b.cart.customerId,paymentStatus:'PAID',createTimestamp:now,discount:b.cart.subtotal,
  items:b.cart.items.map(i=>({...i,quantity:1})),discountInfo:[{base:'CUSTOM',type:'PERCENT',value:100,description:d.description,appliesToItems:d.appliesToProducts}]};
}
assert.equal(catalog.length,34);
assert.equal(new Set(catalog.map(r=>r.product+'|'+r.session)).size,34);
for(const [i,r] of catalog.entries()){
 const id=i+100;credit(id,r.minutes);
 const b=payload(id,r);
 if(r.student)b.cart.items[0].selectedOptions.push({name:"Child's Name",value:'example'},{name:"Child's Age",value:'example'});
 const [d]=await q(b);
 assert.equal(d.value,100);
 assert.deepEqual(await q(b),[d]);
 const [h]=holds(id);
 assert.equal(h.minutes,r.minutes);
 assert(!h.selection.includes('example'));
 const order=paid(b,d,'ec'+i);
 assert(await record(order,h,DB,now));
 assert(!await record(order,h,DB,now));
 assert.equal(state(h.ref),'spent');
 assert.deepEqual(await q(b),[]);
 credit(id+200,r.minutes-1);
 assert.deepEqual(await q(payload(id+200,r)),[]);
}
const jan=catalog.find(r=>r.product===836469781);
const feb=catalog.find(r=>r.product===jan.product&&r.session.startsWith('Feb'));
credit(1);
const b=payload(1,jan);
for(const patch of [{customerId:undefined},{customerId:9},{subtotal:0},{discountCoupon:{}},{discount:3},{items:[]},
 {items:[{...line(jan),price:1}]},{items:[{...line(jan),amount:2}],subtotal:159.98},
 {items:[{...line(jan),selectedOptions:[]}]},{items:[line(jan),line(jan)],subtotal:159.98}]){
 assert.deepEqual(await q({...b,cart:{...b.cart,...patch}}),[]);
}
assert.deepEqual(await q({...b,storeId:2}),[]);
assert.deepEqual(await quote(b,env,now+1300),[]);
const [[d],[dupe]]=await Promise.all([q(b),q(b)]);
assert.deepEqual(d,dupe);
assert.equal(holds(1).length,1);
assert.deepEqual(await q(payload(1,feb)),[]);
const [h]=holds(1),order=paid(b,d,'EC-123');
for(const patch of [{paymentStatus:'AWAITING_PAYMENT'},{paymentStatus:'REFUNDED'},{customerId:99},{id:''},
 {fulfillmentStatus:'CANCELLED'},{discount:1},{refundedAmount:1},{createTimestamp:now-300},{discountInfo:[]},
 {items:[{...order.items[0],quantity:2}]},{items:[{...line(feb),quantity:1}]},
 ...[{base:'ITEM'},{description:'STEM Lab class hours'},{value:1},{appliesToItems:[12]}].map(x=>({discountInfo:[{...order.discountInfo[0],...x}]}))])
 assert.equal(await record({...order,...patch},h,DB,now),false);
assert.equal(state(h.ref),'held');
globalThis.fetch=async()=>new Response('',{status:403});
await assert.rejects(settleOrders(env,now,1),/403/);
assert.equal(state(h.ref),'held');
let calls=0;
globalThis.fetch=async url=>{
 const u=new URL(url);calls++;
 assert.equal(u.searchParams.get('customerId'),'1');
 return Response.json({total:2,items:[u.searchParams.get('offset')==='0'?{...order,id:'unrelated',discountInfo:[]}:order]});
};
await settleOrders(env,now,1);
await settleOrders(env,now,1);
assert.equal(calls,4);
assert.equal(state(h.ref),'spent');
assert.deepEqual(await q(payload(1,feb)),[]);
const other=catalog.find(r=>r.product===770395015);
const b2=payload(1,other),[d2]=await q(b2),h2=holds(1).find(x=>x.ref!==h.ref);
assert.equal(await record(paid(b2,d2,order.id),h2,DB,now),false);
assert.equal(state(h2.ref),'held');
assert(await record(paid(b2,d2,'EC-124'),h2,DB,now));
assert.equal(sql.prepare("SELECT SUM(minutes) n FROM claims WHERE invoice='inv1' AND state='spent'").get().n,240);
assert.deepEqual(await q(payload(1,catalog[6])),[]);
console.log('34 exact sessions passed; paid, repeat, changed, unpaid, refund, pagination, permissions and hour caps passed');

for(const [plan,limit,count] of [['Workshop',0,0],['Core',240,2],['Plus',480,4],['Homeschool',960,8]]){
 const id=1000+limit;
 credit(id,limit);
 let used=0;
 for(const row of [...catalog].sort((a,b)=>a.minutes-b.minutes)){
  const result=await q(payload(id,row));
  if(row.minutes+used>limit)assert.equal(result.length,0,plan);
  else {assert.equal(result.length,1,plan);used+=row.minutes}
 }
 assert.equal(sql.prepare('SELECT COALESCE(SUM(minutes),0) n FROM lab_reservations WHERE customer=?').get(id).n,used);
 assert(used<=limit);
}
credit(4444);
const mix=payload(4444,jan);
mix.cart.items.push({productId:44444,price:79,amount:1});
mix.cart.subtotal=158.99;
const [mixed]=await q(mix);
assert.deepEqual(mixed.appliesToProducts,[jan.product]);
const paidMixed=paid(mix,mixed,'MIXED');
paidMixed.discount=79.99;
assert(await record(paidMixed,holds(4444)[0],DB,now));
credit(5555);
const both=payload(5555,jan);
both.cart.items.push(line(other));
both.cart.subtotal=159.98;
const [two]=await q(both);
both.cart.items.reverse();
assert.deepEqual(await q(both),[two]);
assert.equal(holds(5555).length,1);
assert.equal(holds(5555)[0].minutes,240);
assert(await record(paid(both,two,'BOTH'),holds(5555)[0],DB,now));
console.log('All four allowances, mixed cart exclusion and reordered multi-class checkout passed');

function setup(id){
 credit(id,120);
 sql.prepare('UPDATE credits SET expiry=? WHERE customer=?').run(now+200000,id);
 return payload(id,jan);
}
async function runScan(id,orders,at=now+10){
 globalThis.fetch=async()=>Response.json({total:orders.length,items:orders});
 await settleOrders(env,at,id);
}
const activity=ref=>sql.prepare('SELECT * FROM lab_activity WHERE ref=?').get(ref);
const refresh=(id,at)=>sql.prepare('UPDATE credits SET checked=? WHERE customer=?').run(at,id);
const day=now+86400;
const ab=setup(6000),[ad]=await q(ab),[ah]=holds(6000);
await runScan(6000,[],day-1);
assert.equal(activity(ah.ref).missing_since,null);
await runScan(6000,[],day);
await runScan(6000,[],day+599);
assert.equal(state(ah.ref),'held');
globalThis.fetch=async()=>Response.json({total:1,items:[]});
await assert.rejects(settleOrders(env,day+600,6000),/Incomplete/);
assert.equal(state(ah.ref),'held');
refresh(6000,day+601);
assert.deepEqual(await quote(ab,env,day+601),[ad]);
await runScan(6000,[],day+603);
assert.equal(activity(ah.ref).missing_since,null);
const later=day+86400+602;
await runScan(6000,[],later);
await runScan(6000,[],later+600);
assert.equal(state(ah.ref),'released');
refresh(6000,later+601);
const [again]=await quote(ab,env,later+601);
assert.notEqual(again.description,ad.description);
const late=paid(ab,ad,'late');
late.createTimestamp=later+602;
await runScan(6000,[late],later+605);
assert.equal(state(ah.ref),'spent');
assert.equal((await quote(ab,env,later+606)).length,0);
for(const [id,status] of [[6001,'REFUNDED'],[6002,'CANCELLED'],[6003,'PARTIALLY_REFUNDED'],[6004,'AWAITING_PAYMENT'],[6005,'DELIVERED'],[6006,'CANCEL_ZERO']]){
 const b=setup(id),[d]=await q(b),[h]=holds(id),o=paid(b,d,'order'+id);
 if(id!==6004)await runScan(id,[o]);
 if(id===6005)o.fulfillmentStatus='DELIVERED';
 if(id===6006)o.fulfillmentStatus='CANCELLED';
 else o.paymentStatus=id===6005?'REFUNDED':status;
 await runScan(id,[o],day);
 await runScan(id,[o],day+650);
 if([6001,6002,6006].includes(id)){
  assert.equal(state(h.ref),'released');
  assert.equal(sql.prepare('SELECT COUNT(*) n FROM lab_events WHERE ref=?').get(h.ref).n,1);
  refresh(id,day+700);
  assert.equal((await quote(b,env,day+700)).length,1);
 }else{
  await runScan(id,[],day+800);
  await runScan(id,[],day+1600);
  assert(activity(h.ref).review);
  assert.equal(state(h.ref),id===6004?'held':'spent');
 }
}
console.log('Idle holds, interrupted scans, activity reset, rebooking, late payment, full and partial refunds, pending and cancelled orders passed');

await runScan(4444,[{...paidMixed,paymentStatus:'REFUNDED'}]);
assert.equal(state(holds(4444)[0].ref),'spent');
assert.match(activity(holds(4444)[0].ref).review,/mixed/);
const missing=setup(6010),[md]=await q(missing);
await runScan(6010,[{...paid(missing,md,'lost'),discountInfo:[]}],day);
await runScan(6010,[],day+800);
assert.equal(state(holds(6010)[0].ref),'held');
const expired=setup(6011),[ed]=await q(expired);
await runScan(6011,[paid(expired,ed,'old')]);
sql.prepare("UPDATE credits SET invoice='next',minutes=120,checked=? WHERE customer=6011").run(day);
await runScan(6011,[{...paid(expired,ed,'old'),paymentStatus:'REFUNDED'}],day);
assert.equal(state(holds(6011)[0].ref),'spent');
assert.equal((await quote(expired,env,day)).length,1);
console.log('Mixed refunds, missing discount reference and invoice isolation passed');
