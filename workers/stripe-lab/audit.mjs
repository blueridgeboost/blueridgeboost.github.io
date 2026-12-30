import {catalog} from './catalog.mjs';
import {readStore} from './ledger.mjs';
export async function audit(env,o,now){
 const log=async(name,result)=>env.DB.prepare('INSERT OR REPLACE INTO staging_checks VALUES(?,?,?)').bind(name,result,now).run();
 try{
  const orders=await readStore(env,'orders?customerId='+o.customer+'&limit=1');
  await log('orders',orders.items.every(x=>x.customerId===o.customer)?'ok':'unexpected customer');
 }catch(e){await log('orders',e.message.slice(0,40))}
 for(const id of new Set(catalog.map(r=>r.product))){
  try{
   const p=await readStore(env,'products/'+id);
   const opts=p.options??[];
   const checks=catalog.filter(r=>r.product===id).map(r=>{
    const opt=opts.find(x=>x.name===r.option);
    const choice=opt?.choices?.find(x=>x.text===r.session);
    if(!choice)return 'label';
    const mod=choice.priceModifier||0;
    const variant=p.combinations?.find(x=>x.options?.some(y=>y.name===r.option&&y.value===r.session));
    const cents=Math.round(100*(variant?.price??(p.price+(choice.priceModifierType==='PERCENT'?p.price*mod/100:mod))));
    return cents===r.cents?'ok':cents;
   });
   await log(String(id),JSON.stringify([p.enabled,checks,opts.map(x=>x.name)]));
  }catch(e){await log(String(id),e.message.slice(0,40));if(e.message.includes('403'))break}
 }
}
