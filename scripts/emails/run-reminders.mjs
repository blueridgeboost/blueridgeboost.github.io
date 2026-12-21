// The only scheduled sender. Build the whole queue before delivery. Keep messages
// private to the runner and persist only opaque, authenticated duplicate guards.
import {createHmac} from 'node:crypto';
import {readFileSync, writeFileSync, appendFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {settings, ecwid, submissions, formNames, mandrill} from './reminder-api.mjs';
import {catalog, dueProducts, formIndex, plan} from './reminder-plan.mjs';

const launch = Date.parse('2026-12-21T02:25:00Z');
const day = 86400000;
const env = process.env;
const repo = 'blueridgeboost/blueridgeboost.github.io';
const file = name=>join(env.RUNNER_TEMP, name);
const write = (name,data)=>writeFileSync(file(name),JSON.stringify(data),{mode:0o600});
const read = name=>JSON.parse(readFileSync(file(name),'utf8'));
const out = line=>appendFileSync(env.GITHUB_OUTPUT,line+'\n');
export const live = (e=env)=>e.DRY_RUN==='false' && e.GITHUB_REPOSITORY===repo && e.GITHUB_REF==='refs/heads/master' &&
    e.GITHUB_RUN_ATTEMPT==='1' && ['schedule','workflow_dispatch'].includes(e.GITHUB_EVENT_NAME);
const artifact = ()=>live()?'parent-delivery-v1':'parent-preview-v1';

export function ledger(secret,now,saved) {
    const mac = s=>createHmac('sha256',secret).update('brb-reminders/v1/'+s).digest('hex');
    const tokens = {};
    if (saved) {
        if (saved.signature!==mac(JSON.stringify(saved.records))) throw Error('unknown ledger');
        for (const [key,at] of Object.entries(saved.records)) {
            if (at>+now-35*day) tokens[key]=at;
        }
    }
    const claimed = id=>Object.hasOwn(tokens,mac(id));
    return {
        claimed,
        reserve(ids) {
            for (const id of ids) {
                if (claimed(id)) throw Error('duplicate delivery');
                tokens[mac(id)]=+now;
            }
        },
        snapshot() {return {records:tokens, signature:mac(JSON.stringify(tokens))};},
    };
}

async function history() {
    // Use the last reservation even when the sending step failed or was interrupted.
    const name=artifact();
    const r=await fetch('https://api.github.com/repos/'+repo+'/actions/artifacts?name='+name+'&per_page=100',{
        headers:{Authorization:'Bearer '+env.GH_TOKEN,Accept:'application/vnd.github+json'},
        redirect:'error',signal:AbortSignal.timeout(20000),
    });
    if (!r.ok) throw Error('history not accessible');
    const {artifacts}=await r.json();
    const prior=artifacts.filter(a=>!a.expired && a.name===name &&
        a.workflow_run?.head_branch===env.GITHUB_REF_NAME &&
        a.workflow_run.head_repository_id===a.workflow_run.repository_id)
        .sort((a,b)=>b.id-a.id)[0];
    if (live() && !prior && Date.now()>launch+2*day) throw Error('missing delivery history');
    out('name='+name);
    out('previous='+(prior?.workflow_run.id || ''));
}

async function collect(cfg,now,previous) {
    // Check the history round-trip on preview runs, without suppressing unsent examples.
    if (!live() && previous) ledger(cfg.mail,now,previous);
    const state = ledger(cfg.mail,now,live()?previous:undefined);
    const from = Math.max(launch,+now-7*day);
    const products = catalog(await ecwid(cfg,'products',{enabled:true}),await ecwid(cfg,'categories'));
    const due = dueProducts(products,now);
    const orders = await ecwid(cfg,'orders',{createdFrom:Math.floor(from/1000),paymentStatus:'PAID'});
    // Earlier orders are eligible for their upcoming visit, never a launch-day checklist blast.
    for (let i=0;i<due.length;i+=15) {
        orders.push(...await ecwid(cfg,'orders',{productId:due.slice(i,i+15).join(','),paymentStatus:'PAID'}));
    }
    const target = env.ORDER_FILTER?.trim().toUpperCase();
    if (target && !/^[A-Z0-9_-]{1,48}$/.test(target)) throw Error('invalid order filter');
    const filtered = target ? orders.filter(o=>[o.id,o.orderNumber,o.vendorOrderNumber]
        .some(id=>id!=null && String(id).toUpperCase()===target)) : orders;
    const data={};
    for (const key of formNames) data[key]=await submissions(cfg,key,now);
    const index=formIndex(data,now);
    const messages=plan({orders:filtered,products,index,cfg,now,from,claimed:state.claimed});
    for (const entry of messages) state.reserve(entry.claims);
    write('family-mail.json',messages.map(entry=>entry.message));
    write('reservations.json',state.snapshot());
    console.log('Checklists: %d. Combined visit reminders: %d.',
        messages.filter(m=>!m.claims.some(c=>c.startsWith('visit/'))).length,
        messages.filter(m=>m.claims.some(c=>c.startsWith('visit/'))).length);
    console.log(live()?'Queue ready for reservation.':'Preview only. No email sent.');
}

export async function deliver(messages,send) {
    let failed=0;
    for (const message of messages) {
        try {
            const results=await send(message);
            if (!Array.isArray(results) || !message.to.every(recipient=>results.some(result=>
                result.email?.toLowerCase()===recipient.email.toLowerCase() &&
                ['sent','queued','scheduled'].includes(result.status)))) failed++;
        } catch { failed++; }
    }
    if (failed) throw Error('delivery needs review');
}

async function run(step) {
    if (step==='history') return history();
    const cfg=settings();
    if (step==='prepare') return collect(cfg,new Date(),env.PREVIOUS_RUN?read('history/reservations.json'):undefined);
    if (step!=='deliver') throw Error('unknown command');
    const saved=read('verified/reservations.json');
    if (JSON.stringify(saved)!==JSON.stringify(read('reservations.json'))) throw Error('reservation mismatch');
    ledger(cfg.mail,new Date(),saved);
    if (!live()) {
        console.log('Reservation verified. Sending disabled for this preview.');
        return;
    }
    const messages=read('family-mail.json');
    await deliver(messages, message=>mandrill(cfg,'messages/send',{message,async:false}));
    console.log('Mailchimp accepted %d parent messages including their office copies.',messages.length);
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
    try { await run(process.argv[2]); }
    catch {
        console.error(process.argv[2]==='deliver' && live()
            ? 'Delivery incomplete. Check Mailchimp activity, including CC, before any manual retry. Reserved messages will not automatically repeat.'
            : 'Reminder checks failed before delivery. No email sent. Registration data withheld.');
        process.exitCode=1;
    }
}
