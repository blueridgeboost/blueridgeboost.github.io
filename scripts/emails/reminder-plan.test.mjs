import test from 'node:test';
import assert from 'node:assert/strict';
import {catalog, dueProducts, formIndex, plan, visitDay, campDate} from './reminder-plan.mjs';
import {ledger,deliver,live} from './run-reminders.mjs';
import {office} from './reminder-api.mjs';

const now = new Date('2027-03-12T14:00:00Z');
const cfg = {forms:{STUDENT:123, WAIVER:456, Media:789,COPPA:987}};
const email = 'family@example.org';
const product = {id:101,name:'Design Day',enabled:true,categoryIds:[175336115],attributes:[{name:'Date',value:'2027-03-14'}]};
const item = {name:product.name,productId:101,quantity:1,selectedOptions:[{name:'Length',value:'AM Half-Day'},{name:'Extended Care',value:'Before Care'}]};
const order = {id:'ORDER-1',email,createTimestamp:+now/1000-400,items:[item],paymentStatus:'PAID',fulfillmentStatus:'AWAITING_PROCESSING'};
const old = {...order,createTimestamp:+now/1000-80*86400};
const blank = {STUDENT:[],WAIVER:[],Media:[],COPPA:[]};
const sub = (fields,days=1,status='ACTIVE')=>({status,created_at:new Date(+now-days*86400000).toISOString().slice(0,10)+' 12:00:00',
    answers:Object.entries(fields).map(([name,answer])=>({name,answer}))});
const complete = {STUDENT:[sub({orderId:'order-1'})],WAIVER:[sub({email7:' FAMILY@EXAMPLE.ORG ',signature4:'signed'})],
    Media:[sub({parentEmail:email})],COPPA:[sub({parentEmail:email,signature4:'signed'})]};
