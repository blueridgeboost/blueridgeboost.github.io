import assert from "node:assert/strict";
import {pricePlan} from "../../src/assets/js/camp-pricing.js";
import catalog from "../../workers/stripe-lab/summer-weeks.json" with {type:"json"};
import {summerDiscount} from "../../workers/stripe-lab/summer-discount.mjs";
import worker from "../../workers/stripe-lab/index.mjs";
import {productDrafts,registrationLines,weeklyPrice} from "../../src/assets/js/spring-cart.js";
import {summerWeek} from "../../src/assets/js/summer-week.js";
import data from "../../src/data/summer2027.json" with {type:"json"};

const html=await (await fetch("http://localhost:1313/summer-camps/")).text();
const {rates}=JSON.parse(html.match(/<script[^>]*id=["']?summer-data["']?[^>]*>([\s\S]*?)<\/script>/)[1]);
const weeks=data.map((raw,i)=>({...summerWeek(raw,i,rates),store:106136041,category:175336884}));
const products=new Map();
for (const w of weeks) {
  const entry=catalog.weeks[w.index];
  assert.equal(entry.days,w.days);
  assert.equal(entry.dates,w.dates+", 2027");
  for(const key of Object.keys(rates)) assert.deepEqual(entry[key]??catalog[key],w[key]);
  const drafts=productDrafts(w);
  w.sessions.forEach((s,j)=>{
    const expected=entry.sessions[j];
    for(const k of Object.keys(expected))assert.deepEqual(s[k],expected[k]);
    assert.ok(s.id && s.capacity && s.sku && !drafts[j].enabled);
    products.set(s.id,drafts[j]);
  });
}
assert.equal(products.size,52);
const request=(choices,tier,native=false,amount=1)=>{
  let prior=0, total=0, gross=0;
  // Independently recompute the expected tuition from the published rates.
  const dates = full => new Set(choices.filter(([,c])=>(c.schedule==="full")===full).map(([i])=>i)).size;
  const items=choices.flatMap(([index,choice])=>{
    const week=weeks[index], loyalty=native?weeklyPrice(week,"am",tier?.key).savings:0;
    const full=choice.schedule==="full", n=dates(full), short=[0,5].includes(index);
    const regular=full?(short?39999:49999):(short?29999:37499);
    const pkg=n>=6?(full?475:355):n>=3?(full?485:365):Infinity;
    const tuition=Math.min(regular-Math.round(regular*(tier?.percent??0)/100),pkg*(short?80:100));
    total+=(tuition+({none:0,before:4900,after:9900,both:12900}[choice.care]||0))*amount;
    return registrationLines(week,choice).map(({id,options})=>{
      const product=products.get(id);
      let price=week.half;
      const selectedOptions=Object.entries(options).map(([name,value])=>{
        const option=product.options.find(o=>o.name===name).choices.find(c=>c.text===value);
        assert.ok(option);
        const priceModifier=option.priceModifier||0;
        price+=priceModifier*100;
        return {name,value,priceModifier};
      });
      gross+=price*amount;
      prior+=loyalty*amount;
      return {productId:id,sku:product.sku,amount,price:price/100,selectedOptions,discounts:{total:amount*loyalty/100}};
    });
  });
  const body={storeId:106136041,cart:{items,discount:prior/100,membershipBasedDiscount:prior/100,customerId:tier?45:null,customerGroupId:tier?.groupId}};
  const result=summerDiscount(body);
  const preview = pricePlan(choices.map(([index,choice])=>({week:weeks[index],choice})),tier?.key);
  assert.equal(preview.total*amount,total);
  assert.equal(gross-prior-Math.round((result[0]?.value||0)*100),total);
  if(result.length) assert.match(result[0].description,/^Summer Camps/);
  return body;
};
let count=0;
for(const w of weeks) for(const age of ["6–7","8–9","9–12"]){
  const am=w.sessions.filter(s=>s.period==="am"&&s.ages.includes(age));
  const pm=w.sessions.filter(s=>s.period==="pm"&&s.ages.includes(age));
  const choices=[...am.map(s=>({schedule:"am",am:s.key})),...pm.map(s=>({schedule:"pm",pm:s.key})),
     ...am.flatMap(a=>pm.map(p=>({schedule:"full",am:a.key,pm:p.key})))];
  for(const c of choices) for(const tier of [null,...rates.tiers]) for(const native of [true,false])
    for(const care of {am:["none","before"],pm:["none","after"],full:["none","before","after","both"]}[c.schedule]){
      request([[w.index,{...c,age,care}]],tier,native);count++;
    }
}
const first=[0,{schedule:"full",age:"8–9",am:"mc-am",pm:"roblox-pm",care:"both"}];
const second=[1,{schedule:"full",age:"9–12",am:"bricks-am",pm:"mc-pm",care:"after"}];
const half=[3,{schedule:"am",age:"6–7",am:"code-am",care:"before"}];
for(const tier of [null,...rates.tiers]) for(const native of [false,true])request([first,second,half],tier,native,2);
const example=request([first,second]);
assert.equal(summerDiscount(example)[0].value,449.98);
for(const mutate of [b=>b.storeId=1,b=>b.cart.items.pop(),b=>b.cart.items[0].price=1,b=>b.cart.items[0].sku="fake",
  b=>b.cart.items[0].amount=17,b=>b.cart.items[1].selectedOptions[0].value="6–7",b=>b.cart.discount=100,
  b=>b.cart.items[0].selectedOptions[1].value="Full day with "+weeks[1].sessions[1].title,b=>b.cart.couponDiscount=2]){
  const b=structuredClone(example);mutate(b);assert.deepEqual(summerDiscount(b),[]);
}
let packages=0;
const booking = (i,schedule,care="none")=>[i,{age:"9–12",schedule,care,
  am:weeks[i].sessions[0].key,pm:weeks[i].sessions[3].key}];
const indices=[1,3,6,8,9,2,0,5,7,4];
for(const tier of [null,...rates.tiers]) for(const native of [false,true]) {
  for(let n=1;n<=10;n++) for(const start of [0,1,4,6]) {
    const order=Array.from({length:n},(_,j)=>indices[(start+j)%10]);
    const halves=order.map((v,i)=>booking(v,i%2?"am":"pm",i%2?"before":"after"));
    const full=order.map(v=>booking(v,"full","both"));
    for(const choices of [halves,full,[...halves,...full.slice(0,3)], [...halves.slice(0,2),...full],
      [...halves,halves[0]], [...full,full[0]]]) {
      request(choices,tier,native,2);
      packages++;
    }
  }
}
const standard = (n,mode) => indices.slice(0,n).map(i=>booking(i,mode));
const bill=(choices,key)=>pricePlan(choices.map(([i,choice])=>({week:weeks[i],choice})),key);
assert.equal(bill(standard(3,"am")).total,109500);
assert.equal(bill(standard(6,"pm")).total,213000);
assert.equal(bill(standard(3,"full")).total,145500);
assert.equal(bill(standard(6,"full")).total,285000);
assert.equal(bill(standard(3,"full"),"tier1").total,145497);
assert.equal(bill(standard(3,"full"),"tier1").packageSavings,0);
assert.equal(bill(standard(6,"full"),"tier1").loyaltySavings,0);
assert.equal(bill([...standard(2,"am"),...standard(2,"full")]).packageSavings,0);
const six=[0,1,2,3,4,5].map(i=>booking(i,"am"));
assert.equal(bill(six).total,198800);
const sixRequest=request(six,null);
assert.equal(summerDiscount(sixRequest)[0].value,111.94);
const merged=request(standard(3,"am"),null,false,2);
merged.cart.items.pop();
assert.deepEqual(summerDiscount(merged),[]);
const invalid=structuredClone(sixRequest);
invalid.cart.items[1].selectedOptions[1].value="Full day with missing match";
assert.deepEqual(summerDiscount(invalid),[]);
const anonymous=request(six,null);
anonymous.cart.customerGroupId=rates.tiers[2].groupId;
assert.equal(summerDiscount(anonymous)[0].value,111.94);
console.log(packages,"additional multi-week comparisons passed, including 1–10 dates, siblings, mixed lengths, care, native loyalty and the one-cent Explorer difference.");
const env={DISCOUNT_PATH:"fixture".repeat(6),ECWID_TOKEN:"fixture",ECWID_STORE_ID:"106136041",WRITE_CREDITS:"yes",SPRING_2027:"yes"};
for(const flag of ["yes","no"]){
  const res=await worker.fetch(new Request("https://example.test/discount/"+env.DISCOUNT_PATH,{method:"POST",body:JSON.stringify(example)}),{...env,SUMMER_2027:flag});
  assert.deepEqual((await res.json()).discounts,flag==="yes"?summerDiscount(example):[]);
  const planResponse=await worker.fetch(new Request("https://example.test/discount/"+env.DISCOUNT_PATH,{method:"POST",body:JSON.stringify(sixRequest)}),{...env,SUMMER_2027:flag});
  assert.deepEqual((await planResponse.json()).discounts,flag==="yes"?summerDiscount(sixRequest):[]);
}
console.log(count,"summer cart pricing combinations passed, plus multiple weeks, siblings, rejection cases, activation switch and 52 catalog matches.");
