// Production entry point. Keep all owner-only probes on the isolated sandbox.
import {remindVisits} from './reminders.mjs';
import worker,{plans,priceFor,reconcileOne,stripe,ecwid} from './index.mjs';
import {reconcileLab,watch,testRequest as acceptReservation} from './jotform-test.mjs';
const off=()=>new Response('Service unavailable',{status:503,headers:{'Cache-Control':'no-store'}});
const missing=()=>new Response(null,{status:404});
const ready=env=>env.MODE==='live'&&env.DB&&env.SITE==='https://blueridgeboost.com'&&
 env.ECWID_STORE_ID==='106136041'&&env.ECWID_TOKEN&&/^(rk|sk)_live_/.test(env.STRIPE_KEY?.trim())&&
 env.WRITE_CREDITS==='yes'&&env.SUMMER_PAUSE==='yes'&&env.DISCOUNT_PATH?.length>=32&&
 env.STRIPE_WEBHOOK_SECRET?.startsWith('whsec_');
const reservations=env=>env.AUTO_LAB==='yes'&&env.BOOKING==='yes'&&env.JOTFORM_LIVE==='yes'&&
 !!env.JOTFORM_API_KEY&&!!env.LAB_MAIL_URL;
const bytes=s=>new TextEncoder().encode(s);
export async function stripeEvent(req,env,now){
 const bad=()=>new Response(null,{status:400});
 const parts=(req.headers.get('stripe-signature')||'').split(',').map(pair=>pair.trim().split('='));
 const t=parts.find(([k])=>k==='t')?.[1];
 if(req.method!=='POST'||!/^\d+$/.test(t||'')||Math.abs(now-Number(t))>300||Number(req.headers.get('content-length'))>1048576)return bad();
 const raw=await req.text();
 const key=await crypto.subtle.importKey('raw',bytes(env.STRIPE_WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 let ok=false;
 for(const [k,v] of parts){
  if(k!=='v1'||!/^[0-9a-f]{64}$/.test(v||''))continue;
  if(await crypto.subtle.verify('HMAC',key,Uint8Array.from(v.match(/../g),s=>parseInt(s,16)),bytes(t+'.'+raw))){ok=true;break}
 }
 if(!ok)return bad();
 let event;
 try{event=JSON.parse(raw)}catch{return bad()}
 const done=()=>new Response(null,{status:204});
 if(!event?.livemode||event.object!=='event')return bad();
 const obj=event.data?.object;
 let id;
 switch(event.type){
  case 'checkout.session.completed':
  case 'checkout.session.async_payment_succeeded':
   if(obj?.mode!=='subscription'||obj.payment_status!=='paid'||obj.metadata?.program!=='brb-lab-v1')return done();
   id=obj.subscription;break;
  case 'customer.subscription.deleted':
  case 'customer.subscription.updated':
   if(obj?.metadata?.program!=='brb-lab-v1')return done();
   id=obj.id;break;
  case 'invoice.paid':
  case 'invoice.payment_failed':
   if((obj?.parent?.subscription_details||obj?.subscription_details)?.metadata?.program!=='brb-lab-v1')return done();
   id=obj.subscription||obj.parent?.subscription_details?.subscription;break;
  default:return done();
 }
 if(!/^sub_[A-Za-z0-9]+$/.test(id||''))return bad();
 // Re-read current records even on retries or out-of-order events. One invoice can only be granted once.
 if(!ready(env))return off();
 const sub=await stripe(env,'subscriptions/'+id);
 if(sub.id!==id)throw Error('Unmatched subscription');
 await reconcileOne(env,sub,now);
 return done();
}
const now=()=>Math.floor(Date.now()/1000);
export default {
 async fetch(req,env){
  if(env.MODE!=='live')return off();
  const {pathname}=new URL(req.url);
  if(pathname==='/health'&&req.method==='GET'){
   return Response.json({checkout:!!(ready(env)&&reservations(env)&&env.ENABLE_CHECKOUT==='yes'),booking:!!(ready(env)&&reservations(env))},{headers:{'Cache-Control':'no-store'}});
  }
  try{
   if(pathname==='/stripe/events')return env.STRIPE_WEBHOOK_SECRET?await stripeEvent(req,env,now()):off();
   if(pathname.startsWith('/discount/')){
    if(req.method!=='POST'||!env.DISCOUNT_PATH||env.DISCOUNT_PATH.length<32||pathname!=='/discount/'+env.DISCOUNT_PATH)return missing();
    if(!ready(env))return Response.json({discounts:[]});
    return await worker.fetch(req,env);
   }
   if(!ready(env))return off();
   if(!reservations(env))return off();
   if(pathname==='/open-lab')return await worker.fetch(req,env);
   if(pathname==='/jotform')return await acceptReservation(req,env);
   if(pathname.startsWith('/lab-watch/'))return await watch(req,env);
   if(!pathname.startsWith('/checkout/'))return missing();
   if(req.method!=='POST'||req.headers.get('Origin')!==env.SITE||env.ENABLE_CHECKOUT!=='yes')return off();
   const name=pathname.split('/').at(-1);
   if(!Object.hasOwn(plans,name)||pathname!=='/checkout/'+name)return missing();
   const data=await req.formData();
   const email=String(data.get('email')||'').trim().toLowerCase();
   if(email.length>254||!/^[-a-z0-9._+]+@[a-z0-9.-]+[.][a-z]{2,}$/.test(email))return Response.redirect(env.SITE+'/stem-lab/?account=required#pricing',303);
   const results=await ecwid(env,'?useExactEmailMatch=true&email='+encodeURIComponent(email));
   if(results.total!==1||results.items[0]?.email?.trim().toLowerCase()!==email||!Number.isSafeInteger(results.items[0]?.id))
    return Response.redirect(env.SITE+'/stem-lab/?account=required#pricing',303);
   // Don't charge if the catalog was edited, the service stopped syncing or the schedule is empty.
   const tick=now();
   const availability=await env.DB.prepare('SELECT 1 AS ok FROM ol_sync WHERE id=1 AND checked>=? AND EXISTS(SELECT 1 FROM ol_slots WHERE time>? AND time<? AND quiet+middle+teen>0 AND staffed>=?)').bind(tick-1200,tick,tick+2592000,+(name!=='open_workshop')).first();
   if(!availability)return off();
   const price=await stripe(env,'prices/'+priceFor(env,name));
   if(!price.active||!price.livemode||price.id!==priceFor(env,name)||price.unit_amount!==plans[name][1]||
    price.currency!=='usd'||price.recurring?.interval!=='month'||price.recurring.interval_count!==1)return off();
   return await worker.fetch(req,{...env,CHECKOUT_EMAIL:email});
  }catch{return off()}
 },
 async scheduled(event,env){
  if(!ready(env))return;
  const t=now();
  if(reservations(env))await reconcileLab(env,t);
  await env.DB.prepare('DELETE FROM ol_references WHERE expires<=?').bind(t).run();
  await env.DB.prepare('DELETE FROM ol_access WHERE expires<=?').bind(t).run();
  await worker.scheduled(event,env);
  await env.DB.prepare('INSERT OR REPLACE INTO ol_sync VALUES(1,?,(SELECT COUNT(*) FROM ol_balance WHERE checked>=?),0)').bind(t,t-1200).run();
  if(reservations(env))await remindVisits(env,t);
 }
};
