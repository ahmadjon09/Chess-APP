'use strict';
// Deterministic fixtures are evaluated by the old implementation, never hand-
// edited expectations. --check makes changes in the old rules visible in CI.
const fs=require('node:fs');
const path=require('node:path');
const rules=require('../../checkersRules.cjs');
const root=path.resolve(__dirname,'..');
let seed=74219;
const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
const cases=[];
function record(state) {
  const moves=rules.legalMoves(state);
  cases.push({state,moves,outcome:rules.outcome(state),transitions:moves.map(move=>({path:move.path,state:rules.applyMove(state,move.path),notation:rules.notation(move.path,move.captures.length>0)}))});
}
for(let game=0;game<4;game++) {
  let state=rules.initialState();
  for(let ply=0;ply<65;ply++) {
    record(state);const moves=rules.legalMoves(state);
    if(rules.outcome(state)||!moves.length)break;
    state=rules.applyMove(state,moves[random()%moves.length].path);
  }
}
// Sparse positions force flying-king, crowning, captured blockers and branching.
for(let n=0;n<100;n++) {
  const state=rules.initialState();state.board.fill(null);state.positions={};state.turn=n%2?'w':'b';
  for(let p=0;p<8;p++) {const at=random()%64;if((Math.floor(at/8)+at%8)%2)state.board[at]=['w','b','W','B'][random()%4];}
  record(state);
}
// Explicit regression cases mirror tests/checkers-rules.test.cjs.
for(const pieces of [{28:'w',35:'b',56:'w'},{28:'w',1:'b'},{42:'W',35:'b'},{17:'w',10:'b',21:'b'},{42:'W',35:'b',49:'b'},{42:'W',35:'b',19:'b'},{1:'b'}]) {
  const state=rules.initialState();state.board.fill(null);state.positions={};
  for(const [at,piece] of Object.entries(pieces))state.board[Number(at)]=piece;
  record(state);
}
for(const reason of ['repetition','no_progress']) {
  const state=rules.initialState();state.board.fill(null);state.board[42]='W';state.board[7]='B';
  state.positions=reason==='repetition'?{x:3}:{};state.quiet=reason==='no_progress'?30:0;record(state);
}
const target=path.join(root,'tests/draughts-parity.json');
const content=JSON.stringify(cases)+'\n';
if(process.argv.includes('--check')) {
  if(fs.readFileSync(target,'utf8')!==content)throw new Error('Regenerate Rust parity fixtures after reviewing changed JS behavior');
}else fs.writeFileSync(target,content);
console.log(`Draughts parity: ${cases.length} positions`);
