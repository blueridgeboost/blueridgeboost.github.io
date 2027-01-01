import test from 'node:test';
import assert from 'node:assert/strict';
import {
    campReminder, studentReminder, enrollmentReminder, activeOrder, nextCampStart, weeklyRegistration, reminderRecipients,
} from './parent-reminders.mjs';

const event={campName:'Robotics & Coding',childName:'Finn',startDate:'2027-06-07'};
const example={id:'ABC',items:[{productId:1,quantity:2,selectedOptions:[{name:'Length',value:'AM Half-Day (9:00 AM - 12:00 PM)'},{name:'Extended Care',value:'Before Care (8:00 AM - 9:00 AM)'}]}]};
const form='https://form.jotform.com/123?orderId=ABC&product1=Camp';
const entry={...event,productId:1,order:example,url:form};

test('Each family gets its own reminder with a visible office CC', () => {
    for (const email of ['first@example.org', 'second@example.org']) {
        assert.deepEqual(reminderRecipients(email), {
            to: [{email, type: 'to'}, {email: 'office@blueridgeboost.com', type: 'cc'}],
            preserve_recipients: true,
        });
    }
});

test('Office summaries and internal previews do not get a duplicate copy', () => {
    assert.deepEqual(reminderRecipients(' Office@BlueRidgeBoost.com '), {
        to: [{email: 'Office@BlueRidgeBoost.com', type: 'to'}],
    });
    assert.deepEqual(reminderRecipients('staff@example.org', {internal: true}), {
        to: [{email: 'staff@example.org', type: 'to'}],
    });
});

test('Empty or combined parent addresses never produce a shared reminder', () => {
    for (const email of [undefined, ' ', 'a@example.org,b@example.org', 'a@example.org;b@example.org', 'a@example.org\r\nCc: b@example.org']) {
        assert.throws(() => reminderRecipients(email), /one recipient/);
    }
});

test('Summer AM and PM products show their session times and booked care in one reminder',()=>{
    const care = 'Before + after care (8–9 AM and 4–5:30 PM)';
    const morning=weeklyRegistration({name:'Minecraft',sku:'SU27-W01-AM-MC'},
        {selectedOptions:[{name:'Extended care',value:care}]},'2027-06-01');
    const afternoon=weeklyRegistration({name:'Robotics',sku:'SU27-W01-PM-LEGO'}, {},'2027-06-01');
    const {html}=campReminder({...morning, additional:[afternoon]});
    assert.match(html,/Morning · 9:00 AM – noon/);
    assert.match(html,/Afternoon · 1:00 PM – 4:00 PM/);
    assert.ok(html.includes(care));
});
test('Summer time, food, location and privacy',()=>{
    for (const [label,hours,food] of [
        ['AM','9:00 AM – noon','one snack'],['PM','1:00 PM – 4:00 PM','one snack'],
        ['Full-Day','9:00 AM – 4:00 PM','lunch and two snacks'],
    ]) {
        const {html,subject}=campReminder({...event,sessionLabel:label});
        assert.ok(html.includes(hours)&&html.includes(food)&&html.includes('Door 5'));
        assert.match(html,/Monday, June 7, 2027/);
        assert.doesNotMatch(subject,/Finn/);
        if(label!=='Full-Day')assert.doesNotMatch(html,/lunch/i);
        assert.doesNotMatch(html,/5:00 PM|undefined|placeholder/);
    }
});
test('Explicit times override defaults and unrecognized sessions never acquire an invented time',()=>{
    const explicit=campReminder({...event,sessionLabel:'AM (9:15 AM – noon)'});
    assert.match(explicit.html,/9:15 AM/);assert.doesNotMatch(explicit.html,/9:00 AM/);
    const missing=campReminder({...event,sessionLabel:'',childName:''});
    assert.match(missing.html,/Check your registration/);
    assert.doesNotMatch(missing.html,/9:00 AM|undefined/);
});
test('Next enabled summer date is season-independent and old listings are not sent',()=>{
    const camp=(value,enabled=true)=>({enabled,attributes:[{name:'Start Date',value}]});
    const rows=[camp('2026-07-06'),camp('2027-05-31',false),camp('2027-06-14'),camp('bad'),camp('2027-06-07')];
    assert.equal(nextCampStart(rows,'2026-12-21'),'2027-06-07');
    assert.equal(nextCampStart(rows,'2027-06-14'),undefined);
    assert.equal(nextCampStart([]),undefined);
});
test('Bootcamp week two and two-week options retain the selected dates',()=>{
    const boot=label=>weeklyRegistration({name:'Design'},{selectedOptions:[{name:'Session',value:label}]},event.startDate,true);
    const week2=boot('Full-Day Week2 (June 14–18)');
    assert.equal(week2.startDate,'2027-06-14');
    assert.match(campReminder(week2).html,/June 14–18/);
    assert.match(campReminder(boot('PM (June 7–18)')).html,/12:30 PM – 5:00 PM/);
});
test('One form link per order, all affected camps, correct day-camp hours and extended care',()=>{
    const second={...entry,productId:2,campName:'Design Studio',startDate:'2027-06-08'};
    const msg=studentReminder('Taylor',[entry,second,entry]);
    assert.equal(msg.html.match(/https:\/\/form.jotform.com/g).length,1);
    assert.match(msg.html,/orderId=ABC&#38;product1=Camp/);
    assert.match(msg.html,/Design Studio/);
    assert.match(msg.html,/9:00 AM - 12:00 PM/);
    assert.match(msg.html,/Before Care/);
    assert.match(msg.html,/one snack/);
    assert.match(msg.html,/backup contact/);
    assert.match(msg.html,/Same student for every seat/);
    const two=studentReminder('Taylor',[entry,{...second,order:{id:'XYZ'},url:form+'2'}]);
    assert.equal(two.html.match(/https:\/\/form.jotform.com/g).length,2);
    assert.match(two.subject,/2 camp orders/);
});
test('Only missing forms have an action link, with no signed-document links',()=>{
    const input={parentName:'Taylor',seats:['Design','Design'],orderId:'AB',studentUrl:form};
    const docs=[{signed:true,signedAt:new Date('2026-12-15T19:00:00Z'),label:'Liability Waiver',url:form+'signed'},
        {signed:false,label:'Media Release',url:form+'review'}];
    const {html}=enrollmentReminder({...input,docs});
    assert.match(html,/Already on file/);assert.match(html,/Review Media Release/);
    assert.doesNotMatch(html,/Campsigned/);assert.match(html,/Campreview/);
    assert.match(html,/Design × 2/);
    assert.doesNotMatch(enrollmentReminder({...input,docs:[docs[0]]}).html,/Forms to review/);
    assert.doesNotMatch(enrollmentReminder({...input,docs:[docs[1]]}).html,/Already on file/);
});
test('Untrusted text is escaped and subjects cannot contain extra headers',()=>{
    const out=campReminder({...event,childName:'<img onerror=x>',campName:'<script>\nTest'});
    assert.doesNotMatch(out.html,/<script>|<img/);assert.doesNotMatch(out.subject,/\n/);
    assert.doesNotMatch(studentReminder('<script>',[entry]).html,/<script>/);
});
test('Canceled or refunded orders are excluded',()=>{
    for(const state of ['REFUNDED','CANCELLED','CANCELED']) assert.equal(activeOrder({paymentStatus:state}),false);
    assert.equal(activeOrder({fulfillmentStatus:'CANCELLED'}),false);
    assert.equal(activeOrder({paymentStatus:'PAID'}),true);
});
