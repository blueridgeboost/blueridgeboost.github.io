// Shared, side-effect-free parent emails. Each message is for one family.
const officeEmail = 'office@blueridgeboost.com';

export function reminderRecipients(address, {internal = false} = {}) {
    const email = String(address ?? '').trim();
    if (!email || /[,;\r\n]/.test(email)) {
        throw new Error('A reminder needs one recipient address');
    }
    const to = [{email, type: 'to'}];
    if (internal || email.toLowerCase() === officeEmail) return {to};
    to.push({email: officeEmail, type: 'cc'});
    return {to, preserve_recipients: true};
}

const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const esc = value => clean(value).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const link = (label, url) => `<a style="color:#1749ad;font-weight:600" href="${esc(url)}">${esc(label)}</a>`;
const cta = (label, url) => `<a style="background:#2355c6;border-radius:8px;color:#fff;display:inline-block;font-weight:bold;padding:12px 18px;text-decoration:none" href="${esc(url)}">${esc(label)} &rarr;</a>`;
const card = body => `<div style="background:#f2f6fc;border:1px solid #dce6f3;border-radius:10px;margin:18px 0;padding:18px">${body}</div>`;
const h2 = heading => `<h2 style="font-size:18px;color:#132745;margin:22px 0 6px">${esc(heading)}</h2>`;
const dateLabel = value => {
    if (!value) return '';
    const dt = value instanceof Date ? value : new Date(value + 'T12:00:00Z');
    if (!Number.isFinite(dt.getTime())) return '';
    return dt.toLocaleDateString('en-US', {timeZone: 'America/New_York', weekday:'long', month:'long', day:'numeric', year:'numeric'});
};
const greeting = name => `<p>Hi ${esc(name) || 'there'},</p>`;
const arrival = `<strong>Check in at Door 5</strong><br>2171 Ivy Road, Charlottesville, VA 22903<br>${link('See the entrance guide','https://blueridgeboost.com/arrival-doors/')}`;
const formHelp = 'Check your contact details, add a backup contact and enter the student name for each seat. Include any allergies on the form.';
const sameStudent = 'If one student is attending everything, select “Same student for every seat on this order” and enter their name once.';
const sender = 'Blue Ridge Boost';
function message(subject, heading, content, contact='office@blueridgeboost.com') {
    const html = `<div style="background:#f2f6fa;padding:18px 8px">
      <div style="max-width:600px;margin:auto;background:#fff;border-radius:12px;font:16px/1.55 Arial,sans-serif;color:#203652">
        <div style="border-radius:12px 12px 0 0;background:#152947;padding:18px 24px;border-bottom:4px solid #f6c07b">
          <strong style="color:#fff;font-size:20px">${sender}</strong>
        </div>
        <div style="padding:22px 24px">
          <h1 style="color:#132745;font-size:24px;line-height:1.24;margin:0 0 16px">${esc(heading)}</h1>
          ${content}
          <p style="border-top:1px solid #dce6f3;padding-top:16px;font-size:15px">Questions? ${link(contact,'mailto:'+contact)}<br>${link('(434) 260-0636','tel:+14342600636')}</p>
          <p style="margin:16px 0 0">Thank you,<br>${sender}</p>
        </div>
      </div>
    </div>`;
    return {subject:clean(subject),html};
}

const campHours = {am:'9:00 AM – noon',pm:'1:00 PM – 4:00 PM',full:'9:00 AM – 4:00 PM'};
const times = {
    summer: campHours,
    bootcamp: {am:'8:30 AM – 1:00 PM',pm:'12:30 PM – 5:00 PM',full:'8:30 AM – 5:00 PM'},
    day: campHours,
};
function sessionDetails(label,kind) {
    const value = clean(label);
    const mode = /^(am\b|morning)/i.test(value) ? 'am' :
        /^(pm\b|afternoon)/i.test(value) ? 'pm' : /^full[ –-]?day\b/i.test(value) ? 'full' : '';
    const name = {am:'Morning',pm:'Afternoon',full:'Full day'}[mode];
    // Keep times in the actual order if specified. Never infer a length for an unfamiliar option.
    const explicit = /\d(?::\d\d)?\s*(am|pm)\b|\d:\d\d|noon/i.test(value);
    const hours = mode && !explicit ? name + ' · ' + times[kind][mode] : value;
    const food = kind==='bootcamp' ? 'a packed lunch and one or two snacks' :
        mode==='full' ? 'a packed lunch and two snacks' : mode ? 'one snack' : '';
    return {hours:hours || 'Check your registration for the session time.', food};
}

