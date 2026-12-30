import {catalog,matchSession} from './catalog.mjs';
const prefix='STEM Lab class hours ';
const key=rows=>JSON.stringify(rows.map(r=>[r.product,r.session,r.cents,r.minutes]).sort((a,b)=>a[0]-b[0]));
const products=[...new Set(catalog.map(r=>r.product))];
const sum=(rows,k)=>rows.reduce((n,r)=>n+r[k],0);
const reserve=`INSERT INTO lab_reservations(ref,customer,invoice,selection,minutes,cents,created)
 SELECT ?1,customer,invoice,?2,?3,?4,?5 FROM credits c
 WHERE customer=?6 AND start<=?5 AND expiry>?5 AND checked>=?5-1200
 AND minutes>=?3+COALESCE((SELECT SUM(minutes) FROM claims WHERE invoice=c.invoice AND state!='released'),0)
 AND NOT EXISTS(SELECT 1 FROM lab_reservations r WHERE r.customer=?6 AND r.selection=?2 AND r.invoice IN
 (SELECT invoice FROM credits WHERE customer=?6 AND expiry>?5))
 ORDER BY expiry,subscription LIMIT 1 ON CONFLICT DO NOTHING`;
const lookup=`SELECT r.ref FROM lab_reservations r JOIN claims h ON h.cart=r.ref
 JOIN credits c ON c.invoice=r.invoice WHERE c.customer=? AND r.selection=? AND h.state='held'
 AND c.start<=? AND c.expiry>? AND c.checked>=? AND c.minutes>=(SELECT SUM(minutes) FROM claims WHERE invoice=c.invoice AND state!='released')`;
export async function quote(body,env,now){
 const cart=body?.cart;
 if(String(body?.storeId)!==env.ECWID_STORE_ID||!Number.isSafeInteger(cart?.customerId)||cart.customerId<1||
   cart.discountCoupon||cart.discount||cart.couponDiscount||!Array.isArray(cart.items)||!cart.items.length||cart.items.length>30)return [];
 const lines=cart.items.filter(i=>products.includes(i.productId));
 const rows=lines.map(i=>matchSession(i));
 if(!rows.length||rows.some(r=>!r)||new Set(lines.map(i=>i.productId)).size!==rows.length||
    lines.some(i=>i.discounts?.length)||!Number.isFinite(cart.subtotal)||
    Math.round(cart.subtotal*100)!==cart.items.reduce((n,i)=>n+Math.round(i.price*100)*(i.amount??i.quantity),0))return [];
 const selection=key(rows);
 const [,,out]=await env.DB.batch([
   env.DB.prepare(reserve).bind('LAB-'+crypto.randomUUID(),selection,sum(rows,'minutes'),sum(rows,'cents'),now,cart.customerId),
   env.DB.prepare(`UPDATE lab_activity SET touched=MAX(touched,?),missing_since=NULL WHERE ref IN (
    SELECT r.ref FROM lab_reservations r JOIN claims h ON h.cart=r.ref WHERE r.customer=? AND r.selection=? AND h.state='held')`).bind(now,cart.customerId,selection),
   env.DB.prepare(lookup).bind(cart.customerId,selection,now,now,now-1200)]);
 if(out.results.length!==1)return [];
 return [{type:'PERCENT',value:100,description:prefix+out.results[0].ref,appliesToProducts:rows.map(r=>r.product).sort((a,b)=>a-b)}];
}
export async function record(order,hold,db,now){
 if(!order.id||order.customerId!==hold.customer||order.paymentStatus!=='PAID'||order.fulfillmentStatus==='CANCELLED'||
   !Number.isSafeInteger(order.createTimestamp)||order.createTimestamp<hold.created-5||order.createTimestamp>now+5||
   order.refundedAmount||order.discountCoupon||Math.round(order.discount*100)!==hold.cents)return false;
 if(!validLines(order,hold))return false;
 const result=await db.prepare(`INSERT INTO lab_receipts(order_id,ref,paid_at,recorded)
 SELECT ?,r.ref,?,? FROM lab_reservations r JOIN claims h ON h.cart=r.ref
 WHERE r.ref=? AND r.customer=? AND h.products=? AND (h.state='held' OR (h.state='released' AND EXISTS
 (SELECT 1 FROM lab_activity a WHERE a.ref=r.ref AND a.reason='abandoned'))) ON CONFLICT DO NOTHING`)
 .bind(String(order.id),order.createTimestamp,now,hold.ref,order.customerId,hold.selection).run();
 return result.meta.changes===1;
}
export async function readStore(env,path){
 const r=await fetch('https://app.ecwid.com/api/v3/'+env.ECWID_STORE_ID+'/'+path,
 {headers:{Authorization:'Bearer '+env.ECWID_TOKEN.trim()},redirect:'manual'});
 if(!r.ok){
  const msg=await r.text();
  const detail=msg.match(/read_orders|read_catalog|invalid token|invalid access token|missing scope|insufficient scope|access denied|permission denied|cloudflare|forbidden/i)?.[0]??'';
  throw Error('Ecwid HTTP '+r.status+' '+detail);
 }
 return r.json();
}
function validLines(order,hold){
 if(!Array.isArray(order.items)||!Array.isArray(order.discountInfo))return false;
 const info=(order.discountInfo??[]).flatMap(d=>d.discountInfo??[d]);
 if(info.length!==1||info[0].base!=='CUSTOM'||info[0].type!=='PERCENT'||info[0].value!==100||
    info[0].description!==prefix+hold.ref)return false;
 const rows=order.items.filter(i=>products.includes(i.productId)).map(i=>matchSession(i,true));
 if(rows.some(r=>!r)||key(rows)!==hold.selection||sum(rows,'minutes')!==hold.minutes||sum(rows,'cents')!==hold.cents)return false;
 const applied=info[0].appliesToItems;
 if(applied?.length&&(applied.length!==rows.length||rows.some(r=>!applied.includes(r.product))))return false;
 return true;
}
const inactivity=86400;
const grace=600;
const containsRef=(o,h)=>Array.isArray(o.discountInfo)&&o.discountInfo.flatMap(d=>d.discountInfo??[])
 .concat(o.discountInfo).some(d=>d.description===prefix+h.ref);
