import assert from "node:assert/strict";
import {prepareCart} from "../../src/assets/js/spring-checkout.js";
import {productDrafts, registrationLines, weeklyPrice} from "../../src/assets/js/spring-cart.js";
import week from "../../workers/stripe-lab/spring-week.json" with {type:"json"};
import {springDiscount} from "../../workers/stripe-lab/spring-discount.mjs";
import worker from "../../workers/stripe-lab/index.mjs";

const products = productDrafts(week);
const am = week.sessions.filter(s => s.period === "am");
const pm = week.sessions.filter(s => s.period === "pm");
const base = {schedule:"full",age:"6–9",am:"lego",pm:"roblox"};
const line = ({id,options,quantity}) => {
  const s = week.sessions.find(s => s.id === id);
  const draft = products.find(p => p.sku === s.sku);
  for(const {name,choices} of draft.options) assert(choices.some(c=>c.text===options[name]));
  return {productId:id,sku:s.sku,amount:quantity,price:374.99,
    selectedOptions:Object.entries(options).map(([name,value])=>({name,value}))};
};
function payload(choices, tier, native=false) {
  const items = choices.flatMap(c=>registrationLines(week,c)).map(line);
  const prior = native ? weeklyPrice(week,"am",tier?.key).savings : 0;
  for(const i of items) i.discounts={total:i.amount*prior/100};
  return {storeId:week.store,cart:{items,customerId:tier?345:null,customerGroupId:tier?.groupId,
    discount:prior*items.length/100,membershipBasedDiscount:prior*items.length/100}};
}
let cases=0;
for (const age of ["6–9","9–12"]) {
  const choices = [];
  for (const a of am.filter(s=>s.ages.includes(age))) {
    choices.push({age,am:a.key,schedule:"am"});
    for(const p of pm) choices.push({age,am:a.key,pm:p.key,schedule:"full"});
  }
  for (const p of pm) choices.push({age,pm:p.key,schedule:"pm"});
  for (const c of choices) for (const tier of [null,...week.tiers]) for(const native of [true,false]) {
    const body=payload([c],tier,native);
    const [discount]=springDiscount(body);
    const total=body.cart.items.length*week.half-Math.round(body.cart.discount*100)-Math.round((discount?.value??0)*100);
    assert.equal(total,weeklyPrice(week,c.schedule,tier?.key).total);
    cases++;
  }
}
console.log(cases,"Ecwid callback combinations passed, including pre-applied native loyalty");
const pair=payload([base],null);
const halves=payload([{...base,schedule:"am"},{...base,schedule:"pm"}],null);
assert.deepEqual(springDiscount(halves),[]);
const discountValue = body => springDiscount(body)[0]?.value;
assert.equal(discountValue(pair),249.99);
const stocked=structuredClone(pair);
for (const i of stocked.cart.items) i.quantity=week.sessions.find(s=>s.id===i.productId).capacity;
assert.equal(discountValue(stocked),249.99);
for (const i of stocked.cart.items) delete i.amount;
assert.deepEqual(springDiscount(stocked),[]);
const multi=structuredClone(pair);
for (const i of multi.cart.items) i.amount=2;
assert.equal(discountValue(multi),499.98);
for(const change of [
  b=>b.storeId=0,b=>b.cart.items.pop(),b=>b.cart.items[0].sku="unrelated",
  b=>b.cart.items[0].amount=2,b=>b.cart.items[1].price=299,b=>b.cart.couponDiscount=1,
  b=>b.cart.items[0].selectedOptions[0].value="9–12",
  b=>b.cart.items[0].selectedOptions[1].value="Half day",
  b=>b.cart.items[0].selectedOptions[1].value="Full day with Sphero Maze Runners",
  b=>b.cart.items[0].selectedOptions[0].priceModifier=4
]){const b=structuredClone(pair);change(b);assert.deepEqual(springDiscount(b),[])}
const guest=payload([base],week.tiers[2]);guest.cart.customerId=null;
assert.equal(discountValue(guest),249.99);
const env={DISCOUNT_PATH:"fixture".repeat(6),ECWID_TOKEN:"fixture",ECWID_STORE_ID:String(week.store),WRITE_CREDITS:"yes"};
const send=async(flag,body)=> (await worker.fetch(new Request("https://example.test/discount/"+env.DISCOUNT_PATH,
  {method:"POST",body:JSON.stringify(body)}),{...env,SPRING_2027:flag})).json();
assert.deepEqual((await send("no",pair)).discounts,[]);
assert.equal((await send("yes",pair)).discounts[0].value,249.99);
console.log("Checkout switch, age and reciprocal pairing, sibling quantities and discount exclusions passed");

function mockCart({reject,price=499.99}={}){
  const items=[];
  return {items,get(done){done(structuredClone({items,total:price}))},
    addProduct({id,options,quantity,callback}){
      if(id===reject)return callback(false);
      items.push({product:{id},options,quantity});callback(true);
    },
    removeProduct(i,done){items.splice(i,1);done(true)}};
}
const api=mockCart();
await prepareCart(api,week,[base],"");
await prepareCart(api,week,[base],"");
assert.equal(api.items.length,2);
const same=mockCart({price:849.98});
await prepareCart(same,week,[base,base],"tier3");
assert.deepEqual(same.items.map(i=>i.quantity),[2,2]);
const other=mockCart();other.items.push({product:{id:999},quantity:1,options:{}});
await assert.rejects(prepareCart(other,week,[base],""),/already/);
assert.equal(other.items[0].product.id,999);
for(const failed of [mockCart({reject:pm[1].id}),mockCart({price:749.98})]){
  await assert.rejects(prepareCart(failed,week,[base],""));
  assert.equal(failed.items.length,0);
}
console.log("Cart handoff, retry, pre-existing items, sold-out PM and price mismatch rollback passed");
