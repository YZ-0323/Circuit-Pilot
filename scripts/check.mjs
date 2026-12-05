import {readFile,readdir,access} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),extension=path.join(root,'extension');
const manifest=JSON.parse(await readFile(path.join(extension,'manifest.json'),'utf8'));
assert.equal(manifest.manifest_version,3);
for(const f of [manifest.background.service_worker,manifest.side_panel.default_path,...Object.values(manifest.icons)])await access(path.join(extension,f));
async function walk(dir){const out=[];for(const entry of await readdir(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isDirectory())out.push(...await walk(file));else out.push(file);}return out;}
const files=await walk(extension);
for(const file of files.filter(f=>f.endsWith('.js'))){const r=spawnSync(process.execPath,['--check',file],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);const code=await readFile(file,'utf8');assert.ok(!/\beval\s*\(|new Function\s*\(|\.innerHTML\s*=/.test(code),'Unsafe code rendering: '+file);}
const html=await readFile(path.join(extension,'panel.html'),'utf8'),js=await readFile(path.join(extension,'panel.js'),'utf8');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length,'Duplicate HTML IDs');
for(const [,id]of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(id),'Missing HTML ID '+id);
for(const [,asset]of html.matchAll(/(?:src|href)="([^"#:]+)"/g))await access(path.join(extension,asset));
assert.ok(!/<script(?![^>]*src=)[^>]*>/.test(html),'Inline script violates MV3 CSP');
console.log(`PASS: MV3 manifest, ${files.filter(f=>f.endsWith('.js')).length} JavaScript modules, HTML bindings, asset paths, CSP-safe rendering.`);