function run({orders=[order],at=now,forms=blank,products=[product],state=ledger('fake',now)}={}) {
    return plan({orders,products:catalog(products,[]),cfg,index:formIndex(forms,at),now:at,from:+at-7*86400000,claimed:state.claimed});
}
const before = new Date('2027-03-11T14:00:00Z');
test('Only an enabled first attempt on the production schedule or manual dispatch can send',()=>{
    const scheduled={GITHUB_REPOSITORY:'blueridgeboost/blueridgeboost.github.io',GITHUB_REF:'refs/heads/master',
        DRY_RUN:'false',GITHUB_RUN_ATTEMPT:'1',GITHUB_EVENT_NAME:'schedule'};
    assert.equal(live(scheduled),true);
    assert.equal(live({...scheduled,GITHUB_EVENT_NAME:'workflow_dispatch'}),true);
    for(const change of [{DRY_RUN:'true'},{DRY_RUN:undefined},{GITHUB_RUN_ATTEMPT:'2'},
        {GITHUB_EVENT_NAME:'push'},{GITHUB_REF:'refs/heads/development'},{GITHUB_REPOSITORY:'fork/example'}]) {
        assert.equal(live({...scheduled,...change}),false);
    }
});
test('Two calendar days in Charlottesville across daylight saving and midnight',()=>{
    assert.equal(visitDay(new Date('2027-03-14T04:45:00Z')),'2027-03-15');
    assert.equal(visitDay(new Date('2027-11-07T03:45:00Z')),'2027-11-08');
    assert.equal(visitDay(now),'2027-03-14');
    assert.equal(campDate({...product,attributes:[{name:'Date',value:'3/14/2027'}]}),'2027-03-14');
    assert.equal(campDate({sku:'ODC-2027-03-14'}),'2027-03-14');
    assert.equal(campDate({name:'Camp March 14, 2027'}),'2027-03-14');
    assert.equal(campDate({sku:'ODC-2027-02-30'}),undefined);
});
test('New enrollment gets one checklist, with no visit or launch backfill',()=>{
    const [r]=run({at:before,orders:[{...order,createTimestamp:+before/1000-60}]});
    assert.match(r.message.subject,/Enrollment checklist/);
    assert.equal((r.message.html.match(/form.jotform.com/g)||[]).length,4);
    assert.match(r.message.html,/456\?email7=family%40example.org/);
    assert.deepEqual(r.message.to,[{email,type:'to'},{email:office,type:'cc'}]);
    assert.equal(run({at:before,orders:[old]}).length,0);
});
test('One two-day reminder combines enrollment, camp details and outstanding forms',()=>{
    const rows=run({orders:[order,order],forms:{...complete,STUDENT:[],COPPA:[]}});
    assert.equal(rows.length,1);
    assert.equal(rows[0].claims.length,2);
    const m=rows[0].message;
    assert.match(m.subject,/Camp reminder/);
    assert.match(m.html,/9:00 AM/);
    assert.match(m.html,/Before Care/);
    assert.match(m.html,/student information/);
    assert.match(m.html,/Review COPPA/);
    assert.doesNotMatch(m.html,/Liability|Media Release/);
    assert.deepEqual(m.to,[{email,type:'to'},{email:office,type:'cc'}]);
});
test('No student request or signing links when all forms are on file',()=>{
    const [{message}]=run({orders:[old],forms:complete});
    assert.doesNotMatch(message.html,/form.jotform.com|Before you arrive/);
    assert.match(message.html,/Door 5/);
    const [fresh]=run({products:[{...product,categoryIds:[210068751]}],forms:complete});
    assert.doesNotMatch(fresh.message.html,/form.jotform.com/);
    assert.match(fresh.message.html,/Already on file/);
});
test('Expired, deleted, unrelated, and unsigned responses do not clear a checklist',()=>{
    const [{message}]=run({forms:{STUDENT:[sub({orderId:order.id},1,'DELETED')],WAIVER:[sub({email7:email,signature4:'s'},366)],
        Media:[sub({parentEmail:'other@example.org'})],COPPA:[sub({parentEmail:email})]}});
    assert.equal((message.html.match(/form.jotform.com/g)||[]).length,4);
});
test('No payment, cancelled, refunded, completed, excluded products and blank addresses are skipped',()=>{
    for (const fields of [{paymentStatus:'AWAITING_PAYMENT'},{paymentStatus:'REFUNDED'},{refundedAmount:10},
        {fulfillmentStatus:'CANCELLED'},{fulfillmentStatus:'CUSTOM_FULFILLMENT_STATUS_2'},{email:''},{email:'a@b.com,c@d.com'}]) {
        assert.equal(run({orders:[{...order,...fields}]}).length,0);
    }
    for (const id of [187847609,174945554,210072501,210072502,210051576]) {
        assert.equal(run({products:[{...product,categoryIds:[id]}]}).length,0);
    }
});
test('An original checklist does not block a later visit. A rerun sends neither twice.',()=>{
    const state=ledger('fake',before);
    const early={...order,createTimestamp:+before/1000-60};
    const [initial]=run({at:before,orders:[early],state});
    state.reserve(initial.claims);
    assert.equal(run({at:before,orders:[early],state}).length,0);
    const restored=ledger('fake',now,JSON.parse(JSON.stringify(state.snapshot())));
    const [visit]=run({orders:[early],state:restored});
    assert.match(visit.message.subject,/Camp reminder/);
    restored.reserve(visit.claims);
    assert.equal(run({state:restored}).length,0);
    assert.throws(()=>restored.reserve(visit.claims));
    assert.doesNotMatch(JSON.stringify(restored.snapshot()),/ORDER-1|example.org|Design Day|jotform/);
    assert.throws(()=>ledger('fake',now,{...restored.snapshot(),records:{}}));
    assert.throws(()=>ledger('wrong',now,restored.snapshot()));
});
test('Two camp dates on the same order each receive a single timely visit, with updated forms',()=>{
    const extra={...product,id:102,sku:'ODC-2027-03-15',name:'Engineering',attributes:[]};
    const products=[product,extra];
    const orders=[{...old,items:[item,{...item,productId:102,name:'Engineering'}]}];
    const state=ledger('fake',now);
    const [first]=run({orders,products,state});
    state.reserve(first.claims);
    const [second]=run({orders,products,state,forms:complete,at:new Date(+now+86400000)});
    assert.match(first.message.subject,/Design Day/);
    assert.match(second.message.subject,/Engineering/);
    assert.doesNotMatch(second.message.html,/form.jotform.com/);
});
test('Two sessions on one order and day have one message, one form and both session times',()=>{
    const second={...item,selectedOptions:[{name:'Length',value:'PM Half-Day'}]};
    const rows=run({orders:[{...old,items:[item,second]}]});
    assert.equal(rows.length,1);
    assert.equal(rows[0].message.html.match(/Complete student information/g).length,1);
    assert.match(rows[0].message.html,/9:00 AM/);
    assert.match(rows[0].message.html,/1:00 PM/);
});
test('A summer week spanning two months starts on the first listed day',()=>{
    assert.equal(campDate({name:'June 28–July 2, 2027 · AM · Coding'}),'2027-06-28');
});
test('Weekly camps and bootcamp second-week participants use their actual start',()=>{
    const camps=[{...product,categoryIds:[175336884],attributes:[{name:'Start Date',value:'2027-03-07'}],name:'STEM Bootcamp'}];
    assert.deepEqual(dueProducts(catalog(camps,[]),now),[101]);
    const orders=[{...old,items:[{...item,selectedOptions:[{name:'Session',value:'Full-Day Week2'}]}]}];
    assert.match(run({products:camps,orders})[0].message.html,/March 14/);
    assert.equal(run({products:camps,orders:[old]}).length,0);
    const summer=[{...product,categoryIds:[175336884],attributes:[{name:'Start Date',value:'2027-03-14'}]}];
    assert.match(run({products:summer,orders:[old]})[0].message.html,/9:00 AM/);
});
test('Delivery verifies both the parent and CC. Rejection, transport failure or a missing CC fails the batch',async()=>{
    const [{message}]=run();
    await deliver([message],async m=>m.to.map(({email})=>({email,status:'queued'})));
    for (const send of [async()=>[{email,status:'sent'}],async()=>[{email,status:'sent'},{email:office,status:'rejected'}],async()=>{throw Error('network');}]) {
        await assert.rejects(deliver([message],send));
    }
});


