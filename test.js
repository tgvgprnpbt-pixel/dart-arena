const assert=require('node:assert/strict'),E=require('./engine.js');
let s=E.create(['A','B'],{start:40});
E.dart(s,20,2);assert.equal(s.done,true);assert.equal(s.winner,0);
s=E.create(['A','B'],{start:32});E.dart(s,20,3);assert.equal(s.current,1);assert.equal(s.players[0].score,32);assert.equal(s.players[0].points,0);
s=E.create(['A','B'],{start:40,legs:2,sets:2});
for(let i=0;i<4;i++){E.dart(s,20,2);if(!s.done&&s.current===1)E.pass(s)}
assert.equal(s.done,true);assert.equal(s.winner,0);
s=E.create(['A','B'],{mode:'Cricket'});
E.dart(s,20,3);E.dart(s,19,3);E.dart(s,18,3);assert.equal(s.current,1);assert.equal(s.players[0].marks[20],3);
assert.equal(E.routes(170,'Double').reduce((a,d)=>a+E.value(d.n,d.m),0),170);
assert.equal(E.routes(169,'Double'),null);
assert.throws(()=>E.dart(s,25,3));
for(let mode of E.modes.filter(m=>m!=='X01')){
 s=E.create(['A','B'],{mode});
 for(let i=0;i<12&&!s.done;i++){E.dart(s,20,1);E.pass(s)}
 assert.ok(s.players.every(p=>Number.isFinite(p.score)),mode);
}
s=E.create(['A'],{mode:'Highscore'});E.dart(s,20,3);E.pass(s);assert.equal(s.players[0].darts,3);assert.equal(s.round,2);
s=E.create(['A','B'],{mode:'Tic Tac Toe'});for(let n of [1,4,2,5,3])E.dart(s,n,1);assert.equal(s.winner,0);
s=E.create(['A','B'],{mode:'Highscore'});while(!s.done)E.pass(s);assert.equal(s.round,11);assert.equal(s.winner,null);
s=E.create(['A','B','C'],{start:2,startIndex:2,legs:1,sets:3});
assert.equal(s.current,2);
E.dart(s,1,2);assert.equal(s.current,0);
E.pass(s);E.pass(s);E.dart(s,1,2);assert.equal(s.current,1);
E.pass(s);E.dart(s,1,2);assert.equal(s.done,true);
s=E.create(['A','B','C'],{mode:'Highscore',startIndex:1});
E.pass(s);E.pass(s);assert.equal(s.current,0);assert.equal(s.round,1);
E.pass(s);assert.equal(s.current,1);assert.equal(s.round,2);
s=E.create(['A','B'],{mode:'Scram',startIndex:1});
for(let n of E.cricket)s.players[1].marks[n]=3;
E.pass(s);E.pass(s);assert.equal(s.scramPhase,0);assert.equal(s.done,false);
for(let n of E.cricket)s.players[0].marks[n]=3;
E.pass(s);E.pass(s);assert.equal(s.done,true);
console.log('Spielregel-Tests erfolgreich.');
