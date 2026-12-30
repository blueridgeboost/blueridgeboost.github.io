import staging from './staging.mjs';
import {quote} from './ledger.mjs';
export default {
 fetch(req,env,ctx){return staging.fetch(req,env,ctx)},
 async scheduled(event,env,ctx){
  await staging.scheduled(event,env,ctx);
  if(env.MODE!=='test'||env.ECWID_STORE_ID!=='106136041')return;
  const now=Math.floor(Date.now()/1000);
  const owner=await env.DB.prepare(`SELECT o.customer FROM staging_owner o JOIN credits c ON c.subscription=o.sub
   JOIN claims h ON h.invoice=c.invoice JOIN lab_receipts p ON p.ref=h.cart JOIN lab_activity a ON a.ref=h.cart
   WHERE o.status='verified' AND o.until_ts=0 AND p.order_id='BKZEB' AND a.reason='cancelled'
   AND h.state='released' AND c.minutes=240 AND c.expiry>? AND o.updated>=?
   AND NOT EXISTS(SELECT 1 FROM claims WHERE invoice=c.invoice AND state!='released')`).bind(now+90000,now-120).first();
  if(!owner)return;
  const slot=await env.DB.prepare("INSERT OR IGNORE INTO staging_checks VALUES('abandonment-BKZEB','starting',?)").bind(now).run();
  if(!slot.meta.changes)return;
  const discounts=await quote({storeId:env.ECWID_STORE_ID,cart:{customerId:owner.customer,subtotal:79.99,items:[
   {productId:836469781,amount:1,quantity:6,price:79.99,selectedOptions:[{name:'Sessions',value:'January 24, 31'}]}
  ]}},env,now);
  const ref=discounts[0]?.description.split(' ').at(-1);
  await env.DB.prepare("UPDATE staging_checks SET result=? WHERE name='abandonment-BKZEB'").bind(ref||'failed').run();
 }
};