function neededForms({studentUrl, docs=[], seats=[]}) {
    const pending = docs.filter(d=>!d.signed);
    if (!studentUrl && !pending.length) return '';
    return h2('Before you arrive') +
        (studentUrl ? `<p>Please complete the student information form for this order. ${formHelp}</p>
            ${seats.length>1?'<p>'+sameStudent+'</p>':''}
            ${seats.length>8?'<p>For seats beyond the first eight, contact our office so we can add the remaining students.</p>':''}
            ${cta('Complete student information',studentUrl)}` : '') +
        (pending.length ? '<p>Please review the following forms.</p>' +
            pending.map(d=>`<p>${link('Review '+d.label,d.url)}</p>`).join('') : '');
}

export function campReminder({childName,campName,sessionLabel,startDate,weekLabel,kind='summer',care='',forms,additional=[]}) {
    const {hours,food}=sessionDetails(sessionLabel,kind);
    const name=clean(childName);
    const day=dateLabel(startDate);
    const group=additional.length>0;
    const what=food && !group ? 'Pack a water bottle and '+food+'.' : 'Pack a water bottle and a snack. For a full day, pack lunch and a second snack too.';
    return message(`Camp reminder · ${group?'Blue Ridge Boost':campName}${day?' · '+day:''}`, 'Getting ready for camp', `
        <p>${group?'We’re looking forward to seeing your family at camp. Here are the sessions on your order.':
            `We’re excited to welcome ${name&&name!=='your child'?esc(name):'your camper'} to <strong>${esc(campName)}</strong>.`}</p>
        ${group?'<strong>'+esc(campName)+'</strong>':''}
        ${card(`<strong>${esc(day ? (kind==='day'?'':'Starts ')+day : 'Check your registration for the date.')}</strong><br>
            ${esc(hours)}${weekLabel?'<br>'+esc(weekLabel):''}
            ${care?'<br>Extended care · '+esc(care):''}<br><br>${arrival}`)}
        ${additional.map(item=>card('<strong>'+esc(item.campName)+'</strong><br>'+esc(day)+'<br>'+esc(sessionDetails(item.sessionLabel,item.kind).hours)+
            (item.care?'<br>Extended care · '+esc(item.care):''))).join('')}
        ${forms?neededForms(forms):''}
        ${h2('What to bring')}
        <p>${esc(what)} Comfortable clothes and indoor shoes work well. Bring any necessary medication and let staff know about allergies at check-in.</p>
        ${kind==='bootcamp'?'':'<p>If your camper plans to play games during exploration time, please bring their own gaming account.</p>'}
        <p>If the session details look wrong, please contact us before camp.</p>`, 'camps@blueridgeboost.com');
}

// One student form covers the entire order, including multiple dates or children.
export function studentReminder(parentName, entries) {
    const orders=new Map();
    for(const e of entries) {
        const key=String(e.order.id);
        if(!orders.has(key))orders.set(key,{url:e.url,visits:new Set()});
        const group=orders.get(key);
        const picks=(e.order.items || []).filter(i=>e.productId!=null && i.productId===e.productId);
        for (const item of picks.length?picks:[{}]) {
            const option=label=>item.selectedOptions?.find(o=>o.name===label)?.value;
            const session=option('Length');
            const care=option('Extended Care');
            const details=session?sessionDetails(session,'day'):null;
            group.visits.add(`<p style="margin:0 0 14px"><strong>${esc(e.campName)}</strong>
               ${e.startDate?'<br>'+esc(dateLabel(e.startDate)):''}
               ${details?'<br>'+esc(details.hours):''}
               ${care&&care!=='No Extended Care'?'<br>'+esc(care):''}
               ${details?.food?'<br>Bring a water bottle and '+esc(details.food)+'.':''}</p>`);
        }
    }
    const one=orders.size===1;
    const blocks=[...orders].map(([id,{visits,url}])=>card(`
        <div style="font-weight:bold;color:#445e7e;margin-bottom:8px">Order #${esc(id)}</div>
        ${[...visits].join('')}
        ${cta(one?'Add student information':'Complete order #'+id,url)}`));
    return message(one?'Student information needed for camp · order #'+orders.keys().next().value:'Student information needed for '+orders.size+' camp orders',
       'Who’s coming to camp?',`${greeting(parentName)}
        <p>We’re finishing the camp roster and still need your student information. Please complete ${one?'the form below':'one form for each order below'} before camp starts.</p>
        <p>${formHelp} ${entries.some(e=>(e.order.items||[]).reduce((n,v)=>n+(+v.quantity||1),0)>1)?sameStudent:''}</p>
        ${blocks.join('')}
        <p>If you already submitted the form, there’s no need to send it again. If a registration looks wrong, please contact us.</p>
        <p>${arrival}</p>`,'camps@blueridgeboost.com');
}

