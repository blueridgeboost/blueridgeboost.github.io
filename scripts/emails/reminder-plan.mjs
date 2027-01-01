// All calendar dates are Charlottesville dates. Date arithmetic is on ISO date labels,
// so a daylight saving change cannot move a visit into another reminder window.
import {activeOrder, campReminder, enrollmentReminder, reminderRecipients, weeklyRegistration} from './parent-reminders.mjs';
import {office} from './reminder-api.mjs';

const campCategories = new Set([175336115,175336884,175336882,175628338,175336881]);
const excluded = new Set([174945554,187847609,210051576,210072501,210072502]);
const docs = {WAIVER:'Liability Waiver',Media:'Media Release',COPPA:'COPPA Consent'};
const text = v=>String(v??'').trim();
const lower = v=>text(v).toLowerCase();
const offsetDate = (date,days)=>new Date(Date.parse(date+'T12:00:00Z')+days*86400000).toISOString().slice(0,10);
const eastern = {timeZone:'America/New_York'};
export const localDay = now=>now.toLocaleDateString('sv-SE',eastern);
export const visitDay = now=>offsetDate(localDay(now),2);
const attr = (p,name)=>p.attributes?.find(a=>lower(a.name)===name)?.value;
const option = (item,name)=>text(item.selectedOptions?.find(o=>lower(o.name)===name)?.value);

function iso(value) {
    let parts = text(value).match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!parts) {
        const m = text(value).match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
        if (m) parts = [m[0],m[3],m[1],m[2]];
    }
    if (!parts) return;
    const date = [parts[1],parts[2].padStart(2,'0'),parts[3].padStart(2,'0')].join('-');
    if (Number.isFinite(Date.parse(date)) && offsetDate(date,0)===date) return date;
}

