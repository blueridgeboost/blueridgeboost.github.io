// Run on the inactive production Worker only, before accepting customers.
import {plans,priceFor,stripe} from './index.mjs';
import {readStore} from './ledger.mjs';
import production from './production.mjs';
export default {
 async fetch(req,env,ctx){
   const now=Date.now();
   if(req.method==='GET'&&new URL(req.url).pathname==='/health'&&now<1797815620303){
    // The one-off check records only status in D1. It returns no diagnostic details publicly.
    const lock=await env.DB.prepare("INSERT INTO release_checks(name,result,checked) VALUES('started','ok',unixepoch()) ON CONFLICT(name) DO UPDATE SET checked=unixepoch() WHERE checked<unixepoch()-120 RETURNING checked").first();
    if(lock)ctx.waitUntil(this.scheduled({scheduledTime:now},env));
   }
   return production.fetch(req,env);
 },
 async scheduled(event,env){
  if(env.MODE!=='live'||env.ENABLE_CHECKOUT!=='no'||env.WRITE_CREDITS!=='no'||env.BOOKING!=='no')return;
  let now=Math.floor(event.scheduledTime/1000);
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS release_checks(name TEXT PRIMARY KEY, result TEXT, checked INTEGER)').run();
  if(await env.DB.prepare("SELECT 1 FROM release_checks WHERE name='complete' AND checked>=?").bind(now-900).first())return;
  const check=async(name,fn)=>{
   let result='failed';
   try{result=(await fn())?'ok':'unavailable'}
   catch(e){result=e.reason||e.message.match(/HTTP [0-9]{3}|mode mismatch|Jotform [0-9]{3}|Ecwid [0-9]{3}/)?.[0]||'failed'}
   await env.DB.prepare('INSERT OR REPLACE INTO release_checks VALUES(?,?,?)').bind(name,result,now).run();
  };
  for(const k of Object.keys(plans))await check('Stripe '+k,async()=>{
   const p=await stripe(env,'prices/'+priceFor(env,k));
   return p.active&&p.livemode&&p.unit_amount===plans[k][1]&&p.currency==='usd'&&p.recurring.interval==='month'&&p.recurring.interval_count===1;
  });
  for(const name of ['customers','subscriptions','charges','invoices','checkout/sessions']){
    await check('Stripe '+name,async()=>Array.isArray((await stripe(env,name+'?limit=1')).data));
  }
  for(const name of ['customers','orders','products']){
   await check('Ecwid '+name,async()=>{const r=await readStore(env,name+'?limit=1&responseFields=total,items(id)');return Number.isInteger(r.total)});
  }
  await check('Jotform',async()=>{
   const r=await fetch('https://api.jotform.com/form/263526615266057',{headers:{APIKEY:env.JOTFORM_API_KEY},redirect:'manual'});
   if(!r.ok)throw Error('Jotform '+r.status);
   return String((await r.json()).content?.id)==='263526615266057';
  });
  await check('Outlook endpoint',async()=>{const u=new URL(env.LAB_MAIL_URL);return u.protocol==='https:'&&/[.](environment[.]api[.]powerplatform[.]com|logic[.]azure[.]com)$/.test(u.hostname)&&!!u.searchParams.get('sig')});
  await check('complete',async()=>true);
 }
};
