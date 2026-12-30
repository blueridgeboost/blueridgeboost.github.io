import {syncLab} from './verify-lab.mjs';
import {testRequest,watch,reconcileLab} from './jotform-test.mjs';
import {booking} from './open-lab.mjs';
import worker,{stripe,grant,saveGrant} from './index.mjs';
import {quote,settleOrders} from './ledger.mjs';
import {audit} from './audit.mjs';
async function sync(env,now,o){
 let sub;
 if(o.sub) sub=await stripe(env,'subscriptions/'+o.sub);
 else {
  const cs=await stripe(env,'customers?email='+encodeURIComponent(o.email)+'&limit=100');
  if(cs.has_more)return 'ambiguous';
  const matches=[];
  for(const c of cs.data){
   const page=await stripe(env,'subscriptions?customer='+c.id+'&status=active&limit=100');
   if(page.has_more)return 'ambiguous';
   matches.push(...page.data.filter(s=>s.metadata?.plan==='core_robotics'&&s.metadata.program==='brb-lab-v1'));
  }
  if(matches.length!==1)return 'matches '+matches.length;
  sub=matches[0];
 }
 if(sub.livemode!==false||sub.status!=='active'||sub.metadata.plan!=='core_robotics'||sub.items.data[0].price.id!==env.PRICE_CORE_ROBOTICS)return 'inactive';
 const c=await stripe(env,'customers/'+sub.customer);
 if(c.email?.toLowerCase()!==o.email)return 'account mismatch';
 const inv=await stripe(env,'invoices/'+sub.latest_invoice);
 const charge=inv.charge&&await stripe(env,'charges/'+inv.charge);
 if(!grant(sub,inv,charge,now))return 'invoice ineligible';
 const pin=await env.DB.prepare('UPDATE staging_owner SET sub=? WHERE id=1 AND (sub IS NULL OR sub=?)').bind(sub.id,sub.id).run();
 if(!pin.meta.changes)return 'pin mismatch';
 await saveGrant(env,sub,o.customer,now);
 return 'verified';
}
export default {
 async scheduled(event,env){
  if(env.MODE!=='test')return;
  const now=Math.floor(Date.now()/1000);
  const o=await env.DB.prepare('SELECT * FROM staging_owner WHERE id=1').first();
  await reconcileLab(env,now);
  await syncLab(env,now);
  if(!o)return;
  let status;
  try{status=await sync(env,now,o)}catch(e){status=e.reason||e.message.slice(0,60)}
  await env.DB.prepare('UPDATE staging_owner SET status=?,updated=? WHERE id=1').bind(status,now).run();
  if(env.ECWID_TOKEN){
   if(!(await env.DB.prepare("SELECT name FROM staging_checks WHERE name='orders' AND checked>?").bind(now-600).first()))await audit(env,o,now);
   await settleOrders(env,now,o.customer);
  }
 },
 async fetch(req,env,ctx){
  if(new URL(req.url).pathname.startsWith('/lab-watch/'))return watch(req,env);
  if(new URL(req.url).pathname==='/jotform-test')return testRequest(req,env);
  if(new URL(req.url).pathname==='/open-lab')return booking(req,env);
  if(env.MODE!=='test')return new Response(null,{status:403});
  if(new URL(req.url).pathname.startsWith('/discount/')){
   if(!env.DISCOUNT_PATH||env.DISCOUNT_PATH.length<32||req.method!=='POST'||new URL(req.url).pathname!=='/discount/'+env.DISCOUNT_PATH)return new Response(null,{status:404});
   const body=await req.json(),now=Math.floor(Date.now()/1000);
   const owner=await env.DB.prepare('SELECT * FROM staging_owner WHERE id=1').first();
   if(owner?.status==='verified'&&owner.customer===body.cart?.customerId&&owner.until_ts>now&&owner.updated>=now-1200)
    return Response.json({discounts:await quote(body,env,now)});
   return Response.json({discounts:[]});
  }
  return worker.fetch(req,env,ctx);
 }
};