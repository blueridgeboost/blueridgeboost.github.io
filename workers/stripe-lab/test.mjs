import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {checkout,grant,plans,reconcile} from './index.mjs';

const db=new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('./ledger.sql',import.meta.url),'utf8'));
db.exec(readFileSync(new URL('./lifecycle.sql',import.meta.url),'utf8'));
function prepare(sql){
  const st=db.prepare(sql);
  return {bind(...params){
    const args=sql.includes('?1')?[Object.fromEntries(params.map((v,i)=>['?'+(i+1),v]))]:params;
    return {all:()=>({results:st.all(...args)}),run:()=>({meta:st.run(...args)})};
  }};
}
const env={DB:{prepare,batch:list=>list.map(x=>x.all())},ECWID_STORE_ID:'123',MODE:'test',
 STRIPE_KEY:'sk_test_fixture',ECWID_TOKEN:'mock',ENABLE_CHECKOUT:'yes',WRITE_CREDITS:'yes',
 SITE:'https://example.org',SUMMER_PAUSE:'yes'};
for(const key of Object.keys(plans))env['PRICE_'+key.toUpperCase()]='price_'+plans[key][1];
const start=Date.UTC(2027,4,10)/1000,end=Date.UTC(2027,5,10)/1000;
const sub={metadata:{program:'brb-lab-v1',plan:'core_robotics'},id:'sub_1',latest_invoice:'in_1',
 customer:'cus_1',status:'active',current_period_start:start,current_period_end:end,
 items:{data:[{quantity:1,price:{id:'price_12900',currency:'usd',unit_amount:12900,recurring:{interval:'month',interval_count:1}}}]}};
const inv={id:'in_1',subscription:sub.id,customer:sub.customer,charge:'ch_1',amount_paid:12900,
 currency:'usd',billing_reason:'subscription_cycle',status:'paid',lines:{data:[{type:'subscription',
 subscription:sub.id,period:{start,end}}]}};
const ch={id:'ch_1',customer:sub.customer,paid:true,status:'succeeded',amount_captured:12900,currency:'usd'};
assert.equal(grant(sub,inv,ch,start),'in_1');
for(const bad of [{amount_refunded:1},{disputed:true},{paid:false}]) assert.equal(grant(sub,inv,{...ch,...bad},start),null);
assert.equal(grant(sub,{...inv,status:'open'},ch,start),null);
assert.equal(grant(sub,inv,ch,end),null);
assert.equal(grant(sub,inv,ch,end-3600),null);
const req=k=>new Request(env.SITE+'/checkout/'+k,{method:'POST',headers:{Origin:env.SITE}});
let cancel=0;
globalThis.fetch=async(url,options)=>{
 
 if(url.endsWith('/checkout/sessions')){
  const p=new URLSearchParams(options.body);
  assert.equal(p.get('automatic_tax[enabled]'),'false');
  assert.equal(p.get('line_items[0][price]'),'price_'+String(plans[p.get('subscription_data[metadata][plan]')][1]));
  return Response.json({url:'https://checkout.stripe.com/test'});
 }
 if(url.endsWith('subscriptions/sub_1')){assert.equal(new URLSearchParams(options.body).get('cancel_at_period_end'),'true');cancel++;return Response.json({});}
 if(url.includes('/subscriptions?'))return Response.json({data:[sub]});
 if(url.endsWith('/invoices/'+inv.id))return Response.json(inv);
 if(url.endsWith('/charges/ch_1'))return Response.json(ch);
 if(url.endsWith('/customers/cus_1'))return Response.json({email:'member@example.org'});
 if(url.includes('/customers?'))return Response.json({total:1,items:[{id:123,email:'member@example.org'}]});
 throw Error('Unexpected request');
};
for(const key of Object.keys(plans))assert.equal((await checkout(req(key),env,start)).status,303);
assert.equal((await checkout(req('core_robotics'),env,end)).status,503);
assert.equal((await checkout(req('fake'),env,start)).status,400);
await reconcile(env,start);
assert.equal(cancel,1);
sub.cancel_at_period_end=true;
await reconcile(env,start);
assert.equal(db.prepare('SELECT count(*) n FROM credits').get().n,1);
ch.disputed=true;await reconcile(env,start);assert.equal(db.prepare('SELECT COUNT(*) n FROM credits').get().n,0);
ch.disputed=false;
sub.current_period_start=inv.lines.data[0].period.start=Date.UTC(2027,8,1)/1000;
sub.current_period_end=inv.lines.data[0].period.end=Date.UTC(2027,9,1)/1000;
inv.id=sub.latest_invoice='in_2'; sub.cancel_at_period_end=false;
await reconcile(env,sub.current_period_start);
assert.equal(db.prepare('SELECT invoice FROM credits').get().invoice,'in_2');
console.log('Stripe sync, checkout, dispute, renewal, duplicate and May cutoff passed');
await import('./ledger-test.mjs');
