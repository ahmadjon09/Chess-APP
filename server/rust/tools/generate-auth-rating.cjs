'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const jwt=require('../../node_modules/jsonwebtoken');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'../server.js'),'utf8');
const compute=vm.runInNewContext(source.slice(source.indexOf('const GLICKO_SCALE ='),source.indexOf('// Fast server-side heuristic'))+'\ncomputeGlicko2Single;');
const cases=[];
for(const rating of [100,400,1500,2000,3390])for(const opponent of [100,400,1800,3000])for(const score of [0,.5,1])for(const rd of [35,350]) {
 const player={rating,ratingDeviation:rd,volatility:.06};
 const other={rating:opponent,ratingDeviation:90,volatility:.06};
 cases.push({player,opponent:other,score,result:compute(player,other,score)});
}
// Fixed salt makes regeneration deterministic. Values below are synthetic tests.
const password='Test-only-password-123';
const bcrypt=require('../../node_modules/bcryptjs');
const credentials={password,hash:bcrypt.hashSync(password,'$2a$04$abcdefghijklmnopqrstuu'),
 accessSecret:'access-test-secret',refreshSecret:'refresh-test-secret',
 access:jwt.sign({sub:'test-user',role:'user',username:'Test_User',typ:'access',iat:1700000000,exp:4102444800},'access-test-secret'),
 refresh:jwt.sign({sub:'test-user',fid:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',jti:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',typ:'refresh',iat:1700000000,exp:4102444800},'refresh-test-secret')};
for(const [name,value] of [['rating-parity.json',cases],['auth-parity.json',credentials]]) {
 const target=path.join(root,'tests',name),text=JSON.stringify(value)+'\n';
 if(process.argv.includes('--check')) {if(fs.readFileSync(target,'utf8')!==text)throw new Error(name+' compatibility fixture drift');}
 else fs.writeFileSync(target,text);
}
console.log(`Generated/checked ${cases.length} rating cases and Node JWT/bcrypt fixtures`);
