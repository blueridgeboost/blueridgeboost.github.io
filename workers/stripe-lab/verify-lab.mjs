import {plans,grant,stripe,ecwid,priceFor,saveGrant} from './index.mjs';
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
export async function verifyPaid(env,sub,now,expected){
 check(sub.livemode===(env.MODE==='live')&&sub.status==='active'&&sub.metadata?.program==='brb-lab-v1'&&Object.hasOwn(plans,sub.metadata.plan),'inactive');
 const key=sub.metadata.plan;
 check(sub.items?.data?.[0]?.price?.id===priceFor(env,key)&&!!priceFor(env,key)&&!sub.items.has_more,'price');
 if(expected)check(sub.id===expected.subscription&&sub.latest_invoice===expected.invoice&&key===expected.plan,'renewed');
 const inv=await stripe(env,'invoices/'+sub.latest_invoice);
 const charge=inv?.charge&&await stripe(env,'charges/'+inv.charge);
 check(grant(sub,inv,charge,now)===sub.latest_invoice&&inv.id&&charge&&inv.livemode===sub.livemode&&charge.livemode===sub.livemode,'payment');
 const customer=await stripe(env,'customers/'+sub.customer);
 const email=customer.email?.trim().toLowerCase();
 check(customer.id===sub.customer&&email&&(!expected||expected.email===email),'email');
 const result=await ecwid(env,'?useExactEmailMatch=true&email='+encodeURIComponent(email));
 const id=result.items?.[0]?.id;
 check(result.total===1&&Number.isSafeInteger(id)&&id>0&&result.items[0].email?.trim().toLowerCase()===email,'household');
 check(!expected||id===expected.customer,'changed household');
 await saveGrant(env,sub,id,now);
 return id;
}
// Sandbox discovery only. No billing changes, class settlement or write calls to Ecwid.
export async function syncLab(env,now){
 if(env.MODE!=='test'||env.AUTO_LAB!=='yes')return;
 let verified=0,failed=0,cursor='';
 try{
  do{
   const page=await stripe(env,'subscriptions?status=active&limit=100'+(cursor?'&starting_after='+encodeURIComponent(cursor):''));
   for(const sub of page.data){
    if(sub.metadata?.program!=='brb-lab-v1')continue;
    try{await verifyPaid(env,sub,now);verified++}
    catch(e){failed++;console.warn('Lab verification',e.reason||(['price','payment','email','household','inactive'].includes(e.message)?e.message:'review'))}
   }
   cursor=page.has_more?page.data.at(-1)?.id:'';
   if(page.has_more&&!cursor)throw Error('pagination');
  }while(cursor);
 }catch{failed++}
 await env.DB.prepare('INSERT OR REPLACE INTO ol_sync VALUES(1,?,?,?)').bind(now,verified,failed).run();
 await env.DB.prepare('DELETE FROM ol_references WHERE expires<=?').bind(now).run();
}
