// Spring 2027, prices in cents. Never infer eligibility from a product title.
const months=['January 24th, 31st','February 7th, 14th, 21st, 28th','March 14th, 21st, 28th','April 4th, 11th, 18th, 25th'];
const math=['January 24, 31','February 7, 14, 21, 28','March 14, 21, 28','April 4, 11, 18, 25'];
const standard=[8950,17900,13425,17900];
export const catalog=[];
function add(product,option,prices,sessions=months,lengths=[240,480,360,480],student=false){
 sessions.forEach((session,i)=>catalog.push({product,option,session,cents:prices[i],minutes:lengths[i],student}));
}
add(863848571,'Session',[19500,19500],['January 24th and 31st; February 7th, 14th, 21th, and 28th','March 21st, 28th; April 4th, 11th, 18th, and 25th'],[360,360]);
add(770313511,'Which Session?',[6450,12900,9675,12900],months,[120,240,180,240]);
add(836469781,'Sessions',[7999,12900,11999,12900],math,[120,240,180,240]);
add(770395015,'Sessions',[7999,12900,7999,12900],math.map((s,i)=>i===2?'March 14, 21':s),[120,240,120,240]);
add(770334986,'Which Sessions?',standard,months,undefined,true);
add(770373650,'Which session?',[8950,8950,13425,17900],months.map((s,i)=>i===2?'March 7th, 14th, 21st':s));
add(837534129,'Which session?',standard);
add(864975667,'Sessions',standard);
add(864944235,'Sessions',standard);
export function matchSession(item,order=false){
 const options=item.selectedOptions??[];
 if(!Array.isArray(options)||!Number.isFinite(item.price))return;
 const row=catalog.find(r=>r.product===item.productId&&r.cents===Math.round(item.price*100)&&
   options.some(o=>o.name===r.option&&o.value===r.session));
 if(!row)return;
 const allowed={770395015:["Child's Name","Child's Age"],770334986:["Child's Name","Child's Age","Additional Information"],864975667:["Child's Name"]}[row.product]??[];
 const extra=options.filter(o=>o.name!==row.option);
 if(options.length!==extra.length+1||extra.length>allowed.length||new Set(extra.map(o=>o.name)).size!==extra.length||
    extra.some(o=>!allowed.includes(o.name)||Number(o.priceModifier??0)!==0))return;
 if((order?item.quantity:item.amount??item.quantity)!==1)return;
 return row;
}
