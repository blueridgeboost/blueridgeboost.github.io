// Only aggregate checks belong in the public Actions log. Never print API errors or orders.
import {pathToFileURL} from 'node:url';
export const office = 'office@blueridgeboost.com';
export const formNames = ['STUDENT','WAIVER','Media','COPPA'];

export function settings(env = process.env) {
    const forms = Object.fromEntries(formNames.map(k => [k, env['JOTFORM_'+k+'_FORM_ID']?.trim()]));
    if (formNames.some(k => !/^\d{12,18}$/.test(forms[k])) || new Set(Object.values(forms)).size !== 4)
        throw Error('form configuration');
    if (env.ECWID_STORE_ID?.trim() !== '106136041') throw Error('store configuration');
    const config = {
        token:(env.ECWID_REST_SECRET || env.ECWID_TOKEN)?.trim(),
        jotform:env.JOTFORM_API_KEY?.trim(), mail:env.MAILCHIMP_KEY?.trim(), forms,
    };
    if (!config.token || !config.jotform || !config.mail) throw Error('credentials');
    return config;
}

async function json(url, options) {
    const response = await fetch(url, {...options, redirect:'error', signal:AbortSignal.timeout(30000)});
    if (!response.ok) throw Error('service HTTP ' + response.status);
    return response.json();
}

export async function ecwid(cfg, resource, params = {}) {
    const result = [];
    for (let page = 0; page < 150; page++) {
        const query = new URLSearchParams({...params, limit:100, offset:result.length});
        const batch = await json('https://app.ecwid.com/api/v3/106136041/'+resource+'?'+query,
            {headers:{Authorization:'Bearer '+cfg.token}});
        if (!Array.isArray(batch.items) || !Number.isInteger(batch.total)) throw Error('catalog response');
        result.push(...batch.items);
        if (result.length >= batch.total) return result;
        if (!batch.items.length) break;
    }
    throw Error('incomplete Ecwid results');
}

async function jotform(cfg, key, path) {
    const body = await json('https://api.jotform.com/form/'+cfg.forms[key]+(path?'/'+path:''),
        {headers:{APIKEY:cfg.jotform}});
    if (Number(body.responseCode) !== 200 || !body.content) throw Error('form response');
    return body.content;
}

export async function checkForms(cfg) {
    const expected = {STUDENT:/student information/i,WAIVER:/liability/i,Media:/media release/i,COPPA:/coppa/i};
    for (const key of formNames) {
        const form = await jotform(cfg,key,'');
        if (form.status !== 'ENABLED' || !expected[key].test(form.title)) throw Error('inactive or mismatched form');
        const fields = Object.values(await jotform(cfg,key,'questions'));
        if (key === 'STUDENT') {
            if (!['orderId','parentEmail','studentName1'].every(name=>fields.some(f=>f.name===name))) throw Error('student fields');
        } else if (!fields.some(f => ['parentEmail','email7'].includes(f.name)) ||
                   !fields.some(f => f.name === 'signature4')) throw Error('signature fields');
    }
}

export async function submissions(cfg,key,now) {
    const since = new Date(+now - 366*86400000).toISOString().slice(0,19).replace('T',' ');
    const records = [];
    for (let page = 0; page < 50; page++) {
        const query = new URLSearchParams({limit:1000,offset:records.length,filter:JSON.stringify({'created_at:gt':since})});
        const batch = await jotform(cfg,key,'submissions?'+query);
        if (!Array.isArray(batch)) throw Error('invalid form data');
        records.push(...batch);
        if (batch.length < 1000) return records;
    }
    throw Error('incomplete form results');
}

export function mandrill(cfg, action, payload = {}) {
    return json('https://mandrillapp.com/api/1.3/'+action+'.json',{
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({...payload,key:cfg.mail}),
    });
}

export async function checkSender(cfg) {
    const domains = await mandrill(cfg,'senders/domains');
    const domain = domains.find(d=>d.domain==='blueridgeboost.com');
    if (!domain?.verified_at || !domain.dkim?.valid) throw Error('sending domain');
}

export async function checkAccount(cfg) {
    const info = await mandrill(cfg,'users/info');
    if (!info?.username || info.is_test || !(info.hourly_quota>0)) throw Error('sender account');
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
    const checks = {
        config:()=>settings(),
        account:checkAccount,
        sender:checkSender,
        forms:checkForms,
        responses:async cfg=>{for (const key of formNames) await submissions(cfg,key,new Date());},
        store:async cfg=>{
            const categories=await ecwid(cfg,'categories');
            const products=await ecwid(cfg,'products',{enabled:true});
            if (!products.length || !categories.some(c=>c.id===175336115)) throw Error('missing catalog');
            await ecwid(cfg,'orders',{createdFrom:Math.floor(Date.now()/1000)-86400});
        },
    };
    try {
        await checks[process.argv[2]](settings());
        console.log('Check passed. No email sent.');
    } catch {
        console.error('Check failed. No email sent. Details withheld to protect registration data.');
        process.exitCode=1;
    }
}