async function review(db,h,message){
 await db.prepare("UPDATE lab_activity SET missing_since=NULL,review=? WHERE ref=? AND touched=?").bind(message,h.ref,h.touched).run();
}
async function release(db,h,now,reason){
 await db.prepare(`UPDATE lab_activity SET reason=?,released_at=?,review=NULL
 WHERE ref=? AND touched=? AND reason IS NULL AND EXISTS(
 SELECT 1 FROM claims WHERE cart=? AND state=?)
 AND (?!='abandoned' OR (missing_since<=? AND review IS NULL))`)
 .bind(reason,now,h.ref,h.touched,h.ref,h.state,reason,now-grace).run();
}
async function reconcileHold(db,h,orders,now){
 const found=orders.filter(o=>containsRef(o,h)||String(o.id)===h.order_id);
 if(found.length>1)return review(db,h,'multiple matching orders');
 if(!found.length){
  if(h.state!=='held'||now-h.touched<inactivity)return;
  // Never free hours on missing evidence for a previously observed order.
  if(h.review)return;
  if(orders.some(o=>o.createTimestamp>=h.created-5&&o.discount>0&&
     Array.isArray(o.items)&&o.items.some(i=>JSON.parse(h.selection).some(([id])=>id===i.productId))&&
     !JSON.stringify(o.discountInfo??[]).includes(prefix)))
    return review(db,h,'discount without reference');
  if(h.missing_since==null){
   await db.prepare("UPDATE lab_activity SET missing_since=? WHERE ref=? AND touched=? AND missing_since IS NULL AND reason IS NULL AND review IS NULL").bind(now,h.ref,h.touched).run();
  }else if(now-h.missing_since>=grace)await release(db,h,now,'abandoned');
  return;
 }
 const o=found[0];
 if(!o.id||o.customerId!==h.customer||!containsRef(o,h)||h.order_id&&String(o.id)!==h.order_id)
  return review(db,h,'order identity changed');
 const cancelled=o.paymentStatus==='CANCELLED'||o.fulfillmentStatus==='CANCELLED';
 if(o.paymentStatus==='REFUNDED'||cancelled){
  if(h.state==='released')return;
  if(!cancelled&&o.items?.some(i=>!products.includes(i.productId)))
   return review(db,h,'mixed refund: check class cancellation');
  if(!validLines(o,h)||!Number.isSafeInteger(o.createTimestamp)||o.createTimestamp<h.created-5||
     o.createTimestamp>now+5||['DELIVERED','SHIPPED'].includes(o.fulfillmentStatus))
   return review(db,h,'check refunded registration');
  return release(db,h,now,cancelled?'cancelled':'refunded');
 }
 if(o.paymentStatus==='PARTIALLY_REFUNDED'||o.refundedAmount)
  return review(db,h,'partial refund');
 if(h.state==='spent'){
  if(o.paymentStatus!=='PAID')await review(db,h,'payment changed');
  return;
 }
 if(!await record(o,h,db,now))await review(db,h,'pending or unmatched order');
}
export async function settleOrders(env,now,owner=null){
 const db=env.DB;
 const holds=(await db.prepare(`SELECT r.ref,r.customer,r.invoice,r.minutes,r.created,r.cents,
 h.products AS selection,h.state,a.touched,a.missing_since,a.review,p.order_id
 FROM lab_reservations r JOIN claims h ON r.ref=h.cart JOIN lab_activity a ON a.ref=r.ref
 LEFT JOIN lab_receipts p ON p.ref=r.ref
 WHERE (? IS NULL OR r.customer=?) AND (h.state='held' OR
 ((h.state='spent' OR a.reason='abandoned') AND EXISTS
 (SELECT 1 FROM credits c WHERE c.invoice=r.invoice AND c.expiry>?)))
 ORDER BY r.created`).bind(owner,owner,now).all()).results;
 const failures=[];
 for(const customer of new Set(holds.map(h=>h.customer))){
  try{
   const pending=holds.filter(h=>h.customer===customer);
   const orders=[],seen=new Set();
   let total;
   do{
    const page=await readStore(env,'orders?customerId='+customer+'&createdFrom='+Math.max(0,pending[0].created-5)+'&limit=100&offset='+orders.length);
    if(!Array.isArray(page.items)||!Number.isSafeInteger(page.total)||page.total<0||
       total!==undefined&&total!==page.total||!page.items.length&&page.total>orders.length)
     throw Error('Incomplete Ecwid order scan');
    total=page.total;
    for(const o of page.items){
     if(!o.id||seen.has(String(o.id))||o.customerId!==customer)throw Error('Invalid Ecwid order page');
     seen.add(String(o.id));orders.push(o);
    }
   }while(orders.length<total);
   if(orders.length!==total)throw Error('Order count changed');
   for(const h of pending)await reconcileHold(db,h,orders,now);
  }catch(e){failures.push(e)}
 }
 if(failures.length)throw failures[0];
}
