// Run locally with Node 22+. No customer data or API keys are needed.
// Input: JSON array of {product,minutes,cents}. Output: reviewed D1 SQL.
import {readFileSync} from 'node:fs';
const rows=JSON.parse(readFileSync(process.argv[2],'utf8'));
if(!Array.isArray(rows)||!rows.length)throw Error('No classes supplied');
const seen=new Set();
const sql=rows.map(({product,minutes,cents})=>{
  if(![product,minutes,cents].every(n=>Number.isSafeInteger(n)&&n>0)||
     minutes>960 || seen.has(product) || [881680806,881680050,881680051,881680807].includes(product))
    throw Error('Check product, total minutes, cents and duplicates');
  seen.add(product);
  return 'INSERT INTO classes(product,minutes,cents) VALUES('+[product,minutes,cents].join(',')+
    ') ON CONFLICT(product) DO UPDATE SET minutes=excluded.minutes,cents=excluded.cents;';
});
console.log(sql.join('\n'));