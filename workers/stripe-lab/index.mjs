import {springDiscount} from "./spring-discount.mjs";
import {summerDiscount} from "./summer-discount.mjs";
import {booking} from './open-lab.mjs';
import {quote,settleOrders} from './ledger.mjs';
// All amounts are USD cents. Hours are per paid monthly subscription.
export const plans = {
  open_workshop: ['Open Workshop',8900,0,8],
  core_robotics: ['Core',12900,4,4],
  plus_robotics: ['Plus',17900,8,4],
  homeschool: ['Homeschool',29900,16,8]
};
const livePrices={
  "open_workshop": "price_1UoSBHJwWazCoBaGH1sYSsPi",
  "core_robotics": "price_1UoSBRJwWazCoBaGuwYVEZZE",
  "plus_robotics": "price_1UoSBNJwWazCoBaGV7nFcvuP",
  "homeschool": "price_1UoSBWJwWazCoBaGcJM1G8OR"
};
export const priceFor=(env,key)=>env.MODE==='live'?livePrices[key]:env['PRICE_'+key.toUpperCase()];
const version = 'brb-lab-v1';
const date = seconds => new Date(seconds*1000).toISOString().slice(0,10);
const summer = seconds => [6,7,8].includes(new Date(seconds*1000).getUTCMonth()+1);
function check(env) {
  if (!/^(sk|rk)_(test|live)_[a-zA-Z0-9]+$/.test(env.STRIPE_KEY?.trim())) throw Error('Stripe mode mismatch');
  if (!['test','live'].includes(env.MODE) ||
      !['sk_','rk_'].some(prefix=>env.STRIPE_KEY?.trim().startsWith(prefix+env.MODE+'_'))) throw Error('Stripe mode mismatch');
}
async function api(url, token, method='GET', body) {
  if (!token) throw Error('Missing API configuration');
  const headers = {Authorization:'Bearer '+token};
  if (url.startsWith('https://api.stripe.com/')) headers['Stripe-Version']='2024-06-20';
  else headers['Content-Type']='application/json';
  if (body instanceof URLSearchParams) {
    headers['Content-Type']='application/x-www-form-urlencoded';
    body=body.toString();
  }
  const response = await fetch(url,{method,headers,body,redirect:'manual'}).catch(()=>{
    const failure=new Error('API connection failed');
    failure.reason='API connection failed';
    throw failure;
  });
  if (!response.ok) {
    const failure=new Error('API HTTP '+response.status);
    if(url.startsWith('https://api.stripe.com/')) {
      const detail=(await response.json().catch(()=>null))?.error;
      failure.reason=detail?.code==='resource_missing'?'price unavailable':
        response.status===403?'permission denied':response.status===401?'authentication failed':
        'Stripe HTTP '+response.status;
    }
    throw failure;
  }
  return response.json();
}
export function stripe(env,path,fields) {
  check(env);
  return api('https://api.stripe.com/v1/'+path,env.STRIPE_KEY.trim(),
    fields?'POST':'GET',fields?new URLSearchParams(fields):undefined);
}
export function ecwid(env,path,patch) {
  return api('https://app.ecwid.com/api/v3/'+env.ECWID_STORE_ID+'/customers'+path,
    env.ECWID_TOKEN,patch?'PUT':'GET',patch?JSON.stringify(patch):undefined);
}
export async function checkout(req,env,now) {
  const key = new URL(req.url).pathname.split('/').pop();
  if(new URL(req.url).pathname!=='/checkout/'+key || req.method!=='POST' || req.headers.get('Origin')!==env.SITE ||
    !Object.hasOwn(plans,key)) return new Response('Invalid request',{status:400});
  const priceId=priceFor(env,key);
  const june = Date.UTC(new Date(now*1000).getUTCFullYear(),5,1)/1000;
  const expires = Math.min(now+3600,now<june?june:Infinity);
  if(!/^price_[A-Za-z0-9]+$/.test(priceId??'') || env.ENABLE_CHECKOUT!=='yes' || env.SUMMER_PAUSE!=='yes' || summer(now) ||
     expires-now<1850 || (env.MODE==='live' && (env.WRITE_CREDITS!=='yes' || !env.DB || !env.DISCOUNT_PATH || !env.ECWID_TOKEN)))
    return new Response('Enrollment is closed. Contact info@blueridgeboost.com.',{status:503});
  const session=await stripe(env,'checkout/sessions',{
    mode:'subscription', 'automatic_tax[enabled]':'false',
    'metadata[program]':version,
    ...(env.CHECKOUT_EMAIL?{customer_email:env.CHECKOUT_EMAIL}:{}),
    'line_items[0][quantity]':'1',
    'line_items[0][price]':priceId,
    'subscription_data[metadata][program]':version,
    'subscription_data[metadata][plan]':key,
    'custom_text[submit][message]':'Use your Blue Ridge Boost household email. One subscription per student. Billing ends after May. To return in fall, sign up again.',
    expires_at:String(expires),
    success_url:env.SITE+(env.MODE==='live'?'/stem-lab/book/?welcome=1':'/stem-lab/#reserve'), cancel_url:env.SITE+'/stem-lab/#pricing'
  });
  if(new URL(session.url).origin!=='https://checkout.stripe.com') throw Error('Invalid checkout');
  return Response.redirect(session.url,303);
}

