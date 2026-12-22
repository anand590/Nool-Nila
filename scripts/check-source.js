import {readdirSync,statSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const walk=p=>readdirSync(p).flatMap(n=>['node_modules','dist','.wrangler'].includes(n)?[]:statSync(p+'/'+n).isDirectory()?walk(p+'/'+n):[p+'/'+n]);
const files=['worker.js','backend.js','shop.js','security.js','operations.js','access-policy.js',...walk('scripts'),...walk('tests')].filter(p=>p.endsWith('.js'));
let failed=false;
for(const f of files){const r=spawnSync(process.execPath,['--check',f],{encoding:'utf8'});if(r.status){console.error(r.stderr);failed=true;}}
console.log('Syntax checked '+files.length+' JavaScript files.');
if(failed)process.exitCode=1;
