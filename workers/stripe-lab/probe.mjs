import worker from './index.mjs';
export default {
 async fetch(request,env,ctx) {
   if(new URL(request.url).pathname!=='/ecwid-check-9bfa17c6') return worker.fetch(request,env,ctx);
   if(request.method==='POST' && env.MODE==='test') {
     ctx.waitUntil((async()=>{
       const {storeId,cart}=await request.json();
       if(String(storeId)!=='106136041'||!cart)return;
       await env.DB.prepare('INSERT INTO ecwid_probe VALUES(?,?,?,1) ON CONFLICT(has_id,has_customer,has_items) DO UPDATE SET requests=requests+1')
         .bind(Number(!!cart.id),Number(Number.isSafeInteger(cart.customerId)&&cart.customerId>0),Number(Array.isArray(cart.items)&&cart.items.length>0)).run();
     })().catch(()=>{}));
   }
   return Response.json({discounts:[]});
 }
};