import {ecwid} from './index.mjs';
export async function verifyLogin(env,b,now,digest,reply){
 const db=env.DB;
 const query=(q,...args)=>db.prepare(q).bind(...args);
 const reject=()=>reply({error:'Check your code or request a new one.'},400);
 if(!['live','test'].includes(env.MODE)||env.AUTO_LAB!=='yes'||!env.LAB_MAIL_URL)
  return reply({error:'Email verification is currently unavailable.'},503);
 const live=env.MODE==='live';
 const active="EXISTS(SELECT 1 FROM ol_balance WHERE customer=? AND checked>=? AND start<=? AND expiry>?)"+
  (live?'':" AND EXISTS(SELECT 1 FROM staging_owner WHERE id=1 AND customer=? AND status='verified' AND updated>=?)");
 let customer=276170644;
 let staff=false;
 const eligibility=()=>staff?[]:live?[customer,now-1200,now,now]:[customer,now-1200,now,now,customer,now-1200];
 const challenge=crypto.randomUUID();
 const accepted=()=>reply({challenge});
 if(b.action==='ecwid-start'){
  const email=typeof b.email==='string'?b.email.trim().toLowerCase():'';
  if(String(env.ECWID_STORE_ID)!=='106136041'||(b.store!=null&&String(b.store)!==String(env.ECWID_STORE_ID))||
    email.length>254||!/^[-a-z0-9._+]+@[a-z0-9.-]+[.][a-z]{2,}$/.test(email))return accepted();
  if(live){
   if(b.staff===true){
    if(!env.STAFF_EMAIL||email!==env.STAFF_EMAIL)return accepted();
    staff=true;customer=-1;
   }else{
    // Only send codes to a unique store account with a current paid grant.
    const result=await ecwid(env,'?useExactEmailMatch=true&email='+encodeURIComponent(email));
    customer=result.items?.[0]?.id;
    if(result.total!==1||!Number.isSafeInteger(customer)||customer<1||result.items[0].email?.trim().toLowerCase()!==email)return accepted();
   }
  }else if(email!=='nora@blueridgeboost.com')return accepted();
  if(b.customer!=null&&Number(b.customer)!==customer)return accepted();
  await query('DELETE FROM ol_login WHERE created<=?',now-3600).run();
  const code=String(crypto.getRandomValues(new Uint32Array(1))[0]%100000000).padStart(8,'0');
  const proof=await digest(challenge+':'+code);
  const row=await query('INSERT INTO ol_login(challenge,customer,proof,created) SELECT ?,?,?,? WHERE '+(staff?'1':active)+
   ' AND (SELECT count(*) FROM ol_login WHERE customer=?)<5 AND NOT EXISTS(SELECT 1 FROM ol_login WHERE customer=? AND created>?) RETURNING customer',
   challenge,customer,proof,now,...eligibility(),customer,customer,now-60).first();
  if(!row)return accepted();
  if(!live){
   const result=await ecwid(env,'?useExactEmailMatch=true&email='+encodeURIComponent(email));
   if(result.total!==1||Number(result.items[0].id)!==customer||result.items[0].email.toLowerCase()!==email)return accepted();
  }
  const url=new URL(env.LAB_MAIL_URL);
  if(url.protocol!=='https:'||!/[.](environment[.]api[.]powerplatform[.]com|logic[.]azure[.]com)$/.test(url.hostname)||!url.searchParams.get('sig'))throw Error('mail configuration');
  const res=await fetch(url,{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json'},body:JSON.stringify(live?{email,code}:{code})});
  if(!res.ok)return reply({error:'Email delivery unavailable. Please try again later.'},503);
  return accepted();
 }
 if((b.customer!=null&&Number(b.customer)!==customer)||typeof b.code!=='string'||typeof b.challenge!=='string'||b.challenge.length!==36||!/^\d{8}$/.test(b.code))return reject();
 if(live){
  const issued=await query('SELECT customer FROM ol_login WHERE challenge=? AND created>? AND attempts<5',b.challenge,now-600).first();
  if(!issued)return reject();
  customer=issued.customer;
  staff=customer===-1;
 }
 const proof=await digest(b.challenge+':'+b.code);
 const ok=await query("UPDATE ol_login SET attempts=CASE WHEN proof=? THEN 6 ELSE attempts+1 END WHERE challenge=? AND customer=? AND attempts<5 AND created>? AND "+(staff?"1":active)+" RETURNING attempts",
  proof,b.challenge,customer,now-600,...eligibility()).first();
 if(ok?.attempts!==6)return reject();
 const token=crypto.randomUUID()+crypto.randomUUID();
 await query("INSERT INTO ol_access VALUES(?,?,?,?,'session')",await digest(token),customer,staff?'staff':'member',now+(staff?3600:28800)).run();
 return reply({token});
}