test('Spring Break uses the one-day student form and sends one combined AM/PM visit reminder',()=>{
    const products=['AM','PM'].map((period,i)=>({
        id:120+i,enabled:true,categoryIds:[175628338],sku:'SB27-'+period+'-TEST',
        name:'April 5–9, 2027 · '+period+' · Activity '+(i+1)
    }));
    const items=products.map(p=>({productId:p.id,name:p.name,quantity:1,
        selectedOptions:[{name:'Age group',value:'6–9'}]}));
    const enrollment=run({orders:[{...order,items}],products});
    assert.equal(enrollment.length,1);
    const html=enrollment[0].message.html;
    assert.equal((html.match(/form.jotform.com\/123\?/g)||[]).length,1);
    assert.match(html,/product1=/);
    assert.match(html,/product2=/);
    assert.match(html,/Same student for every seat/);
    const visits=run({at:new Date('2027-04-03T14:00:00Z'),orders:[{...old,items}],products});
    assert.equal(visits.length,1);
    assert.match(visits[0].message.html,/Morning · 9:00 AM – noon/);
    assert.match(visits[0].message.html,/Afternoon · 1:00 PM – 4:00 PM/);
    assert.equal(run({at:new Date('2027-04-03T14:00:00Z'),orders:[{...old,items}],
        products:products.map(p=>({...p,enabled:false}))}).length,0);
});
