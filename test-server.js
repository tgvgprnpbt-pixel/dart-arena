const assert=require('node:assert/strict'),{spawn}=require('node:child_process');
const port=19000+Math.floor(Math.random()*10000),base='http://127.0.0.1:'+port;
const proc=spawn(process.execPath,['server.js'],{cwd:__dirname,env:{...process.env,PORT:String(port)},stdio:['ignore','pipe','pipe']});
async function post(route,body,ok=true){
 let r=await fetch(base+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 let j=await r.json();assert.equal(r.ok,ok,JSON.stringify(j));return j;
}
async function main(){
 await new Promise((resolve,reject)=>{proc.stdout.once('data',resolve);proc.once('error',reject);proc.once('exit',c=>reject(Error('Server beendet: '+c)))});
 for(let f of ['/','/app.js','/engine.js','/camera.js','/style.css','/manifest.json','/sw.js'])assert.equal((await fetch(base+f)).status,200);
 let a=await post('create',{name:'Anna'}),b=await post('join',{code:a.code,name:'Ben'});
 let action=(who,action,ok=true)=>post('action',{code:a.code,token:who.token,action},ok);
 await action(b,{type:'start',mode:'X01'},false);
 let start=await action(a,{type:'start',mode:'X01'});assert.equal(start.game.players.length,2);
 await action(b,{type:'dart',n:20,m:3},false);
 let move=await action(a,{type:'dart',n:20,m:3});assert.equal(move.game.players[0].score,441);
 let back=await action(a,{type:'undo'});assert.equal(back.game.players[0].score,501);
 await action(a,{type:'pass'});let next=await action(b,{type:'dart',n:20,m:1});assert.equal(next.game.players[1].score,481);
 await action(b,{type:'leave'});
 let c=await post('create',{name:'C'}),d=await post('join',{code:c.code,name:'D'});
 let move2=(who,action,ok=true)=>post('action',{code:c.code,token:who.token,action},ok);
 let game=await move2(c,{type:'start',mode:'X01',start:101,startIndex:1});assert.equal(game.game.current,1);
 await move2(c,{type:'pass'},false);
 await move2(d,{type:'dart',n:17,m:3});
 let end=await move2(d,{type:'dart',n:25,m:2});assert.equal(end.game.done,true);
 await move2(d,{type:'rematch',startIndex:0},false);
 let again=await move2(c,{type:'rematch',startIndex:0});
 assert.equal(again.game.current,0);assert.equal(again.game.done,false);assert.equal(again.matchNumber,2);
 console.log('Server- und Online-Tests erfolgreich.');
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>proc.kill());
