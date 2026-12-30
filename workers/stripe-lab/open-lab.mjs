import {verifyLogin} from './lab-login.mjs';
const zone='America/New_York';
const parts=new Intl.DateTimeFormat('en-US',{timeZone:zone,weekday:'short',hour:'numeric',hourCycle:'h23',month:'numeric'});
export function open(t){
 if(!Number.isSafeInteger(t)||t%1800)return false;
 const p=Object.fromEntries(parts.formatToParts(new Date(t*1000)).map(x=>[x.type,x.value]));
 return !(p.month>=6&&p.month<=8)&&p.weekday!=='Fri'&&p.hour>=(['Sat','Sun'].includes(p.weekday)?10:8)&&p.hour<14;
}
const roomFor={math:'quiet',robotics:'middle',teen_robotics:'teen',printer:'middle',basic:'middle',gpu:'middle',teen_gpu:'teen'};
const capacities=['quiet','middle','teen','basic','gpu','teen_gpu','staffed','teen_robotics','printer'];
const shiftLimits={quiet:20,middle:45,teen:20,basic:16,gpu:12,teen_gpu:4,staffed:85,teen_robotics:20,printer:45,robotics:45,math:20};
const check=(ok,msg='Please check your selection.')=>{if(!ok)throw new Error(msg)};
// Use the selected equipment category, independent of the student's age field.
const sharedKits=['micro:bit','LEGO Education SPIKE Prime','VEX IQ','Arduino Uno'];
const kitsByActivity={
 robotics:['VEX 123','Sphero','LEGO Education SPIKE Essential','LEGO WeDo','VEX GO',...sharedKits],
 teen_robotics:[...sharedKits,'Shield Bot','Jetson Bot','Jetson Orin Nano']
};
const kits=[...new Set(Object.values(kitsByActivity).flat())];
function checkKit(activity,kit){
 check(kitsByActivity[activity].includes(kit),'Select a robotics kit from this equipment list or choose Other.');
}
function materialRequest({activity,kit,details=''}){
 if(activity==='math')return '';
 check(typeof details==='string'&&details.length<=160,'Please keep material details to 160 characters or fewer.');
 const note=details.replace(/\s+/g,' ').trim();
 if(activity==='robotics'||activity==='teen_robotics'){
  if(kit==='other'){
   check(note,'Please describe the kit or project so we can choose equipment.');
   return 'Kit to confirm - '+note;
  }
  checkKit(activity,kit);
  return note?kit+' - '+note:kit;
 }
 check(note,activity==='printer'?'Please describe the print and its approximate size.':'Enter the software or game you need.');
 return note;
}
const all=async(db,q,...v)=>(await db.prepare(q).bind(...v).all()).results;
const run=(db,q,...v)=>db.prepare(q).bind(...v).run();
const random=()=>crypto.randomUUID()+crypto.randomUUID();
export async function digest(s){
 return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),b=>b.toString(16).padStart(2,'0')).join('');
}
// Number of additional identical reservations that fit the full interval.
// These are alternatives sharing the same room and staffing pools.
export function capacityAt(slots,start,minutes,activity,mode){
 if(!Object.hasOwn(roomFor,activity)||![60,90,120].includes(minutes)||!['staffed','adult','solo'].includes(mode))return 0;
 let count=Infinity;
 for(let time=start;time<start+minutes*60;time+=1800){
  const s=slots.get(time);
  if(!s)return 0;
  const seats=Math.floor(s[roomFor[activity]]/(mode==='adult'?2:1));
  const equipment=s[activity]??Infinity;
  count=Math.min(count,seats,equipment,mode==='staffed'?s.staffed:Infinity);
 }
 return Number.isFinite(count)?Math.max(0,count):0;
}
export async function manage(env,user,b,now,linked=null){
 const db=env.DB,staff=user.role==='staff',customer=user.customer;
 const id=b.id;
 const managed=env.LAUNCH_CAPS==='yes';
 const inventory=managed?'ol_launch_free':'ol_free';
 const balances=async()=>all(db,`SELECT * FROM ol_balance WHERE (customer=? OR ?=1) AND start<=? AND expiry>? ORDER BY customer,expiry`,customer,+staff,now,now);
 if(b.action==='list'){
  const from=now-86400*2,to=now+31*86400;
  const plans=await balances();
  const bookings=await all(db,`SELECT * FROM ol_bookings WHERE (customer=? OR ?=1) AND start BETWEEN ? AND ? ORDER BY start,student`,customer,+staff,now-31*86400,to);
  const free=await all(db,'SELECT * FROM '+inventory+' WHERE time BETWEEN ? AND ? ORDER BY time',from,to);
  const slots=staff?await all(db,'SELECT * FROM ol_slots WHERE time BETWEEN ? AND ? ORDER BY time',from,to):[];
  const sets=managed?Object.fromEntries((await all(db,'SELECT * FROM ol_sets')).map(s=>[s.model,s.quantity])):null;
  const used=managed?await all(db,'SELECT * FROM ol_set_usage WHERE time BETWEEN ? AND ?',from,to):[];
  const byTime=new Map(free.filter(v=>open(v.time)).map(v=>[v.time,v]));
  if(managed){
   for(const s of free)s.sets={...sets};
   for(const row of used){const s=byTime.get(row.time);if(s)s.sets[row.model]-=row.used}
  }
  for(const s of free){
   s.spots={};
   for(const mode of ['staffed','adult','solo'])for(const m of [60,90,120])for(const a of Object.keys(roomFor)){
    const count=capacityAt(byTime,s.time,m,a,mode);
    if(count)s.spots[mode+m+a]=count;
   }
   // Older students may use either GPU pool, but share the same coaching limit.
   for(const m of [60,90,120]){
    const total=(s.spots['solo'+m+'gpu']||0)+(s.spots['solo'+m+'teen_gpu']||0);
    if(!total)continue;
    s.spots['solo'+m+'gpu_any']=total;
    let staffed=total;
    for(let t=s.time;t<s.time+m*60;t+=1800)staffed=Math.min(staffed,byTime.get(t).staffed);
    if(staffed)s.spots['staffed'+m+'gpu_any']=staffed;
   }
  }
  return {plans,bookings,free,slots,customer,staff,now,roomFor,kits,kitsByActivity,sets:staff?sets:undefined};
 }
 if(b.action==='book'||b.action==='reference'){
  const p=(await balances()).find(p=>p.invoice===b.invoice&&p.customer===customer);
  check(p,'Select an active membership.');
  const {start,minutes,age}=b;
  let activity=b.activity;
  const name=String(b.student??'').trim().replace(/\s+/g,' ');
  check(/^[\p{L} .'-]{1,32}$/u.test(name)&&Number.isInteger(age)&&age>=6&&age<=18,'Enter a first name and age from 6 to 18.');
  check(Object.hasOwn(roomFor,activity)&&[60,90,120].includes(minutes)&&open(start)&&open(start+minutes*60-1800));
  check(activity!=='robotics'||age<=12,'This robotics kit is for ages 6-12.');
  check(activity!=='teen_robotics'||age>=13,'This robotics kit is for ages 13 and older.');
  check(activity!=='teen_gpu'||age>=13,'This computer is for ages 13 and older.');
  const staffed=+(p.plan!=='open_workshop'),adult=+(!staffed&&age<13);
  check(!adult||b.adult===true,'An adult must stay for this session.');
  if(b.action==='reference'){
   check(env.AUTO_LAB==='yes'&&p.checked>=now-1200&&p.expiry>=start+minutes*60&&start>now&&start<=now+2592000,'Check your membership period.');
   check(p.allowance+p.adjustments-p.used>=minutes,'Check your remaining Open Lab time.');
   const rows=await all(db,'SELECT * FROM '+inventory+' WHERE time>=? AND time<?',start,start+minutes*60);
   const slots=new Map(rows.map(v=>[v.time,v]));
   const available=a=>capacityAt(slots,start,minutes,a,staffed?'staffed':adult?'adult':'solo');
   if(activity==='gpu'&&age>=13&&available('teen_gpu'))activity='teen_gpu';
   check(available(activity)>0,'Session full or closed');
   const materials=materialRequest(b);
   if(managed&&Object.hasOwn(kitsByActivity,activity)){
    const availableSet=await db.prepare('SELECT 1 AS ok FROM ol_sets WHERE model=? AND quantity>COALESCE((SELECT MAX(used) FROM ol_set_usage WHERE model=? AND time>=? AND time<?),0)').bind(b.kit,b.kit,start,start+minutes*60).first();
    check(availableSet,'Session full or closed');
   }
   const reference=crypto.randomUUID().replaceAll('-','');
   const expires=Math.min(now+1200,start);
   await run(db,'INSERT INTO ol_references(digest,invoice,customer,start,minutes,activity,student_hash,age,adult,expires,materials) VALUES(?,?,?,?,?,?,?,?,?,?,?)',await digest(reference),p.invoice,customer,start,minutes,activity,await digest(reference+':'+name.toLowerCase()),age,adult,expires,materials);
   return {reference,expires,materials};
  }
  if(activity==='robotics'||activity==='teen_robotics'){
   // The linked request was validated when its single-use reference was issued.
   if(!linked&&b.kit!==undefined&&b.kit!=='other')checkKit(activity,b.kit);
  }
  check(typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id));
  const materials=linked?.materials??'';
  const model=Object.hasOwn(kitsByActivity,activity)?(linked
   ?kitsByActivity[activity].find(k=>materials===k||materials.startsWith(k+' - '))??'other'
   :b.kit??'other'):null;
  const insert=db.prepare(`INSERT INTO ol_bookings(id,invoice,customer,student,age,activity,room,adult,staffed,start,minutes,created,changed,actor,materials${managed?',model':''})
  VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?${managed?',?':''})`).bind(id,p.invoice,customer,name,age,activity,roomFor[activity],adult,staffed,start,minutes,now,now,customer,materials,...(managed?[model]:[]));
  if(linked){
   // One transaction: claim the scoped reference, debit once and register cancellation tracking.
   await db.batch([insert,db.prepare('INSERT INTO ol_jf_watch(booking,submission,handle) VALUES(?,?,?)').bind(id,linked.id,linked.handle),
    db.prepare('DELETE FROM ol_references WHERE digest=?').bind(linked.hash)]);
  }else await insert.run();
  return {id};
 }
 if(b.action==='cancel'){
  const result=await run(db,`UPDATE ol_bookings SET state=CASE WHEN start-?>=43200 THEN 'cancelled' ELSE 'late_cancel' END,changed=?,actor=?
   WHERE id=? AND customer=? AND state='booked' AND start>? AND (start-?>=43200 OR ?=1)`,now,now,customer,id,customer,now,now,+(b.forfeit===true));
  check(result.meta.changes>0,'Refresh the reservation and confirm the cancellation terms.');
  return {ok:true};
 }
 check(staff,'Staff access required.');
 if(managed&&b.action==='sets'){
  const changes=Object.entries(b.changes||{});
  check(changes.length>0&&changes.every(([model,n])=>
   (kits.includes(model)||model==='other')&&Number.isInteger(n)&&n>=0&&n<=65),'Please check the number of sets.');
  await db.batch(changes.map(([model,n])=>db.prepare('UPDATE ol_sets SET quantity=? WHERE model=?').bind(n,model)));
  return {ok:true};
 }
 if(managed&&b.action==='capacity'){
  const {resource,quantity}=b;
  check(typeof resource==='string'&&Object.hasOwn(shiftLimits,resource)&&Number.isInteger(quantity)&&quantity>=0&&quantity<=shiftLimits[resource],'Please check the number of places.');
  // Only touch published, open shifts. Do not re-open closed dates or overwrite other equipment.
  const result=await run(db,'UPDATE ol_slots SET '+resource+'=?,admin=? WHERE time>? AND quiet+middle+teen>0 AND '+resource+'<>?',quantity,customer,now,quantity);
  return {updated:result.meta.changes};
 }
 if(b.action==='shift'){
  const {start,end}=b;
  check(open(start)&&open(end-1800)&&end>start&&end-start<=21600&&start>now&&end<=now+31*86400);
  const keys=managed?Object.keys(shiftLimits):capacities;
  const seats=keys.map(k=>b[k]??(['teen_robotics','printer'].includes(k)?0:undefined));
  check(seats.every((x,i)=>Number.isInteger(x)&&x>=0&&x<=shiftLimits[keys[i]]),'Check room, equipment and coaching limits.');
  const ops=[];
  for(let t=start;t<end;t+=1800){
   check(open(t));
   ops.push(db.prepare('INSERT INTO ol_slots(time,'+keys.join(',')+',admin) VALUES(?,'+keys.map(()=>'?').join(',')+',?) ON CONFLICT(time) DO UPDATE SET '+
    keys.map(k=>k+'=excluded.'+k).join(',')+',admin=excluded.admin').bind(t,...seats,customer));
  }
  await db.batch(ops);return {ok:true};
 }
 if(b.action==='attendance'){
  check(['staff_cancel','checked_in','no_show'].includes(b.state));
  const r=await run(db,`UPDATE ol_bookings SET state=?,actor=?,changed=? WHERE id=?
   AND (state='booked' OR (?='staff_cancel' AND state IN ('late_cancel','no_show','checked_in')))
   AND (?='staff_cancel' OR (?='checked_in' AND ? BETWEEN start-1800 AND start+minutes*60)
        OR (?='no_show' AND ?>=start+minutes*60))`,b.state,customer,now,id,b.state,b.state,b.state,now,b.state,now);
  check(r.meta.changes>0,'This attendance change is unavailable. Refresh the roster.');
  return {ok:true};
 }
 if(b.action==='adjust'){
  check(Number.isInteger(b.minutes)&&b.minutes!==0&&b.minutes%30===0&&Math.abs(b.minutes)<=960&&typeof b.reason==='string'&&b.reason.trim().length>=3&&b.reason.length<=100);
  check((await balances()).some(p=>p.invoice===b.invoice)&&typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id));
  await run(db,'INSERT INTO ol_adjustments VALUES(?,?,?,?,?,?)',id,b.invoice,b.minutes,b.reason.trim(),customer,now);
  return {ok:true};
 }
 if(b.action==='invite'){
  check((await balances()).some(p=>p.customer===b.customer));
  const code=random();
  await run(db,"INSERT INTO ol_access VALUES(?,?, 'member',?,'code')",await digest(code),b.customer,now+900);
  return {code};
 }
 throw Error('Unknown action');
}
export async function booking(req,env){
 const headers={'Cache-Control':'no-store','Access-Control-Allow-Origin':env.SITE,'Vary':'Origin',
 'Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'POST, OPTIONS'};
 const reply=(body,status=200)=>Response.json(body,{headers,status});
 if(env.BOOKING!=='yes'||req.headers.get('Origin')!==env.SITE)return reply({error:'Booking is closed.'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 if(req.method!=='POST'||!req.headers.get('Content-Type')?.startsWith('application/json'))return reply({},405);
 const now=Math.floor(Date.now()/1000),db=env.DB;
 try{
  const b=await req.json();
  if(['ecwid-start','ecwid-finish'].includes(b.action))return await verifyLogin(env,b,now,digest,reply);
  const login=b.action==='login';
  const key=login?b.code:req.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  if(!key||typeof key!=='string'||key.length>160)return reply({error:'Sign in with a booking code.'},401);
  const hash=await digest(key);
  const user=await db.prepare((login?'DELETE FROM ol_access':'SELECT customer,role FROM ol_access')+
   ' WHERE digest=? AND expires>? AND kind=?'+(login?' RETURNING customer,role':'')).bind(hash,now,login?'code':'session').first();
  if(!user)return reply({error:'Your code or session expired. Please sign in again.'},401);
  if(env.MODE==='test'&&(env.AUTO_LAB!=='yes'||user.role==='staff')){
   const owner=await db.prepare("SELECT customer,status,updated FROM staging_owner WHERE id=1").first();
   if(owner?.customer!==user.customer||owner.status!=='verified'||owner.updated<now-1200)return reply({error:'Staging membership verification unavailable.'},403);
  }
  if(env.AUTO_LAB==='yes'&&b.action==='book')return reply({error:'Complete the reservation through Jotform.'},403);
  if(env.AUTO_LAB==='yes'&&user.role==='member'&&login){
   const eligible=await db.prepare('SELECT 1 FROM ol_balance WHERE customer=? AND checked>=? AND start<=? AND expiry>?').bind(user.customer,now-1200,now,now).first();
   if(!eligible)return reply({error:'No verified membership.'},403);
  }
  if(login){
   const token=random();
   await run(db,"INSERT INTO ol_access VALUES(?,?,?,?,'session')",await digest(token),user.customer,user.role,now+28800);
   return reply({token});
  }
  if(b.action==='logout'){await run(db,'DELETE FROM ol_access WHERE digest=?',hash);return reply({ok:true})}
  return reply(await manage(env,user,b,now));
 }catch(e){
  const msg=e.message.match(/Membership or hours unavailable|Overlapping reservation|Session full or closed|Capacity below current bookings|Adjustment exceeds balance/)?.[0];
  const clean=/^(Please |Enter |Select |This |An adult |Staff access |Refresh |Check room)/.test(e.message);
  return reply({error:msg|| (clean?e.message:'Unable to save. Refresh and try again.')},409);
 }
}