export function campDate(p) {
    const sku = text(p.sku).match(/\b(\d{4}-\d{1,2}-\d{1,2})\b/)?.[1];
    const label = text(p.name).match(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2})(?:\s*[–-]\s*(?:(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+)?\d{1,2})?,?\s+(\d{4})\b/i);
    const named = label && iso(label[3]+'-'+(1+'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(lower(label[1]).slice(0,3)))+'-'+label[2]);
    return iso(attr(p,'start date')) || iso(attr(p,'date')) || iso(sku) || named || undefined;
}

export function catalog(products, categories) {
    const excludedIds = new Set(excluded);
    const weeklyIds = new Set([175336884]);
    for (const c of categories) {
        if (/\bwro\b|world robot olympiad|gift cards?|camp packs?|extended care|memberships?/i.test(c.name)) excludedIds.add(c.id);
        if (/boot\s?camps?|advanced stem camps?|summer (break|camps?)/i.test(c.name)) weeklyIds.add(c.id);
    }
    const eligible = new Map();
    for (const p of products) {
        const ids = [...(p.categoryIds || []),p.defaultCategoryId];
        if (!p.enabled || ids.some(id=>excludedIds.has(id)) || p.isGiftCard ||
            /\bgift\s*card|\bwro\b|\bcamp pack\b|^extended care\b/i.test(p.name+' '+p.sku)) continue;
        const isCamp = ids.some(id=>campCategories.has(id) || weeklyIds.has(id)) || /^ODC-/i.test(p.sku);
        const start = isCamp ? campDate(p) : undefined;
        const boot = /boot[ -]?camp/i.test(p.name+' '+p.sku) || p.options?.some(o=>o.name==='Session' && o.choices?.some(c=>/week\s*[12]/i.test(c.text)));
        const kind = boot?'bootcamp':ids.includes(175336115)||/^ODC-/i.test(p.sku)?'day':
            ids.some(id=>weeklyIds.has(id)) || attr(p,'start date')?'summer':'day';
        eligible.set(p.id,{p,isCamp,start,kind});
    }
    return eligible;
}

export function dueProducts(products,now) {
    const target = visitDay(now);
    return [...products.values()].filter(({start,kind})=>
        start===target || (kind==='bootcamp' && start===offsetDate(target,-7))).map(({p})=>p.id);
}

export function formIndex(data,now) {
    const index = {STUDENT:new Set()};
    const oldest = offsetDate(localDay(now),-365);
    for (const [key,rows] of Object.entries(data)) {
        if (key!=='STUDENT') index[key]=new Map();
        for (const row of rows) {
            if (row.status!=='ACTIVE' || !row.answers) continue;
            const answers = Object.fromEntries(Object.values(row.answers).map(q=>[q.name,q.answer]));
            if (key==='STUDENT') {
                if (text(answers.orderId)) index.STUDENT.add(lower(answers.orderId));
                continue;
            }
            const day = text(row.created_at).slice(0,10);
            const email = lower(answers.parentEmail || answers.email7);
            // A guardian name alone is not enough to infer a signature. A media response
            // without a signature still counts as a response, never as permission.
            if (!email || !iso(day) || day<oldest || day>localDay(now) ||
                (key!=='Media' && !text(answers.signature4))) continue;
            if (!index[key].has(email) || index[key].get(email)<day) index[key].set(email,day);
        }
    }
    return index;
}

function formData(order,items,cfg,index) {
    const email = lower(order.email);
    const seats = items.flatMap(item=>Array(item.quantity).fill(item.name));
    const studentDone = [order.id,order.vendorOrderNumber,order.orderNumber].some(id=>id!=null&&index.STUDENT.has(lower(id)));
    const url = (key,fields)=>'https://form.jotform.com/'+cfg.forms[key]+'?'+new URLSearchParams(fields);
    const studentUrl = studentDone?undefined:url('STUDENT',{
        orderId:order.id, parentEmail:email, parentName:order.billingPerson?.name||'',
        parentPhone:order.billingPerson?.phone||'',
        ...Object.fromEntries(seats.slice(0,8).map((name,i)=>['product'+(i+1),name])),
    });
    const forms = Object.entries(docs).map(([key,label])=>{
        const day = index[key].get(email);
        return {label,signed:!!day,signedAt:day,url:day?undefined:url(key,{[key==='WAIVER'?'email7':'parentEmail']:email})};
    });
    return {studentUrl,docs:forms,seats};
}

function visit({p,start,kind},item) {
    if (!start) return;
    const result = weeklyRegistration(p,item,start,kind==='bootcamp');
    result.kind=kind;
    if (kind==='day') {
        const period = text(p.sku).match(/^SB27-(AM|PM)-/)?.[1];
        result.sessionLabel = option(item,'length') || period || result.sessionLabel;
        result.weekLabel = '';
    }
    if (/^no extended care$/i.test(result.care)) result.care='';
    return result;
}

export function plan({orders,products,cfg,index,now,from,claimed}) {
    const messages=[];
    const target=visitDay(now);
    const hour=Number(now.toLocaleTimeString('en-GB',{...eastern,hour:'2-digit',hourCycle:'h23'}));
    const today = localDay(now);
    const seen = new Set();
    for (const order of orders) {
        if (!order.id || seen.has(order.id) || order.paymentStatus!=='PAID' || !activeOrder(order) ||
            ['DELIVERED','CUSTOM_FULFILLMENT_STATUS_2','RETURNED','WILL_NOT_DELIVER'].includes(order.fulfillmentStatus) ||
            order.refundedAmount>0 || order.testOrder || order.isTest) continue;
        seen.add(order.id);
        const email=lower(order.email);
        if (!/^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(email)) continue;
        const items = (order.items||[]).filter(i=>products.has(i.productId) && Number.isInteger(i.quantity) && i.quantity>0);
        if (!items.length) continue;
        const dates=items.map(i=>visit(products.get(i.productId),i));
        if (dates.every(d=>d && d.startDate<today)) continue;
        const enrollment = 'enrollment/'+order.id;
        const reminder = 'visit/'+order.id+'/'+target;
        const created=Number(order.createTimestamp)*1000 || Date.parse(order.createDate);
        const newOrder=created>=from && created<=+now && !claimed(enrollment);
        const due=dates.filter(d=>d?.startDate===target);
        // If this is already the two-day window, send a single combined message.
        const sendVisit = due.length && !claimed(reminder) && (newOrder || (hour>=8 && hour<=20));
        if (!newOrder && !sendVisit) continue;
        const forms = formData(order,items,cfg,index);
        const claims = newOrder?[enrollment]:[];
        let content;
        if (sendVisit) {
            claims.push(reminder);
            const [first,...additional] = due;
            content=campReminder({...first,additional,forms});
        } else {
            content=enrollmentReminder({parentName:order.billingPerson?.name,orderId:order.id,...forms});
        }
        messages.push({claims, message:{
            from_email:office,from_name:'Blue Ridge Boost', ...reminderRecipients(email),
            track_clicks:false,track_opens:false, ...content,
        }});
    }
    return messages;
}
