'use strict';
const $=id=>document.getElementById(id),app=$('app'),nav=$('nav'),msg=$('message');
const API=app.dataset.endpoint;
const escapeHTML=v=>String(v??'').replace(/[&<>"']/g,x=>'&#'+x.charCodeAt(0)+';');
const h=escapeHTML;
const names={open_workshop:'Open Workshop',core_robotics:'Core',plus_robotics:'Plus',homeschool:'Homeschool'};
const labels={"math":"Math materials","robotics":"Robotics kit (ages 6-12)","teen_robotics":"Robotics kit (ages 13+)","basic":"Basic computer (Minecraft Education or coding)","gpu":"GPU computer","printer":"3D printer"};
const material=a=>labels[a==='teen_gpu'?'gpu':a];
const rooms={quiet:'Quiet room',middle:'Middle room',teen:'Teen room'};
const limits={quiet:20,middle:45,teen:20,basic:16,gpu:12,teen_gpu:4,staffed:85,teen_robotics:20,printer:45};
const fields={...rooms,basic:'Basic PCs',gpu:'Middle GPUs',teen_gpu:'Teen GPUs',staffed:'Staffed places',teen_robotics:'Robotics kits (13+)',printer:'3D printers'};
const states={booked:'Booked',staff_cancel:'Canceled by staff',cancelled:'Canceled',late_cancel:'Late cancellation',checked_in:'Checked in',no_show:'No-show'};
const zone='America/New_York';
const fmt=(t,options)=>new Date(t*1000).toLocaleString('en-US',{timeZone:zone,...options});
const date=t=>fmt(t,{month:'short',day:'numeric'});
const day=t=>fmt(t,{weekday:'short'});
const time=t=>fmt(t,{hour:'numeric',minute:'2-digit'});
const hrs=m=>(m/60)+' hr'+(m===60?'':'s');
const options=(pairs,value)=>pairs.map(([k,v])=>'<option value="'+h(k)+'" '+(k==value?'selected':'')+'>'+h(v)+'</option>').join('');
const button=(a,text,id='',cls='alt')=>'<button type="button" class="'+cls+'" data-action="'+a+'" data-id="'+h(id)+'">'+h(text)+'</button>';
const stats=items=>'<div class="stats">'+items.map(([k,v])=>'<div><small>'+h(k)+'</small><b>'+h(v)+'</b></div>').join('')+'</div>';
let data,mode='member',invoice='',selectedDay='',slot=0,shiftDay='',busy=false;
const localPreview=app.dataset.preview==='true';
const staffLogin=location.search==='?staff'&&!localPreview;
const manual=localPreview&&['?staff','?preview'].includes(location.search);
const sessionKey=(manual||staffLogin)?'brbStaffSession':'brbLabSession';
let token=sessionStorage.getItem(sessionKey)||'';
const note=(s='',bad=false)=>{msg.textContent=s;msg.className=bad?'bad':''};
function reset(){clearChallenge();sessionStorage.removeItem(sessionKey);token='';nav.innerHTML='';data=null;mode='member'}
async function call(action,params={}){
 const res=await fetch(API,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({...params,action})});
 const out=await res.json();
 if(res.status===401){reset();login()}
 if(!res.ok)throw Error(out.error||'Please refresh and try again.');
 return out;
}
let pending=null,resendTimer;
const pendingKey=staffLogin?'labPendingStaff':'labPendingLogin';
function clearChallenge(){
 pending=null;
 clearInterval(resendTimer);
 sessionStorage.removeItem(pendingKey);
}
function memberLogin(){
 const welcome=!staffLogin&&location.search==='?welcome=1'?'<p class="hint">Thank you for enrolling. We’ll check your payment and add your hours automatically. If your sign-in code doesn’t arrive, try again in 10 minutes.</p>':'';
 const heading=staffLogin?'<section id="login"><div class="kicker">Staff access</div><h1>Open Lab dashboard</h1>':'<section id="login"><div class="kicker">STEM Lab members</div><h1>Book Open Lab</h1>';
 if(!pending){
  app.innerHTML=heading+welcome+
   (staffLogin?'<p>Use your authorized staff email.</p>':'<p>Use your membership email to see your hours and choose a time. No separate store sign-in is needed.</p>')+
   '<form id="sendCode"><label>'+(staffLogin?'Staff':'Membership')+' email<input type="email" name="email" autocomplete="email" autocapitalize="none" required maxlength="254" placeholder="you@example.com"></label>'+
   '<button class="wide">Email me a code</button></form></section>';
  return;
 }
 app.innerHTML=heading+'<p>Check <strong>'+h(pending.email)+'</strong> for your 8-digit code. It expires in 10 minutes.</p>'+
  '<form id="verify"><label>Sign-in code<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" maxlength="8" required></label><button class="wide">'+(staffLogin?'Open staff dashboard':'View available times')+'</button></form>'+
  '<div class="actions">'+button('changeEmail','Change email')+button('resend','Resend code')+'</div>'+
  '<small>No code? Check your spam folder and make sure you used the email on your active membership.</small></section>';
 const input=$('verify').elements.code;
 input.focus();
 input.oninput=()=>{if(input.validity.valid&&input.value.length===8)input.form.requestSubmit()};
 const resend=app.querySelector('[data-action="resend"]');
 function countdown(){
  const seconds=Math.ceil((pending.sent+60000-Date.now())/1000);
  resend.disabled=seconds>0;
  resend.textContent=seconds>0?'Resend in '+seconds+'s':'Resend code';
  if(seconds<=0)clearInterval(resendTimer);
 }
 clearInterval(resendTimer);
 resendTimer=setInterval(countdown,1000);
 countdown();
}
async function sendCode(email){
 const {challenge}=await call('ecwid-start',{email,staff:staffLogin});
 pending={email,challenge,sent:Date.now()};
 sessionStorage.setItem(pendingKey,JSON.stringify(pending));
 memberLogin();
}
function initMember(){
 if(token){work(refresh);return}
 try{pending=JSON.parse(sessionStorage.getItem(pendingKey))}catch{clearChallenge()}
 if(!pending?.challenge||Date.now()-pending.sent>=600000)clearChallenge();
 memberLogin();
}
function login(){
 if(!manual)return memberLogin();
 app.innerHTML='<section id="login"><div class="kicker">STEM Lab members</div><h1>Book Open Lab</h1><p>Choose 60 minutes, 90 minutes or 2 hours and see your remaining hours.</p><form id="signin"><label>One-time booking code<input name="code" type="password" autocomplete="one-time-code" required></label><button class="wide">Sign in</button></form><p style="margin-top:16px"><a href="mailto:info@blueridgeboost.com?subject=Open%20Lab%20access">Request a booking code</a> from your membership email.</p><div id="previewLogin"></div></section>';
 if(localPreview&&location.search==='?preview')$('previewLogin').innerHTML=button('preview','Open local owner preview');
}
async function authenticate(code){
 const out=await call('login',{code});token=out.token;sessionStorage.setItem(sessionKey,token);await refresh();
}
const plan=()=>data.plans.find(p=>p.invoice===invoice&&p.customer===data.customer);
const remaining=p=>p.allowance+p.adjustments-p.used;
const isActive=b=>['booked','checked_in'].includes(b.state);
const planLabel=p=>names[p.plan]+' · '+hrs(remaining(p))+' left · '+p.invoice.slice(-5);
async function refresh(){
 const before=token,result=await call('list');if(before!==token)return;data=result;if(staffLogin&&data.staff)mode='staff';if(!plan())invoice=data.plans.find(p=>p.customer===data.customer)?.invoice||'';
 if(!data.staff)mode='member';
 nav.innerHTML=(data.staff?button('member','My bookings','','')+button('staff','Staff dashboard','',''):'')+button('refresh','Refresh','','')+button('logout','Sign out','','');
 nav.querySelector('[data-action="'+mode+'"]')?.setAttribute('aria-current','true');
 if(mode==='staff')dashboard();else member();
}
function roster(list,staff){
 return list.map(b=>{
 const early=b.start-data.now>=43200;
 let actions='';
 if(staff){
 if(b.state==='booked'&&data.now>=b.start-1800&&data.now<=b.start+60*b.minutes)actions+=button('checked_in','Check in',b.id);
 if(b.state==='booked'&&data.now>=b.start+60*b.minutes)actions+=button('no_show','No-show',b.id);
 if(['booked','checked_in','late_cancel','no_show'].includes(b.state))actions+=button('staff_cancel','Cancel & restore',b.id);
 }else if(b.state==='booked'&&b.start>data.now)actions=button('cancel',early?'Cancel':'Cancel late',b.id);
 return '<div class="line"><div class="row"><b>'+h(b.student)+' · '+date(b.start)+' · '+time(b.start)+'</b><span class="tag">'+states[b.state]+'</span></div><p>'+h(material(b.activity))+' · '+b.minutes+' min</p>'+requestSummary(b.materials)+'<small>'+(staff?rooms[b.room]+' &middot; ':'')+(b.staffed?'Staffed':b.adult?'Adult must stay':'Self-directed')+(staff?' · Age '+b.age+' · Household '+b.customer:'')+'</small><div class="actions">'+actions+'</div></div>';
 }).join('')||'<p>No reservations yet.</p>';
}
function member(){
 const p=plan(),choices=data.plans.filter(v=>v.customer===data.customer);
 if(!p){app.innerHTML='<section><h2>No active membership</h2><a href="/stem-lab/#pricing">Compare plans</a></section>';return}
 const staffed=p.plan!=='open_workshop';
 app.innerHTML='<div class="kicker">'+names[p.plan]+' membership · '+(staffed?'Staffed':'Self-directed')+'</div><h1>Book Open Lab</h1>'+
 (choices.length>1?'<label>Membership<select id="membership">'+options(choices.map(v=>[v.invoice,planLabel(v)]),invoice)+'</select></label>':'')+
 stats([['Open Lab available',hrs(remaining(p))],['Used or reserved',hrs(p.used)],['Instruction available',hrs(p.class_left)],['Period ends',date(p.expiry)]])+
 '<div class="grid"><section><h2>Plan a visit</h2><p>Choose your materials and visit length to see available times.</p><form id="reserve">'+
 '<div class="fields"><label>Student first name<input required maxlength="32" name="student" autocomplete="off"></label><label>Age<input required id="age" name="age" type="number" min="6" max="18"></label></div>'+
 '<label>What materials or equipment will the student need?<select name="activity" id="activity">'+options(Object.entries(labels),'math')+'</select></label>'+
 '<div id="materialDetails" aria-live="polite"></div>'+
 '<small id="printNote" hidden>Before starting a print, complete a brief safety orientation and get staff approval.</small>'+
 '<label style="margin:14px 0">Session length<select id="minutes" name="minutes"><option value="60">60 minutes</option><option value="90">90 minutes</option><option value="120">2 hours</option></select></label>'+
 '<div id="support"></div><h3>Choose a day</h3><div id="days" class="days"></div><div class="times" id="times"></div><div class="hint" id="summary"></div>'+
 '<button id="confirm" class="wide">Continue to reservation</button></form><small style="margin-top:12px">Cancel at least 12 hours before the start to get your hours back. Late cancellations and no-shows use the booked time.</small></section>'+
 '<div><section><h2>Upcoming visits</h2>'+roster(data.bookings.filter(b=>b.invoice===invoice&&isActive(b)&&b.start+60*b.minutes>data.now),false)+'</section>'+
 '<section><h2>Your Open Lab hours</h2><p>'+hrs(p.allowance)+' per month. '+(staffed?'A coach is available during your session.':'Work independently. Ages 6–12 must have an adult on site. Contact us for separate coaching.')+'</p><p>Bring your own gaming account.</p><a href="mailto:info@blueridgeboost.com?subject=Additional%20Open%20Lab%20time">Request extra time · $15/hour</a></section>'+
 '<section><details><summary>Past and canceled visits</summary>'+roster(data.bookings.filter(b=>b.invoice===invoice&&(!isActive(b)||b.start+60*b.minutes<=data.now)),false)+'</details></section></div></div>';
 $('reserve').onchange=e=>{if(e.target.closest('#materialDetails')&&e.target.id!=='kit')return;$('handoff')?.remove();slot=0;calendar()};
 if($('membership'))$('membership').onchange=e=>{invoice=e.target.value;slot=0;member()};
 calendar();
}
function requestSummary(text){
 return text?'<p class="prep"><strong>Requested</strong> &middot; '+h(text)+'</p>':'';
}
// Display guidance only. The API and stored requests use the original kit names.
const kitGuidance={
 // https://store.arduino.cc/products/arduino-student-kit
 'Arduino Uno':{age:'Student Kit 11\u201314',note:'Arduino recommends its Student Kit for ages 11\u201314. Other Uno projects vary.'},
 // Blue Ridge Boost's age guidance for the two NVIDIA options.
 'Jetson Bot':{name:'NVIDIA JetBot',age:'16+',note:'At Blue Ridge Boost, JetBot is for students ages 16 and up.'},
 'Jetson Orin Nano':{name:'NVIDIA Jetson Orin Nano',age:'16+',note:'At Blue Ridge Boost, Jetson Orin Nano is for students ages 16 and up.'},
 // https://education.lego.com/en-us/product-resources/45345-spike-essential-resource-page/troubleshooting/spike-essential-faqs/
 'LEGO Education SPIKE Essential':{name:'LEGO SPIKE Essential',age:'6+'},
 // https://education.lego.com/en-us/product-resources/spike-prime/troubleshooting/spike-prime-faqs/
 'LEGO Education SPIKE Prime':{name:'LEGO SPIKE Prime',age:'10+'},
 // https://education.lego.com/en-us/product-resources/wedo-2/troubleshooting/faqs/
 'LEGO WeDo':{name:'LEGO WeDo 2.0',age:'7+'},
 // https://microbit.org/get-started/what-is-the-microbit/
 'micro:bit':{age:'8+',note:'The micro:bit is unsuitable for children under 8.'},
 // https://www.parallax.com/products/robotics-with-the-boe-shield-bot-for-arduino
 'Shield Bot':{age:'Grades 7\u201312',note:'Parallax designed the Shield-Bot lessons for grades 7\u201312.'},
 // https://sphero.com/ (robot comparison)
 'Sphero':{age:'indi 4+, BOLT+ 8+',note:'If you prefer a specific Sphero model, include its name below.'},
 // https://hoc.vexrobotics.com/ (hands-on robotics activities)
 'VEX 123':{age:'4+'},
 'VEX GO':{age:'8+'},
 'VEX IQ':{age:'11+'}
};
function kitChoice(kit){
 const guide=kitGuidance[kit];
 return [kit,guide?.age?(guide.name||kit)+' \u00b7 '+guide.age:kit];
}
function showMaterialFields(activity){
 const box=$('materialDetails');
 if(box.dataset.activity===activity)return;
 box.dataset.activity=activity;
 box.innerHTML='';
 if(activity==='math')return;
 const hint='<small>Staff will check availability for your visit.</small>';
 if(activity==='robotics'||activity==='teen_robotics'){
  const choices=[['','Choose a kit'],...data.kitsByActivity[activity].map(kitChoice),['other','Other or not sure']];
  const ageHint='Ages shown are for the equipment. Open Lab is for ages 6\u201318.';
  box.innerHTML='<label>Which kit or board?<select id="kit" name="kit" required aria-describedby="kitNote">'+options(choices,'')+'</select></label>'+
   '<small id="kitNote">'+ageHint+'</small>'+
   '<label><span id="partsLabel">Extra parts or accessories (optional)</span><input id="parts" name="details" maxlength="160" placeholder="e.g. two motors, a distance sensor or a mat"></label>'+hint;
  $('kit').onchange=()=>{
   const kit=$('kit').value,other=kit==='other';
   $('kitNote').textContent=other?'Tell us about the project so we can suggest a kit.':kitGuidance[kit]?.note||ageHint;
   const [label,example]=other
    ? ['What kit or project do you have in mind?','Describe what you want to build']
    : kit==='Sphero'
      ? ['Model and accessories (optional)','e.g. indi with color tiles']
      : ['Extra parts or accessories (optional)','e.g. two motors, a distance sensor or a mat'];
   $('parts').required=other;
   $('partsLabel').textContent=label;
   $('parts').placeholder=example;
  };
 }else if(activity==='printer'){
  box.innerHTML='<label>What will you print, and how big is it?<input name="details" required maxlength="160" placeholder="e.g. two 5 cm wheels in PLA"></label>'+
   '<small>Include the material and estimated print time if you know them.</small>'+hint;
 }else{
  const example=activity==='basic'?'Minecraft Education or Scratch':'Roblox Studio or Blender';
  box.innerHTML='<label>Which software or game will you use?<input name="details" required maxlength="160" placeholder="e.g. '+example+'"></label>'+
   '<small>Leave out usernames and passwords.</small>'+hint;
 }
}
function calendar(){
 $('handoff')?.remove();
 const p=plan(),a=$('activity').value,m=+$('minutes').value,age=+$('age').value;
 const staffed=p.plan!=='open_workshop',needsAdult=!staffed&&age<13;
 const key=(staffed?'staffed':needsAdult?'adult':'solo')+m+(a==='gpu'&&age>=13?'gpu_any':a);
 showMaterialFields(a);
 $('printNote').hidden=a!=='printer';
 const invalid=a==='robotics'&&age>12?'Choose the robotics kit for ages 13+.':
  a==='teen_robotics'&&age<13?(age?'Choose the robotics kit for ages 6-12.':'Enter the student age to see available times.') : '';
 if(needsAdult&&!$('adult'))$('support').innerHTML='<label class="hint"><input type="checkbox" id="adult" required> A designated adult will stay on site.</label>';
 if(!needsAdult)$('support').innerHTML='';
 const kit=$('kit')?.value;
 const times=new Map(data.free.map(s=>[s.time,s]));
 const left=s=>{
  let n=s.spots?.[key]||0;
  if(s.sets&&$('kit')){
   if(!kit)return 0;
   for(let t=s.time;t<s.time+m*60;t+=1800)n=Math.min(n,times.get(t)?.sets?.[kit]??0);
  }
  return n;
 };
 const valid=data.free.filter(s=>s.time>data.now&&s.time<=data.now+2592000&&s.time+m*60<=p.expiry&&
  !invalid&&left(s)>0);
 const dates=[...new Map(valid.map(s=>[date(s.time),s.time]))];
 if(!dates.some(([d])=>d===selectedDay))selectedDay=dates[0]?.[0]||'';
 $('days').innerHTML=dates.map(([d,t])=>'<button type="button" data-action="day" data-id="'+d+'" aria-pressed="'+(d===selectedDay)+'">'+day(t)+'<b>'+d+'</b></button>').join('');
 const starts=valid.filter(s=>date(s.time)===selectedDay);
 if(!starts.some(s=>s.time===slot))slot=0;
 $('times').innerHTML=starts.map(s=>'<button type="button" data-action="slot" data-id="'+s.time+'" aria-pressed="'+(s.time===slot)+'">'+time(s.time)+'<small>'+left(s)+(left(s)===1?' spot':' spots')+' left</small></button>').join('');
 const problem=invalid||($('kit')&&!kit?'Choose a kit to see available times.':'')||(remaining(p)<m?'You need more Open Lab time for this visit.':!dates.length?'No openings for this selection in the current billing period.':!slot?'Choose a start time.':'');
 $('summary').textContent=problem||selectedDay+' · '+time(slot)+' · '+time(slot+m*60)+' · '+material(a)+' · '+hrs(remaining(p)-m)+' left after booking';
 $('confirm').disabled=!!problem;
}
const setName=k=>k==='other'?'Other or not sure':kitGuidance[k]?.name||k;
const extraFields={robotics:'Robotics places (6–12)',math:'Math places'};
const allFields={...fields,...extraFields,teen_robotics:'Robotics places (13+)',staffed:'Staffed students'};
const allLimits={...limits,robotics:45,math:20};
function inventoryPanel(){
 if(!data.sets)return '';
 return '<section class="inventory"><div class="row"><h2>Equipment & staffing</h2><span class="tag">All scheduled dates</span></div>'+
 '<p>One student uses one set. Staffed students share one limit across all activities. Self-directed visits use equipment and seats only.</p>'+
 '<details><summary>Robotics sets by model</summary><form id="sets">'+
 '<p>Enter the total available at one time. Both age groups draw from the same stock. Zero makes a kit unavailable. If you have more than one set, check the robotics places and seats under “Places, computers & printers” too. The lowest applicable limit determines how many students can book.</p>'+
 '<div class="models">'+Object.entries(data.sets).map(([k,n])=>'<label>'+h(setName(k))+'<input name="'+h(k)+'" type="number" min="0" max="65" required value="'+n+'"></label>').join('')+'</div>'+
 '<small>“Other or not sure” covers projects that need staff to select a kit. Extra parts still need staff confirmation.</small><button>Save set counts</button></form></details>'+
 '<details><summary>Places, computers & printers</summary><form id="capacity">'+
 '<p>Update one limit across all upcoming open shifts. Use Set availability below for a single shift.</p>'+
 '<div class="fields"><label>Limit<select name="resource" id="resource">'+options(Object.entries(allFields),'robotics')+'</select></label>'+
 '<label>Available at one time<input type="number" name="quantity" id="quantity" min="0" required></label></div>'+
 '<small id="current"></small><button>Update open shifts</button></form></details></section>';
}
function dashboard(){
 const shiftLimits=data.sets?allLimits:limits;
 const days=new Map();
 for(let i=-2;i<=30;i++){
  const t=data.now+i*86400;
  days.set(date(t),t);
 }
 if(!days.has(shiftDay))shiftDay=date(data.now);
 const bookings=data.bookings.filter(b=>date(b.start)===shiftDay);
 const free=data.free.filter(s=>date(s.time)===shiftDay);
 const t=days.get(shiftDay);
 const blocks=[];
 for(let x=Math.floor((t-86400)/1800)*1800;x<t+86400;x+=1800){
  const hr=+fmt(x,{hour:'numeric',hourCycle:'h23'});
  if(date(x)===shiftDay&&day(x)!=='Fri'&&hr>=(['Sat','Sun'].includes(day(x))?10:8)&&hr<14&&x>data.now&&x<data.now+31*86400)blocks.push(x);
 }
 const active=bookings.filter(isActive);
 const memberOptions=options(data.plans.map(p=>[p.invoice,'#'+p.customer+' · '+planLabel(p)]));
 app.innerHTML='<div class="kicker">Staff dashboard</div><div class="row"><h1>Open Lab roster</h1><label>Day<select id="shiftDay">'+options([...days].map(([d,x])=>[d,(date(data.now)===d?'Today · ':'')+day(x)+' '+d]),shiftDay)+'</select></label></div>'+
 stats([['Reservations',active.length],['Checked in',active.filter(b=>b.state==='checked_in').length],['Need a coach',active.filter(b=>b.staffed).length],['With an adult',active.filter(b=>b.adult).length]])+
 inventoryPanel()+
 '<div class="grid"><div><section><h2>Attendance</h2>'+roster(bookings,true)+'</section>'+
 '<section><h2>Available seats</h2><p>Remaining room, equipment and coaching capacity by half hour.</p>'+
 (free.map(s=>'<div class="line"><b>'+time(s.time)+'</b> · '+s.staffed+' staffed places<small>Quiet '+s.quiet+' · Middle '+s.middle+' · Teen '+s.teen+'</small><small>Basic PCs '+s.basic+' · Middle GPUs '+s.gpu+' · Teen GPUs '+s.teen_gpu+'</small><small>'+(data.sets?'Robotics (6–12) '+s.robotics+' · Math '+s.math+' · ':'')+'Robotics (13+) '+s.teen_robotics+' &middot; 3D printers '+s.printer+'</small></div>').join('')||'<p>Closed for bookings.</p>')+'</section></div>'+
 '<div><section><h2>Set availability</h2><p>Enter capacity after allowing for other programs and staff. Include existing Open Lab bookings in these totals. Set staffed students to zero for self-directed visits only.</p>'+
 (blocks.length?'<form id="shift"><div class="fields"><label>From<select id="from" name="start">'+options(blocks.map(x=>[x,time(x)]))+'</select></label><label>Until<select name="end">'+options(blocks.map(x=>[x+1800,time(x+1800)]),blocks.at(-1)+1800)+'</select></label></div><div class="fields">'+Object.entries(shiftLimits).map(([k,v])=>'<label>'+allFields[k]+' (max '+v+')<input type="number" name="'+k+'" required min="0" max="'+v+'"></label>').join('')+'</div><small>Each seat limit applies throughout the selected shift. Set all limits to zero to close it.</small><button>Save availability</button></form>':'<p>No remaining shifts on this date.</p>')+'</section>'+
 '<section><h2>Memberships</h2>'+data.plans.map(p=>'<div class="line"><b>#'+p.customer+' · '+names[p.plan]+'</b><p>'+hrs(remaining(p))+' Open Lab · '+hrs(p.class_left)+' instruction left</p>'+button('invite','Issue member code',p.customer)+'</div>').join('')+
 '<div id="issued"></div><details><summary>Adjust Open Lab hours</summary><form id="adjust"><label>Membership<select name="invoice">'+memberOptions+'</select></label><label>Minutes to add or remove<input type="number" name="minutes" required step="30" min="-960" max="960" placeholder="60 or -60"></label><label>Reason<input name="reason" required minlength="3" maxlength="100"></label><button>Apply adjustment</button></form></details></section></div></div>';
 if($('resource')){
  $('resource').onchange=()=>{
   const k=$('resource').value,input=$('quantity');
   const counts=[...new Set(data.slots.filter(s=>s.time>data.now&&s.middle+s.teen+s.quiet>0).map(s=>s[k]))].sort((a,b)=>a-b);
   input.max=allLimits[k];input.value=counts.length===1?counts[0]:'';
   $('current').textContent=(counts.length?'Current limits in view are '+counts.join(', ')+'. ':'')+'Maximum '+input.max+'. This replaces any shift exceptions for the selected limit.';
  };
  $('resource').onchange();
 }
 $('shiftDay').onchange=e=>{shiftDay=e.target.value;dashboard()};
 if($('from')){
 const fill=()=>{const s=data.slots.find(s=>s.time===+$('from').value);for(const key in shiftLimits)$('shift').elements[key].value=s?.[key]??0};
 $('from').onchange=fill;fill();
 }
}
function reservationFormURL(reference,visit){
 if(!/^[0-9a-f]{32}$/.test(reference))throw Error('Please select your time again.');
 const url=new URL('https://form.jotform.com/263526615266057');
 url.searchParams.set('reservationReference',reference);
 // Only preselect standard choices. Keep names, age, contact information and project notes out of URLs.
 url.searchParams.set('sessionLength',visit.minutes===120?'2 hours':visit.minutes+' minutes');
 const key=plan().plan;
 url.searchParams.set('q6_radio4',names[key]+' — '+(key==='open_workshop'?'self-directed':'staffed'));
 url.searchParams.set('q7_radio5',material(visit.activity));
 return url.href;
}
async function continueVisit(form,b){
 const start=slot;
 const visit={...b,invoice,start,age:+b.age,minutes:+b.minutes,adult:!!$('adult')?.checked};
 const before=new URLSearchParams(new FormData(form)).toString();
 const result=await call('reference',visit);
 if(!form.isConnected||slot!==start||invoice!==visit.invoice||before!==new URLSearchParams(new FormData(form)).toString()){
  return 'Your choices changed. Check the details and continue again.';
 }
 const url=reservationFormURL(result.reference,visit);
 const panel=document.createElement('div');
 panel.id='handoff';
 panel.innerHTML='<h3 tabindex="-1">Complete your reservation</h3>'+
  '<p>'+h(b.student)+' &middot; '+h(material(b.activity))+'</p>'+
  requestSummary(result.materials)+
  '<p>Submit by '+time(result.expires)+' Eastern. Your visit is confirmed when it appears under Upcoming visits.</p>'+
  '<div class="hint matchTime"><strong>Select '+day(start)+', '+date(start)+' at '+time(start)+' Eastern</strong><br>Ends at '+time(start+60*visit.minutes)+'. Only this date and start time match your request.</div>'+
  '<iframe title="Open Lab reservation form" referrerpolicy="no-referrer"></iframe>'+
  '<div class="actions">'+button('editVisit','Edit visit')+button('refresh','Check upcoming visits','','')+'</div>';
 const frame=panel.querySelector('iframe');
 frame.src=url;
 form.hidden=true;
 form.after(panel);
 panel.querySelector('h3').focus({preventScroll:true});
 panel.scrollIntoView({block:'start'});
}
async function work(fn){
 if(busy)return;busy=true;note('Working...');
 try{const text=await fn();note(text||'')}catch(e){note(e.message,true)}finally{busy=false}
}
document.addEventListener('submit',e=>{
 e.preventDefault();
 const id=e.target.id,b=Object.fromEntries(new FormData(e.target));
 work(async()=>{
  if(id==='sendCode')return sendCode(b.email.trim().toLowerCase());
  if(id==='verify'&&pending){
   const out=await call('ecwid-finish',{challenge:pending.challenge,code:b.code.trim()});
   clearChallenge();token=out.token;sessionStorage.setItem(sessionKey,token);
   await refresh();return;
  }
  if(id==='signin')return authenticate(b.code.trim());
  if(id==='reserve')return continueVisit(e.target,b);
  if(id==='sets'){
   const changes=Object.fromEntries(Object.entries(b).filter(([k,n])=>+n!==data.sets[k]).map(([k,n])=>[k,+n]));
   if(!Object.keys(changes).length)return 'No changes to save.';
   if(!confirm('Update sets for all upcoming dates?\n'+Object.entries(changes).map(([k,n])=>setName(k)+'  '+data.sets[k]+' → '+n).join('\n')))return;
   await call('sets',{changes});await refresh();return 'Set counts saved.';
  }
  if(id==='capacity'){
   if(!confirm('Set '+allFields[b.resource]+' to '+b.quantity+' across all upcoming open shifts?'))return;
   const {updated}=await call('capacity',{resource:b.resource,quantity:+b.quantity});
   await refresh();return 'Updated '+updated+' half-hour blocks.';
  }
  if(id==='shift'){
   for(const k in b)b[k]=+b[k];
   if(!confirm('Replace availability for '+shiftDay+' from '+time(b.start)+' to '+time(b.end)+'?'))return;
   await call('shift',b);await refresh();return 'Availability saved.';
  }
  if(id==='adjust'){
   if(!confirm('Apply '+b.minutes+' minutes to this membership?'))return;
   await call('adjust',{...b,minutes:+b.minutes,id:crypto.randomUUID()});await refresh();return 'Adjustment recorded.';
  }
 });
});
document.addEventListener('click',e=>{
 const btn=e.target.closest('button[data-action]');if(!btn)return;
 const {action:a,id}=btn.dataset;
 work(async()=>{
  if(a==='editVisit'){
   $('handoff')?.remove();$('reserve').hidden=false;
   $('confirm').focus();return;
  }
  if(a==='changeEmail'){clearChallenge();memberLogin();$('sendCode').elements.email.focus();return}
  if(a==='resend'&&pending)return sendCode(pending.email);
  if(a==='preview'){
   if(!localPreview||!app.dataset.helper)return;
   const r=await fetch(app.dataset.helper,{method:'POST',headers:{'X-Preview':'local'}});
   if(!r.ok)throw Error('Start the local preview helper.');
   await authenticate(await r.text());history.replaceState(null,'',location.pathname);return;
  }
  if(a==='day'){selectedDay=id;slot=0;calendar();return}
  if(a==='slot'){slot=+id;calendar();return}
  if(a==='logout'){await call('logout');reset();login();return}
  if(a==='staff'||a==='member')mode=a;
  if(a==='invite'){
   const {code}=await call('invite',{customer:+id});
   $('issued').innerHTML='<label>Single-use code for #'+h(id)+' · valid 15 minutes<input readonly value="'+h(code)+'"></label><small>Share only with the verified household.</small>';return;
  }
  if(a==='cancel'){
   const late=data.bookings.find(v=>v.id===id).start-data.now<43200;
   if(!confirm(late?'Cancel within 12 hours? These hours will not be restored.':'Cancel this visit and restore your Open Lab time?'))return;
   await call('cancel',{id,forfeit:late});
  }
  if(['checked_in','staff_cancel','no_show'].includes(a)){
   if(a!=='checked_in'&&!confirm(a==='staff_cancel'?'Cancel and restore the hours for this session?':'Mark this student absent and keep the time charged?'))return;
   await call('attendance',{id,state:a});
  }
  await refresh();return ['cancel','staff_cancel','checked_in','no_show'].includes(a)?'Reservation updated.':'';
 });
});
if(!manual)initMember();else if(token)work(refresh);else login();
