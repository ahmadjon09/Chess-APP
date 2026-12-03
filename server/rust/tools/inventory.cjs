'use strict';
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const contracts=[];
for(const file of ['server.js','checkersService.js']) {
  const text=fs.readFileSync(path.join(root,'..',file),'utf8');
  const matches=[...text.matchAll(/app\.(get|post|put|patch|delete|options|head)\(\s*(['"])([^'"]+)\2/g)];
  for(const m of matches)contracts.push({kind:'http',method:m[1].toUpperCase(),path:m[3],source:file});
  for(const m of text.matchAll(/socket\.on\(\s*(['"])([^'"]+)\1/g))contracts.push({kind:'socket.io',event:m[2],source:file});
}
// Draughts registers its inbound names using a wrapper/template literal.
const checkers=fs.readFileSync(path.join(root,'..','checkersService.js'),'utf8');
for(const m of checkers.matchAll(/\bhandle\(\s*"([^"]+)"\s*,/g)) {
  if(!['connection','disconnect'].includes(m[1]))contracts.push({kind:'socket.io',event:`checkers:${m[1]}`,source:'checkersService.js'});
}
contracts.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b),'en'));
const output=JSON.stringify({note:'Source inventory only, not evidence of implemented Rust endpoints. Payload, auth, cookie, ack and error parity require behavioral tests.',contracts},null,2)+'\n';
const target=path.join(root,'compat-manifest.json');
if(process.argv.includes('--check')) {
  if(fs.readFileSync(target,'utf8')!==output)throw new Error('Server contract inventory changed; regenerate and review Rust compatibility scope');
}else fs.writeFileSync(target,output);
console.log(`Inventoried ${contracts.length} inbound contracts`);
