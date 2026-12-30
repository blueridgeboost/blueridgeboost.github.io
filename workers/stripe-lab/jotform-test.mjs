import {verifyPaid} from './verify-lab.mjs';
import {stripe,plans} from './index.mjs';
import {manage,digest} from './open-lab.mjs';
const form='263526615266057';
const local=t=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t*1000)).replace(' ','T')+':00';
const fail=status=>new Response('Reservation unavailable',{status});
const connected=env=>env.MODE==='test'||(env.MODE==='live'&&env.JOTFORM_LIVE==='yes');
const nowSec=()=>Math.floor(Date.now()/1000);
export async function read(env,id){
 const response=await fetch('https://api.jotform.com/submission/'+id,{headers:{APIKEY:env.JOTFORM_API_KEY},redirect:'manual',signal:AbortSignal.timeout(8000)});
 if(response.status>=300&&response.status<400){const host=new URL(response.headers.get('location'),response.url).hostname;throw Error(host.endsWith('.jotform.com')?'redirect '+host:'other redirect')}
 if(!response.ok)throw Error('Jotform '+response.status);
 if(!response.headers.get('content-type')?.includes('json'))throw Error('Non-JSON');const s=(await response.json()).content;
 if(String(s?.form_id)!==form||String(s?.id)!==id||s.status!=='ACTIVE')throw Error('Unexpected submission');
 const list=Object.values(s.answers).filter(x=>x.type==='control_appointment'&&x.answer?.date);
 if(list.length!==1)throw Error('Appointment missing');
 return {a:{...list[0].answer,appointmentLabel:list[0].text},q:s.answers};
}
export function matches(a,r){
 // The picker can describe a 30-minute start increment. The verified reference,
 // dedicated appointment question and session-length answer determine the visit.
 const label={60:'60-minute appointment',90:'90-minute appointment',120:'2-hour appointment'}[r.minutes];
 const duration=Number(a.duration);
 const step=duration===30&&label&&a.appointmentLabel===label;
 return (duration===r.minutes||step)&&(!a.appointmentLabel||a.appointmentLabel===label)&&
  a.date.slice(0,16).replace(' ','T')===local(r.start).slice(0,16)&&a.timezone?.startsWith('America/New_York');
}
const joins='SELECT w.*,b.customer,b.state,b.start,b.minutes FROM ol_jf_watch w JOIN ol_bookings b ON b.id=w.booking ';
const canceled=r=>['cancelled','late_cancel','staff_cancel'].includes(r.state);
async function refresh(env,r,now){
 if(canceled(r)||r.state!=='booked'||now>=r.start||now-r.last_check<20)return;
 let result='waiting';
 try{
  const {a}=await read(env,r.submission);
  if(!matches(a,r))result='mismatch';
  else if(['CANCELED','CANCELLED'].includes(a.status)){
   await manage(env,{customer:r.customer,role:'member'},{action:'cancel',id:r.booking,forfeit:true},now);
   result='cancelled';
  }
 }catch(e){result=/^Jotform [0-9]+$/.test(e.message)?e.message:'verification failed'}
 await env.DB.prepare('UPDATE ol_jf_watch SET last_check=?,result=? WHERE booking=?').bind(now,result,r.booking).run();
}
export async function reconcileLab(env,now){
 if(!connected(env)||!env.JOTFORM_API_KEY)return;
 const rows=await env.DB.prepare(joins+"WHERE b.state='booked' AND b.start>? ORDER BY w.last_check LIMIT 10").bind(now).all();
 for(const row of rows.results)await refresh(env,row,now);
}
export async function watch(req,env){
 if(!connected(env)||!['POST','GET'].includes(req.method))return fail(403);
 const url=new URL(req.url),handle=url.pathname.split('/').pop();
 if(!/^[a-f0-9-]{36}$/.test(handle))return fail(404);
 const lookup=()=>env.DB.prepare(joins+'WHERE w.handle=?').bind(handle).first();
 let r=await lookup();
 if(!r)return fail(404);
 const now=nowSec();
 await refresh(env,r,now);
 r=await lookup();
 if(canceled(r))return Response.json({cancelled:true});
 if(r.state!=='booked'||r.start<=now)return fail(410);
 return new Response(null,{status:202,headers:{Location:url.href,'Retry-After':'30','Cache-Control':'no-store'}});
}
export async function testRequest(req,env){
 if(!connected(env)||env.AUTO_LAB!=='yes'||env.BOOKING!=='yes'||req.method!=='POST'||!env.JOTFORM_API_KEY)return fail(403);
 if(Number(req.headers.get('Content-Length'))>64)return fail(400);
 const id=(await req.text()).trim();
 if(!/^\d{15,30}$/.test(id))return fail(400);
 const now=nowSec(),db=env.DB;
 let entry;
 try{entry=await read(env,id)}catch{return fail(502)}
 const {a,q}=entry;
 const val=n=>q[n]?.answer;
 const ref=Object.values(q).find(x=>x.text==='Reservation reference')?.answer?.trim();
 if(!/^[0-9a-f]{32}$/.test(ref||''))return fail(403);
 const hash=await digest(ref);
 const row=await db.prepare(`SELECT r.*,c.subscription,p.plan FROM ol_references r
 JOIN credits c ON c.customer=r.customer AND c.invoice=r.invoice
 JOIN ol_plans p ON p.invoice=c.invoice
 WHERE r.digest=? AND r.expires>? AND c.start<=? AND c.expiry>=r.start+r.minutes*60`).bind(hash,now,now).first();
 if(!row)return fail(403);
 const {customer,invoice,start,minutes,activity,age,adult}=row;
 const name=String(val(4)?.first||'').trim().replace(/\s+/g,' ');
 const resources={"math":"Math materials","robotics":"Robotics kit (ages 6-12)","teen_robotics":"Robotics kit (ages 13+)","basic":"Basic computer (Minecraft Education or coding)","gpu":"GPU computer","printer":"3D printer","teen_gpu":"GPU computer"};
 const label=plans[row.plan]?.[0];
 if(!label||!matches(a,row)||/cancel/i.test(a.status)||typeof val(3)!=='string'||await digest(ref+':'+name.toLowerCase())!==row.student_hash||
 Number(val(5))!==age||String(val(6)).split(' \u2014 ')[0]!==label||(Object.values(q).find(x=>x.text==='What materials or equipment will the student need?')?.answer??val(7))!==resources[activity]||
 val(11)!==(minutes===120?'2 hours':minutes+' minutes'))return fail(422);
 try{
  const sub=await stripe(env,'subscriptions/'+row.subscription);
  await verifyPaid(env,sub,now,{...row,email:val(3).trim().toLowerCase()});
 }catch(e){return fail(e.reason?503:403)}
 const booking=hash.slice(0,36),handle=crypto.randomUUID();
 try{
  await manage(env,{customer,role:'member'},{action:'book',id:booking,invoice,start,minutes,age,student:name,activity,adult:!!adult},now,{id,handle,hash,materials:row.materials});
 }catch{return fail(409)}
 return Response.json({start:local(start),end:local(start+minutes*60),watch:handle},{headers:{'Cache-Control':'no-store'}});
}