export function grant(sub,inv,charge,now) {
  const key=sub.metadata?.plan;
  if(sub.metadata?.program!==version || !Object.hasOwn(plans,key)) return null;
  const [,amount]=plans[key];
  const item=sub.items.data[0];
  if(sub.items.data.length!==1 || item.quantity!==1 || item.price.unit_amount!==amount ||
     item.price.currency!=='usd' || item.price.recurring.interval!=='month' ||
     item.price.recurring.interval_count!==1) throw Error('Unexpected plan');
  if(!inv || inv.subscription!==sub.id || inv.customer!==sub.customer ||
     !['subscription_create','subscription_cycle'].includes(inv.billing_reason) ||
     inv.status!=='paid' || inv.amount_paid!==amount || inv.currency!=='usd' ||
     !charge || charge.id!==inv.charge || charge.customer!==sub.customer ||
     charge.status!=='succeeded' || !charge.paid || charge.amount_captured!==amount ||
     charge.currency!=='usd' || charge.amount_refunded || charge.disputed) return null;
  const start=sub.current_period_start,end=sub.current_period_end;
  const line=inv.lines.data.find(l=>l.type==='subscription' && !l.proration &&
    l.subscription===sub.id && l.period.start===start && l.period.end===end);
  if(!line || start>now || now>=end || summer(start) || summer(now) ||
     !['active','canceled'].includes(sub.status)) return null;
  return inv.id;
}
async function syncCustomer(env,sub,entry,now) {
  if(env.WRITE_CREDITS==='yes' && !entry) {
    await env.DB.prepare('DELETE FROM credits WHERE subscription=?').bind(sub.id).run();
    return;
  }
  if(!entry) return;
  const customer=await stripe(env,'customers/'+sub.customer);
  if(!customer.email) throw Error('Missing customer email');
  const email=customer.email.trim().toLowerCase();
  const page=await ecwid(env,'?useExactEmailMatch=true&email='+encodeURIComponent(email));
  if(page.total!==1 || !Number.isSafeInteger(page.items[0]?.id) || page.items[0].id<1 || page.items[0].email.toLowerCase()!==email) throw Error('No unique Ecwid household');
  const id=page.items[0].id;
  if(env.WRITE_CREDITS!=='yes') { console.log('Dry run: eligible',sub.id); return; }
  return saveGrant(env,sub,id,now);
}
export async function saveGrant(env,sub,id,now){
  const [,,hours]=plans[sub.metadata.plan];
  const start=sub.current_period_start;
  const dt=new Date(start*1000);
  const expiry=Math.min(sub.current_period_end,Date.UTC(dt.getUTCFullYear()+(dt.getUTCMonth()>=8?1:0),5,1)/1000);
  const result=await env.DB.prepare(`INSERT INTO credits(subscription,invoice,customer,start,expiry,minutes,checked)
    VALUES(?,?,?,?,?,?,?) ON CONFLICT(subscription) DO UPDATE SET invoice=excluded.invoice,
    start=excluded.start, expiry=excluded.expiry, minutes=excluded.minutes, checked=excluded.checked
    WHERE credits.customer=excluded.customer AND credits.start<=excluded.start
    AND (credits.start<excluded.start OR credits.invoice=excluded.invoice)`)
    .bind(sub.id,sub.latest_invoice,id,start,expiry,hours*60,now).run();
  if(!result.meta.changes) throw Error('Review changed household or invoice');
  if(env.BOOKING==='yes')await env.DB.prepare('INSERT INTO ol_plans VALUES(?,?,?) ON CONFLICT(invoice) DO NOTHING').bind(sub.latest_invoice,sub.metadata.plan,plans[sub.metadata.plan][3]*60).run();
}
export async function reconcileOne(env,sub,now) {
        if(sub.metadata?.program!==version || !Object.hasOwn(plans,sub.metadata.plan)) return;
        if(env.MODE==='live'&&sub.livemode!==true)throw Error('Wrong subscription environment');
        if(sub.items.data[0]?.price?.id!==priceFor(env,sub.metadata.plan)) throw Error('Unrecognized plan price');
        // End after the May payment. Returning in September requires new consent.
        if(env.SUMMER_PAUSE==='yes' && ['active','past_due','unpaid','incomplete'].includes(sub.status) && !sub.cancel_at_period_end &&
            summer(sub.current_period_end) && !summer(sub.current_period_start)) {
          await stripe(env,'subscriptions/'+sub.id,{cancel_at_period_end:'true'});
        }
        if(sub.status==='canceled' && sub.current_period_end<now-86400) return;
        const inv=sub.latest_invoice?await stripe(env,'invoices/'+sub.latest_invoice):null;
        const charge=inv?.charge?await stripe(env,'charges/'+inv.charge):null;
        if(env.MODE==='live'&&((inv&&(inv.id!==sub.latest_invoice||!inv.livemode))||(charge&&!charge.livemode)))throw Error('Wrong payment environment');
        const entry=grant(sub,inv,charge,now);
        await syncCustomer(env,sub,entry,now);
}
export async function reconcile(env,now) {
  let cursor='',errors=0;
  do {
    const page=await stripe(env,'subscriptions?status=all&limit=100'+(cursor?'&starting_after='+cursor:''));
    for(const sub of page.data) {
      try {
        await reconcileOne(env,sub,now);
      } catch(e) { console.error('Review subscription',sub.id,e.message);errors++; }
    }
    cursor=page.has_more?page.data.at(-1).id:'';
  } while(cursor);
  if(env.WRITE_CREDITS==='yes') await settleOrders(env,now);
  if(errors) throw Error(errors+' membership(s) require review');
}
export default {
  async fetch(req,env) {
    if(new URL(req.url).pathname==='/open-lab')return booking(req,env);
  if (req.method==='GET' && new URL(req.url).pathname==='/health' && env.MODE==='test') {
      try {
        await env.DB.prepare('SELECT c.invoice,h.cart,k.minutes FROM credits c,claims h,classes k LIMIT 0').all();
        return Response.json({database:'ready',mode:'test',checkout:env.ENABLE_CHECKOUT==='yes'});
      } catch {return new Response('Unavailable',{status:503});}
    }
    if(new URL(req.url).pathname.startsWith('/discount/')) {
      if(req.method!=='POST'||env.WRITE_CREDITS!=='yes'||!env.ECWID_TOKEN||!env.DISCOUNT_PATH||env.DISCOUNT_PATH.length<32||
         new URL(req.url).pathname!=='/discount/'+env.DISCOUNT_PATH)return new Response(null,{status:404});
      try {
        const body=await req.json();
        const classes=await quote(body,env,Math.floor(Date.now()/1000));
        if(classes.length)return Response.json({discounts:classes});
        const summer = env.SUMMER_2027 === 'yes' ? summerDiscount(body) : null;
        return Response.json({discounts:summer ?? (env.SPRING_2027 === 'yes' ? springDiscount(body) : [])});
      }
      catch {console.error('Class discount failed');return Response.json({discounts:[]});}
    }
    try {return await checkout(req,env,Math.floor(Date.now()/1000));}
    catch (error) {
      if(env.MODE==='test') return new Response(error.reason ||
        (error.message==='Stripe mode mismatch'?'Sandbox key type mismatch':'Checkout configuration error'),{status:503});
      return new Response('Checkout unavailable. Please contact info@blueridgeboost.com.',{status:503});}
  },
  async scheduled(event,env) {await reconcile(env,Math.floor(event.scheduledTime/1000));}
};