export function enrollmentReminder({parentName,orderId,seats,studentUrl,docs}) {
    const pending=docs.filter(d=>!d.signed);
    const signed=docs.filter(d=>d.signed);
    const names=new Map();
    for(const seat of seats)names.set(seat,(names.get(seat)||0)+1);
    const list=[...names].map(([name,n])=>esc(name)+(n>1?' × '+n:'')).join('<br>');
    const actions=pending.map(d=>`<p>${link('Review '+d.label,d.url)}</p>`).join('');
    return message('Enrollment checklist · Blue Ridge Boost order #'+orderId,'Your enrollment checklist',`
        ${greeting(parentName)}<p>Thank you for registering with Blue Ridge Boost. Please check the items below before your student’s first visit.</p>
        ${card('<strong>Order #'+esc(orderId)+'</strong>'+(list?'<br>'+list:''))}
        ${studentUrl ? `${h2('Student information')}
        <p>Please complete this order’s form once. ${formHelp}</p>
        ${seats.length>1?'<p>'+sameStudent+'</p>':''}
        ${seats.length>8?'<p>For seats beyond the first eight, contact our office so we can add the remaining students.</p>':''}
        ${cta('Complete student information',studentUrl)}` : '<p>We have your student information for this order.</p>'}
        ${pending.length?h2('Forms to review')+'<p>We’re missing the following forms. Open each link to review and complete the form.</p>'+actions:''}
        ${signed.length?h2('Already on file')+'<p>No action needed for these forms.</p>'+signed.map(d=>'<div>'+esc(d.label)+(dateLabel(d.signedAt)?' · Received '+esc(dateLabel(d.signedAt)):'')+'</div>').join(''):''}`);
}

// The manual summer sender uses the next enabled Ecwid start, including future seasons.
export function nextCampStart(camps, today = new Date().toLocaleDateString('sv-SE',{timeZone:'America/New_York'})) {
    return camps.filter(c=>c.enabled).map(c=>c.attributes?.find(a=>a.name==='Start Date')?.value)
        .filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d) && dateLabel(d) && d>today).sort()[0];
}

export function weeklyRegistration(camp,item,startDate,bootcamp=false) {
    const choice = key => clean(item.selectedOptions?.find(o=>o?.name===key)?.value);
    // Summer 2027 products use a separate SKU for each half of the day.
    const period = !bootcamp && /^SU27-W\d{2}-(AM|PM)-/.exec(camp.sku)?.[1];
    const sessionLabel = (bootcamp?choice('Session'):choice('Session Time')) || choice('Length') || period || '';
    const selectedDates = bootcamp && sessionLabel.match(/\(([^()]+)\)/)?.[1];
    const end = camp.attributes?.find(a=>/^end date$/i.test(a.name))?.value;
    // Full-day week 2 starts in the second week. Preserve the dates on the actual booking.
    if(bootcamp && /^full.day week\s*2\b/i.test(sessionLabel)){
        const next = new Date(startDate+'T12:00:00Z');
        next.setUTCDate(next.getUTCDate()+7);
        startDate=next.toISOString().slice(0,10);
    }
    return {
        kind:bootcamp?'bootcamp':'summer',campName:camp.name,
        childName:choice("Camper's Name")||choice("Child's Name"),
        startDate,sessionLabel,
        weekLabel:selectedDates&&!/\d:\d\d/.test(selectedDates)?selectedDates:
            !bootcamp && end>startDate && dateLabel(end)?'Ends '+dateLabel(end):'',
        care:choice('Extended Care') || choice('Extended care'),
    };
}

export function activeOrder(order) {
    return !['CANCELLED','CANCELED','REFUNDED'].includes(order.paymentStatus) &&
        !['CANCELLED','CANCELED'].includes(order.fulfillmentStatus);
}
