// Manual summer previews and one-off sends only. GitHub runs run-reminders.mjs
// for the combined visit and missing-form email. Manual mail bypasses its send history.
// ---------------------------------------------------------------------------
// SAFETY: defaults to a dry run so you can verify recipients before sending.
// Run for real with:  DRY_RUN=false node send-summercamp-email.js
// ---------------------------------------------------------------------------

import {campReminder, nextCampStart, weeklyRegistration, activeOrder, reminderRecipients} from './parent-reminders.mjs';
import path from 'path';
import dotenv from 'dotenv';
import mailchimp from '@mailchimp/mailchimp_transactional';
import {
    getSummerCamps,
    ADVANCED_STEM_CAMPS_CATEGORY_ID, BOOTCAMPS_CATEGORY_ID, getCatalog,
    getOrdersByProductId,
    getAttributeValue,
} from '../ecwid.js';

const envPath = path.join(process.cwd(), '..', '.env');
dotenv.config({ path: envPath });

const client = new mailchimp(process.env.MAILCHIMP_KEY);
const extra_recipients = [
    "nathaneal@blueridgeboost.com",
    "nora@blueridgeboost.com",
    "seth@blueridgeboost.com"
];

const DRY_RUN = process.env.DRY_RUN !== 'false';
const SEND_DELAY_MS = 0; // editable for API rate limits

async function collectRegistrations(camp, startDate, bootcamp) {
    const orders = await getOrdersByProductId(camp.id);
    const registrations = [];
    for (const order of orders) {
        if (!order.email || !activeOrder(order)) continue;
        for (const item of order.items || []) {
            if (item.productId !== camp.id) continue;
            registrations.push({parentEmail:order.email, ...weeklyRegistration(camp,item,startDate,bootcamp)});
        }
    }
    return registrations;
}

function sendEmail({parentEmail, sample, ...registration}) {
    const {subject, html} = campReminder(registration);
    if (DRY_RUN) {
        console.log(`[DRY RUN] \u2192 ${parentEmail} | ${subject}`);
        return Promise.resolve({dryRun:true});
    }
    return client.messages.send({
        message: {
            from_email: 'office@blueridgeboost.com',
            from_name: 'Blue Ridge Boost',
            ...reminderRecipients(parentEmail, {internal: sample}),
            subject: sample ? '[Staff preview] ' + subject : subject,
            html,
        },
    });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
    const configured = id => id ? getCatalog([id]) : [];
    const [summer, stem, bootcamps] = await Promise.all([
        getSummerCamps(),configured(ADVANCED_STEM_CAMPS_CATEGORY_ID),configured(BOOTCAMPS_CATEGORY_ID),
    ]);
    const camps = [...new Map([...summer,...stem,...bootcamps].map(c=>[c.id,c])).values()];
    const startDate = nextCampStart(camps);
    if (!startDate) {
        console.log('No upcoming camp week found. Nothing to send.');
        return;
    }
    if (DRY_RUN) console.log('DRY RUN — no emails will be sent.');
    const registrations = [];
    for (const c of camps) {
        if (!c.enabled || getAttributeValue(c,'Start Date') !== startDate) continue;
        registrations.push(...await collectRegistrations(c,startDate,bootcamps.some(b=>b.id===c.id)));
    }
    console.log(`Found ${registrations.length} registration(s) starting the week of ${startDate}.`);
    for (const parentEmail of extra_recipients) {
        registrations.push({sample:true, parentEmail, campName:'Example summer camp', sessionLabel:'Full-Day',startDate});
    }

    let sent = 0, failed = 0;
    for (const reg of registrations) {
        try {
            await sendEmail(reg);
            sent++;
            if (SEND_DELAY_MS) await sleep(SEND_DELAY_MS);
        } catch (err) {
            failed++;
            console.error(`Failed: ${reg.parentEmail} (${reg.childName} / ${reg.campName}):`, err?.message || err);
        }
    }

    console.log(`\nDone. ${DRY_RUN ? 'Would send' : 'Sent'}: ${sent} (including extra_recipients), Failed: ${failed}`);
}

main().catch(console.error);
