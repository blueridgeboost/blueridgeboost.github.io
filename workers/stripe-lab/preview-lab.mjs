// Local owner preview. Requires authenticated Wrangler on this computer.
import http from 'node:http';
import {randomBytes,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cwd=fileURLToPath(new URL('.',import.meta.url));
const origin='http://localhost:1313';
const code=randomBytes(32).toString('hex'),hash=createHash('sha256').update(code).digest('hex');
const role=process.argv.includes('--member')?'member':'staff';
const sql="INSERT INTO ol_access SELECT '"+hash+"',customer,'"+role+"',unixepoch()+600,'code' FROM staging_owner WHERE id=1 AND status='verified' AND updated>=unixepoch()-1200";
const wrangler=process.env.WRANGLER_JS;
if(!wrangler)throw Error('Set WRANGLER_JS to the installed Wrangler CLI entry file');
const result=JSON.parse(execFileSync(process.execPath,[wrangler,'d1','execute','brb-stripe-lab-staging','--config','wrangler.staging.toml','--remote','--command',sql,'--json'],{cwd,encoding:'utf8'}));
if(result[0]?.meta?.changes!==1)throw Error('Owner membership needs a fresh sync.');
const server=http.createServer((req,res)=>{
 if(req.headers.host!=='127.0.0.1:18745'||req.headers.origin!==origin||req.url!=='/booking-code'){res.writeHead(403);res.end();return}
 res.setHeader('Access-Control-Allow-Origin',origin);
 res.setHeader('Cache-Control','no-store');
 res.setHeader('Access-Control-Allow-Headers','X-Preview');
 res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
 if(req.method==='OPTIONS'){res.writeHead(204);res.end();return}
 if(req.method!=='POST'||req.headers['x-preview']!=='local'){res.writeHead(403);res.end();return}
 res.end(code);server.close();clearTimeout(timeout);
});
const timeout=setTimeout(()=>server.close(),590000);
server.listen(18745,'127.0.0.1',()=>console.log('Open http://localhost:1313/stem-lab/book/?preview and click Open local owner preview.'));
