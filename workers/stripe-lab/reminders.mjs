import {ecwid} from './index.mjs';
import {read as readSubmission, matches} from './jotform-test.mjs';

const lead=48*3600;
const retriesFor=3600;
const due=` FROM ol_bookings b
 JOIN ol_jf_watch w ON w.booking=b.id
 JOIN credits c ON c.invoice=b.invoice AND c.customer=b.customer
 WHERE b.state='booked' AND b.start>?1 AND b.start<=?2 AND b.created<=b.start-172800
 AND c.start<=?3 AND c.expiry>=b.start+b.minutes*60 AND c.checked>=?3-1200
 AND NOT EXISTS (SELECT 1 FROM ol_visit_reminders m WHERE m.booking=b.id)`;

// Power Automate sends fixed copy. Never pass free text, names, or credentials into the email.
export function reminderData(row,email){
 return {email,start:new Date(row.start*1000).toISOString(),minutes:row.minutes,
  staffed:!!row.staffed,adult:!!row.adult,computer:['basic','gpu','teen_gpu'].includes(row.activity)};
}
async function deliver(env,r,now,url){
 const {q,a}=await readSubmission(env,r.submission);
 if(!matches(a,r)||/cancel|declin|reject|delet|reschedul/i.test(a.status||''))return;
 const email=q[3]?.answer?.trim().toLowerCase();
 if(!email||email.length>254||!/^[-a-z0-9._+]+@[a-z0-9.-]+[.][a-z]{2,}$/.test(email))return;
 const page=await ecwid(env,'?useExactEmailMatch=true&email='+encodeURIComponent(email));
 if(page.total!==1||page.items?.[0]?.id!==r.customer||page.items[0].email?.trim().toLowerCase()!==email)return;

 // Claim once, rechecking the booking and credit after both network calls.
 // If delivery is uncertain, flag it for staff review instead of sending a second copy.
 const claim=await env.DB.prepare(`INSERT OR IGNORE INTO ol_visit_reminders(booking,status,attempted,updated)
 SELECT b.id,'claimed',?3,?3`+due+` AND b.id=?4 AND w.submission=?5 AND b.start=?6 AND b.minutes=?7`)
 .bind(now+lead-retriesFor,now+lead,now,r.booking,r.submission,r.start,r.minutes).run();
 if(claim.meta.changes!==1)return;
 let status='review';
 try{
  const response=await fetch(url,{method:'POST',redirect:'manual',signal:AbortSignal.timeout(9000),
   headers:{'Content-Type':'application/json'},body:JSON.stringify(reminderData(r,email))});
  if(response.ok)status='accepted';
 }catch{/* Ambiguous outcome. Do not resend automatically. */}
 await env.DB.prepare("UPDATE ol_visit_reminders SET status=?,updated=? WHERE booking=? AND status='claimed'").bind(status,now,r.booking).run();
 if(status!=='accepted')console.error('Open Lab reminder needs delivery review');
}

export async function remindVisits(env,now){
 if(env.MODE!=='live'||env.BOOKING!=='yes'||env.JOTFORM_LIVE!=='yes'||env.AUTO_LAB!=='yes'||!env.LAB_REMINDER_URL)return;
 const url=new URL(env.LAB_REMINDER_URL);
 if(url.protocol!=='https:'||!/[.](environment[.]api[.]powerplatform[.]com|logic[.]azure[.]com)$/.test(url.hostname)||
  !url.searchParams.get('sig')||env.LAB_REMINDER_URL===env.LAB_MAIL_URL)throw Error('Check reminder endpoint');
 const {results}=await env.DB.prepare('SELECT b.id AS booking,b.customer,b.start,b.minutes,b.staffed,b.adult,b.activity,w.submission'+due+
  ' ORDER BY b.start,b.id LIMIT 8').bind(now+lead-retriesFor,now+lead,now).all();
 for(const r of results){
  try{await deliver(env,r,now,url.href)}catch{console.warn('Unable to verify an Open Lab reminder')}
 }
}
