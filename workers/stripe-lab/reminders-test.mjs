import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {remindVisits} from './reminders.mjs';
const sql=new DatabaseSync(':memory:');
for(const f of ['schema','open-lab','jotform-test','reminders','reminders'])
 sql.exec(readFileSync(new URL(f+'.sql',import.meta.url),'utf8'));
const DB={prepare(query){return {bind(...args){
 const st=sql.prepare(query);
 const p=query.includes('?1')?[Object.fromEntries(args.map((x,i)=>['?'+(i+1),x]))]:args;
 return {all:()=>({results:st.all(...p)}),run:()=>({meta:st.run(...p)})};
}}}};
const url='https://example.environment.api.powerplatform.com/remind?sig=fixture';
const env={DB,MODE:'live',JOTFORM_LIVE:'yes',BOOKING:'yes',AUTO_LAB:'yes',LAB_REMINDER_URL:url,ECWID_TOKEN:'fixture',ECWID_STORE_ID:'106136041',JOTFORM_API_KEY:'fixture'};
const start=Date.parse('2027-01-05T13:00:00Z')/1000,now=start-48*3600;
const sent=[];
let code=202,cancelJF=false,failRead=false,mismatch=false,cancelRace=false;
function setup(i,{minutes=90,created=now-1800,checked=now,staffed=1,activity='basic'}={}){
 const id=String(i);
 sql.prepare('INSERT INTO credits VALUES(?,?,?,?,?,?,?)').run('sub'+id,id,i,created-86400,start+86400,240,checked);
 sql.prepare('INSERT INTO ol_plans VALUES(?,?,?)').run(id,staffed?'core_robotics':'open_workshop',480);
 for(let t=start;t<start+7200;t+=1800)sql.prepare('INSERT OR IGNORE INTO ol_slots VALUES(?,20,44,20,16,12,4,40,-1,20,45)').run(t);
 sql.prepare("INSERT INTO ol_bookings VALUES(?,?,?,?,?,?,?,?,?,?,?,'booked',?,?,?,?)").run(id,id,i,'Private name',10,activity,'middle',1-staffed,staffed,start,minutes,created,created,i,'Private notes');
 sql.prepare('INSERT INTO ol_jf_watch(booking,submission,handle) VALUES(?,?,?)').run(id,id,id);
}
const cancel=id=>sql.prepare("UPDATE ol_bookings SET state='staff_cancel' WHERE id=?").run(String(id));
global.fetch=async(src,options)=>{
 const uri=new URL(src);
 if(uri.hostname==='api.jotform.com'){
  if(failRead)return new Response(null,{status:503});
  const id=uri.pathname.split('/').at(-1);
  const {minutes}=sql.prepare('SELECT minutes FROM ol_bookings WHERE id=?').get(id);
  return Response.json({content:{status:'ACTIVE',id,form_id:'263526615266057',answers:{
   3:{answer:'owner'+id+'@example.org'},2:{type:'control_appointment',answer:{date:'2027-01-05 08:00',duration:minutes,status:cancelJF?'CANCELED':'ACTIVE',timezone:'America/New_York'}}
  }}});
 }
 if(uri.hostname==='app.ecwid.com'){
  const email=uri.searchParams.get('email'),id=Number(email.match(/\d+/)[0]);
  if(cancelRace)cancel(id);
  return Response.json({total:1,items:[{id:mismatch?999:id,email}]});
 }
 assert.equal(src,url);
 sent.push(JSON.parse(options.body));
 return new Response(null,{status:code});
};
setup(1);setup(2,{created:now+1});setup(3,{checked:now-2000});setup(4);cancel(4);
await remindVisits({...env,MODE:'test'},now);
await remindVisits(env,now-1);
assert.equal(sent.length,0);
await Promise.all([remindVisits(env,now),remindVisits(env,now)]);
await remindVisits(env,now+300);
assert.deepEqual(sent,[{email:'owner1@example.org',start:'2027-01-05T13:00:00.000Z',minutes:90,staffed:true,adult:false,computer:true}]);
setup(5,{staffed:0,minutes:120,activity:'printer'});
cancelJF=true;await remindVisits(env,now);cancelJF=false;
failRead=true;await remindVisits(env,now);failRead=false;
mismatch=true;await remindVisits(env,now);mismatch=false;
assert.equal(sent.length,1);
await remindVisits(env,now+300);
assert.deepEqual(sent.at(-1),{email:'owner5@example.org',start:'2027-01-05T13:00:00.000Z',minutes:120,staffed:false,adult:true,computer:false});
setup(6);cancelRace=true;await remindVisits(env,now);cancelRace=false;
assert.equal(sent.length,2);
setup(7,{minutes:60});code=503;
await remindVisits(env,now);await remindVisits(env,now+300);
assert.equal(sent.length,3);
assert.equal(sql.prepare("SELECT status FROM ol_visit_reminders WHERE booking='7'").get().status,'review');
setup(8);await remindVisits(env,now+3600);assert.equal(sent.length,3);
console.log('PASS 48-hour boundary, 60/90/120, overlap, staff and Jotform cancellations, last-minute booking, stale credit, identity, data minimization, retries and uncertain delivery.');
