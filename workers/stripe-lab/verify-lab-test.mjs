import {runInNewContext} from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {manage,open,digest,booking} from './open-lab.mjs';
// Exercise the rendered options with the same catalog that the Worker sends to members.
function checkKitMenus(list){
 const source=readFileSync(new URL('../../src/assets/js/open-lab.js',import.meta.url),'utf8');
 const elements=new Map();
 const getElementById=id=>{
  if(!elements.has(id))elements.set(id,{dataset:{},innerHTML:''});
  return elements.get(id);
 };
 const context={document:{getElementById,addEventListener(){}},location:{search:''},
  sessionStorage:{getItem(){},removeItem(){}},clearInterval,list};
 const render=runInNewContext(source+'\ndata=list;showMaterialFields',context);
 const menu=getElementById('materialDetails');
 for(const activity of ['robotics','teen_robotics','robotics']){
  for(const age of ['',6,12,13,15,16,18]){
   getElementById('age').value=age;
   render('math');
   assert.equal(menu.innerHTML,'');
   render(activity);
   const options=[...menu.innerHTML.matchAll(/<option value="([^"]*)"/g)].map(match=>match[1]);
   assert.deepEqual(options,['',...list.kitsByActivity[activity],'other']);
   assert.equal((menu.innerHTML.match(/NVIDIA [^<]*16\+/g)||[]).length,activity==='teen_robotics'?2:0);
  }
 }
 render('teen_robotics');
 getElementById('kit').value='Jetson Bot';
 getElementById('age').value=13;
 render('teen_robotics');
 assert.equal(getElementById('kit').value,'Jetson Bot');
 render('robotics');
 assert.doesNotMatch(menu.innerHTML,/Jetson|JetBot|NVIDIA|16\+/);
 console.log('Kit menus follow equipment selection with or without a student age');
}
const integrated=process.argv.includes('--inventory');
const minutes=integrated?Number(process.argv.at(-1)):90;
const db=new DatabaseSync(':memory:');
for(const f of ['schema.sql','open-lab.sql','jotform-test.sql','verify-lab.sql',...(integrated?['january-2027.sql','inventory.sql']:[])])db.exec(readFileSync(new URL(f,import.meta.url),'utf8'));
const env={DB:{prepare(q){return {bind(...a){const s=db.prepare(q);return {all:()=>({results:s.all(...a)}),run:()=>({meta:s.run(...a)}),first:()=>s.get(...a)}}}},
batch(list){db.exec('BEGIN');try{const r=list.map(s=>s.run());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}},BOOKING:'yes',SITE:'http://localhost:1313'};
import {plans,priceFor} from './index.mjs';
import {testRequest,watch} from './jotform-test.mjs';
import {verifyPaid,syncLab} from './verify-lab.mjs';
Object.assign(env,{MODE:'test',AUTO_LAB:'yes',STRIPE_KEY:'sk_test_fixture',ECWID_TOKEN:'fixture',ECWID_STORE_ID:'123',JOTFORM_API_KEY:'fixture'});
if(integrated)Object.assign(env,{MODE:'live',STRIPE_KEY:'rk_live_fixture',JOTFORM_LIVE:'yes',LAUNCH_CAPS:'yes'});
const start=Date.parse(integrated?'2027-01-05T15:00Z':'2027-01-04T15:00Z')/1000,now=start-86400,end=start+86400;
Date.now=()=>now*1000;
await manage(env,{customer:1,role:'staff'},{action:'shift',start,end:start+7200,quiet:5,middle:6,teen:3,basic:2,gpu:2,teen_gpu:1,staffed:4,teen_robotics:1,printer:1,robotics:2,math:2},now);
let i=0;
for(const [plan,[label,amount,,hours]] of [...Object.entries(plans),...Object.entries(plans).slice(0,2)]){
 const customer=++i,email='family'+i+'@example.org',invoice='in_'+i,subscription='sub_'+i;
 const user={role:'member',customer},price=integrated?priceFor(env,plan):'price_'+i;
 env['PRICE_'+plan.toUpperCase()]=price;
 const sub={id:subscription,livemode:false,metadata:{program:'brb-lab-v1',plan},customer:'cus_'+i,latest_invoice:invoice,current_period_start:now-500,current_period_end:end,status:'active',items:{data:[{quantity:1,price:{id:price,unit_amount:amount,currency:'usd',recurring:{interval:'month',interval_count:1}}}]}};
 const inv={id:invoice,livemode:false,subscription,customer:sub.customer,charge:'ch_'+i,billing_reason:'subscription_cycle',status:'paid',amount_paid:amount,currency:'usd',lines:{data:[{type:'subscription',subscription,period:{start:now-500,end}}]}};
 const charge={id:inv.charge,livemode:false,customer:sub.customer,status:'succeeded',paid:true,amount_captured:amount,currency:'usd'};
 let total=1,submission=String(6000000000000000000n+BigInt(i)),answers;
 global.fetch=async url=>{
  if(url.includes('jotform.com/'))return Response.json({content:{id:submission,form_id:'263526615266057',status:'ACTIVE',answers}});
  if(url.includes('ecwid.com/'))return Response.json({total,items:[{email,id:customer}]});
  if(url.includes('subscriptions?'))return Response.json({data:[sub],has_more:false});
  return Response.json(url.includes('/subscriptions/')?sub:url.includes('/invoices/')?inv:url.includes('/charges/')?charge:{id:sub.customer,email});
 };
 if(integrated){
  sub.livemode=inv.livemode=charge.livemode=true;
  await verifyPaid(env,sub,now);
 }else await syncLab(env,now);
 const balance=()=>db.prepare('SELECT * FROM ol_balance WHERE invoice=?').get(invoice);
 assert.equal(balance().allowance,hours*60);
 const [activity,age,equipment]=[
  ['math',10,'Math materials'],['gpu',15,'GPU computer'],['robotics',11,'Robotics kit (ages 6-12)'],['basic',10,'Basic computer (Minecraft Education or coding)'],
  ['teen_robotics',13,'Robotics kit (ages 13+)'],['printer',12,'3D printer']
 ][i-1];
 const args={action:'reference',invoice,age,student:'Lab',minutes,start,activity,adult:true};
 const robotics=activity.endsWith('robotics');
 if(robotics){
  const list=await manage(env,user,{action:'list'},now);
  if(activity==='robotics')checkKitMenus(list);
  const {kits,kitsByActivity}=list;
  assert.equal(new Set(kits).size,12);
  const kids=kitsByActivity.robotics,teen=kitsByActivity.teen_robotics;
  const shared=['LEGO Education SPIKE Prime','VEX IQ','micro:bit','Arduino Uno'];
  assert.deepEqual(new Set(kids),new Set([...shared,'VEX 123','VEX GO','LEGO WeDo','Sphero','LEGO Education SPIKE Essential']));
  assert.deepEqual(new Set(teen),new Set([...shared,'Jetson Bot','Jetson Orin Nano','Shield Bot']));
  // The same kit list applies across the whole selected equipment group.
  for(const years of activity==='robotics'?[6,12]:[13,15,16,18]){
   for(const kit of kits){
    const request=manage(env,user,{...args,age:years,kit},now);
    if(kitsByActivity[activity].includes(kit))assert.equal((await request).materials,kit);
    else await assert.rejects(request,/Select a robotics kit/);
   }
  }
  assert.equal(balance().used,0);
  await assert.rejects(manage(env,user,args,now),/Select a robotics kit/);
  await assert.rejects(manage(env,user,{...args,kit:'bogus'},now),/Select a robotics kit/);
  await assert.rejects(manage(env,user,{...args,kit:'other',details:' '},now),/describe the kit/);
  assert.equal((await manage(env,user,{...args,kit:'other',details:'A line follower'},now)).materials,'Kit to confirm - A line follower');
  args.kit=age>12?'Arduino Uno':'VEX IQ';
  assert.equal((await manage(env,user,args,now)).materials,args.kit);
  args.details='  two  motors ';
 }else if(activity==='math'){
  assert.equal((await manage(env,user,{...args,kit:'VEX GO',details:'old choice'},now)).materials,'');
 }else{
  await assert.rejects(manage(env,user,args,now),/describe the print|software or game/);
  await assert.rejects(manage(env,user,{...args,details:' '},now));
  args.details=activity==='printer'?'Two 5 cm wheels in PLA':activity==='gpu'?'Roblox Studio':'Minecraft Education';
 }
 if(activity!=='math')await assert.rejects(manage(env,user,{...args,details:'x'.repeat(161)},now),/160 characters/);
 const expected=robotics?args.kit+' - two motors':(args.details??'');
 assert.equal((await manage(env,user,args,now)).materials,expected);
 await assert.rejects(manage(env,{...user,customer:100},args,now));
 if(i===1)await assert.rejects(manage(env,user,{...args,adult:false},now));
 const issue=async()=> (await manage(env,user,args,now)).reference;
 if(i===2){
  const chosen=async age=>{
   const {reference}=await manage(env,user,{...args,age,activity:'gpu'},now);
   return db.prepare('SELECT activity FROM ol_references WHERE digest=?').get(await digest(reference)).activity;
  };
  assert.equal(await chosen(12),'gpu');
  assert.equal(await chosen(13),'teen_gpu');
  db.prepare('UPDATE ol_slots SET teen_gpu=0 WHERE time=?').run(start+1800);
  assert.equal(await chosen(15),'gpu');
  db.prepare('UPDATE ol_slots SET teen_gpu=1 WHERE time=?').run(start+1800);
 }
 const appointment={date:integrated?'2027-01-05 10:00':'2027-01-04 10:00',duration:String(minutes),timezone:'America/New_York (GMT-05:00)'};
 answers={2:{type:'control_appointment',answer:appointment},3:{answer:email},4:{answer:{first:'Lab'}},5:{answer:age},6:{answer:label},7:{text:'What materials or equipment will the student need?',answer:equipment},11:{answer:minutes===120?'2 hours':minutes+' minutes'},15:{text:'Reservation reference',answer:await issue()}};
 const submit=()=>testRequest(new Request('https://example.org/jotform-test',{method:'POST',body:submission}),env);
 const deny=async()=>{assert.ok((await submit()).status>=400);assert.equal(balance().used,0)};
 db.exec('UPDATE ol_references SET expires=0');await deny();
 answers[15].answer='';await deny();answers[15].answer=await issue();
 for(const [obj,key,v] of [[answers[7],'answer','wrong material'],[answers[3],'answer','other@example.org'],[answers[5],'answer',14],[answers[6],'answer','Other'],[appointment,'duration',minutes===120?'60':'120'],[appointment,'status','CANCELED'],[charge,'amount_refunded',100],[charge,'disputed',true],[sub,'status','past_due'],[sub,'livemode',!integrated],[inv,'status','open'],[sub,'latest_invoice','in_changed'],[sub.items.data[0].price,'id','other']]){
  const old=obj[key];obj[key]=v;await deny();obj[key]=old;
 }
 total=2;await deny();total=0;await deny();total=1;
 answers[99]={text:'Details',answer:'Untrusted details'};
 if(integrated){
  const fullLength=appointment.duration;
  appointment.duration='30';await deny();
  answers[2].text='Unrelated appointment';await deny();
  answers[2].text=minutes===120?'2-hour appointment':minutes+'-minute appointment';
  const selected=answers[11].answer;answers[11].answer='30 minutes';await deny();answers[11].answer=selected;
  if(i%2===0)appointment.duration=fullLength;
 }
 const res=await submit();assert.equal(res.status,200);assert.equal(balance().used,minutes);
 if(integrated&&robotics){
  assert.equal(db.prepare('SELECT model FROM ol_bookings WHERE invoice=?').get(invoice).model,args.kit);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ol_set_usage WHERE model=?').get(args.kit).n,minutes/30);
 }
 assert.equal(db.prepare('SELECT activity FROM ol_bookings WHERE invoice=?').get(invoice).activity,activity==='gpu'?'teen_gpu':activity);
 for(const viewer of [user,{customer:1,role:'staff'}]){
  const roster=await manage(env,viewer,{action:'list'},now);
  assert.equal(roster.bookings.find(b=>b.invoice===invoice).materials,expected);
 }
 assert.equal((await submit()).status,403);
 const monitor=async handle=>watch(new Request('https://example.org/lab-watch/'+handle),env);
 const handle=(await res.json()).watch;
 assert.equal((await monitor(handle)).status,202);
 appointment.status='CANCELED';Date.now=()=>(now+60)*1000;
 assert.equal((await monitor(handle)).status,200);assert.equal((await monitor(handle)).status,200);assert.equal(balance().used,0);
 Date.now=()=>now*1000;
 if(integrated)assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ol_set_usage').get().n,0);
 console.log(minutes,label,equipment,'verified, negative cases blocked, cancelled once');
}
