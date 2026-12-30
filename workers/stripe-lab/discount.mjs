// A single INSERT ... SELECT serializes competing claims in D1 (SQLite).
// Repeated calculations for the same cart return the original reservation.
export const reserveSQL = `INSERT INTO claims(cart,invoice,products,minutes,created)
 SELECT ?1,invoice,?2,?3,?4 FROM credits c
 WHERE customer=?5 AND start<=?4 AND expiry>?4 AND checked>=?4-1200
 AND minutes >= ?3 + COALESCE((SELECT SUM(h.minutes) FROM claims h
    WHERE h.invoice=c.invoice AND state!='released'),0)
 ORDER BY expiry,subscription LIMIT 1 ON CONFLICT(cart) DO NOTHING`;
export const verifySQL = `SELECT 1 FROM claims h JOIN credits c ON c.invoice=h.invoice
 WHERE h.cart=?1 AND h.products=?2 AND h.minutes=?3 AND h.state='held'
 AND c.customer=?5 AND c.start<=?4 AND c.expiry>?4 AND c.checked>=?4-1200`;
export async function discount(body,env,now) {
  const {cart}=body;
  // Never use an email or a customer-controlled field as the order identifier.
  if(String(body.storeId)!==env.ECWID_STORE_ID || !cart ||
     !Number.isSafeInteger(cart.customerId) || cart.customerId<=0 ||
     !cart.id || !/^[a-zA-Z0-9_-]{1,100}$/.test(String(cart.id)) ||
     cart.discountCoupon || cart.discount || cart.couponDiscount ||
     !Array.isArray(cart.items) || !cart.items.length || cart.items.length>30) return [];
  const ids=[...new Set(cart.items.map(i=>i.productId))];
  if(!ids.every(Number.isSafeInteger)) return [];
  const {results}=await env.DB.prepare('SELECT * FROM classes WHERE product IN ('+
    ids.map(()=>'?').join(',')+')').bind(...ids).all();
  const {results:sessions}=await env.DB.prepare('SELECT * FROM class_sessions WHERE product IN ('+
    ids.map(()=>'?').join(',')+')').bind(...ids).all();
  const variants=[];
  const included=[];
  let minutes=0;
  for(const product of ids) {
    const options=sessions.filter(row=>row.product===product);
    let row=results.find(row=>row.product===product);
    if(!options.length && !row) continue;
    const selected=cart.items.find(item=>item.productId===product).selectedOptions??[];
    if(options.length) {
      if(!Array.isArray(selected)||selected.length!==1||selected[0]?.name!=='Sessions')return [];
      row=options.find(r=>r.session===selected[0].value);
      if(!row)return [];
      variants.push([product,row.session]);
    } else if(selected.length)return [];
    const items=cart.items.filter(i=>i.productId===row.product);
    if(items.length!==1) return [];
    const item=items[0];
    if((item.amount??item.quantity)!==1 || (item.quantity??1)!==1 ||
       (item.combinationId && !options.length) || item.discounts?.length ||
       Math.round(item.price*100)!==row.cents) return [];
    included.push(row.product);
    minutes+=row.minutes;
  }
  if(!minutes) return [];
  const args=[String(cart.id),included.sort().join(',')+(variants.length?'|'+JSON.stringify(variants.sort()):''),minutes,now,cart.customerId];
  const [,check]=await env.DB.batch([reserveSQL,verifySQL].map(sql=>env.DB.prepare(sql).bind(...args)));
  return check.results.length ? [{type:'PERCENT',value:100,description:'STEM Lab class hours',
    appliesToProducts:included}] : [];
}
export async function callback(req,env,now) {
  if(!env.DISCOUNT_PATH || env.DISCOUNT_PATH.length<32 ||
     new URL(req.url).pathname!=='/discount/'+env.DISCOUNT_PATH ||
     req.method!=='POST') return new Response(null,{status:404});
  return Response.json({discounts:await discount(await req.json(),env,now)});
}