(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.DartEngine=factory()})(typeof globalThis!=='undefined'?globalThis:this,function(){
const order=[20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
const cricket=[20,19,18,17,16,15,25];
const modes=['X01','Cricket','Tactics','Highscore','Elimination','Killer','Shanghai','Shooter','Splitscore','1 bis 20','Around the Clock','Scram','Tic Tac Toe'];
function player(name,i){return {name,score:0,legs:0,sets:0,marks:{},darts:0,points:0,visits:0,checkouts:0,attempts:0,high:0,turns:0,life:3,target:1,hit:0,position:0,board:[],shots:0,bot:0,id:String(i)}}
function create(names,opts={}){
 const o={mode:'X01',start:501,out:'Double',legs:1,sets:1,...opts};
 const ps=names.map((n,i)=>({...player(typeof n==='string'?n:n.name,i),bot:typeof n==='object'?n.bot||0:0}));
 if(ps.length<1)throw Error('Mindestens ein Spieler');
 if(['Scram','Tic Tac Toe'].includes(o.mode)&&ps.length!==2)throw Error('Dieser Modus benötigt genau zwei Spieler');
 if(['Killer','Elimination'].includes(o.mode)&&ps.length<2)throw Error('Dieser Modus benötigt mindestens zwei Spieler');
 const startIndex=Number.isInteger(o.startIndex)&&o.startIndex>=0&&o.startIndex<ps.length?o.startIndex:0;
 const s={opts:o,players:ps,current:startIndex,startIndex,roundStarter:startIndex,legNumber:0,visit:[],before:null,round:1,leg:1,set:1,done:false,winner:null,log:[],grid:Array(9).fill(null),targets:[],visitStart:null};
 resetLeg(s);return s;
}
function resetLeg(s){
 s.visit=[];s.before=null;s.visitStart=null;
 s.players.forEach(p=>{p.score=s.opts.mode==='X01'?+s.opts.start:s.opts.mode==='Splitscore'?40:0;p.marks={};p.life=3;p.target=1;p.hit=0;p.position=0;p.board=[];p.shots=0});
 s.grid=Array(9).fill(null);s.round=1;s.scramPhase=s.roundStarter||0;
 s.targets=s.players.map((_,i)=>((i+1)*3-1)%20+1);
}
function value(n,m){return n*(m||1)}
function valid(n,m){return Number.isInteger(n)&&Number.isInteger(m)&&((n===0&&m===1)||(n===25&&(m===1||m===2))||(n>=1&&n<=20&&m>=1&&m<=3))}
function checkout(n,out){return n===0&&(out==='Straight'||out==='Single'||out==='Double'||out==='Master')}
function finishAllowed(d,out){return out==='Double'?d.m===2:out==='Master'?d.m>=2:true}
function routes(score, out='Double', darts=3){
 const all=[...order.flatMap(n=>[3,2,1].map(m=>({n,m}))),{n:25,m:2},{n:25,m:1}];
 function search(rem,left){if(left<1)return null;for(const d of all)if(value(d.n,d.m)===rem&&finishAllowed(d,out))return [d];
 if(left===1)return null;
 for(const d of all){let r=rem-value(d.n,d.m);if(r>1||(r===1&&out==='Straight')){let tail=search(r,left-1);if(tail)return [d,...tail]}}return null}
 if(score<2&&out!=='Straight'||score<1||score>170)return null;
 return search(score,darts);
}
function log(s,t){s.log.unshift(t);s.log=s.log.slice(0,100)}
function next(s){
 s.visit=[];s.before=null;s.visitStart=null;
 do{ s.current=(s.current+1)%s.players.length;if(s.current===(s.roundStarter||0))s.round++ }
 while(['Killer','Elimination'].includes(s.opts.mode)&&s.players[s.current].life<=0&&s.players.some(p=>p.life>0));
}
function winLeg(s,i){
 let legNumber=s.legNumber??((s.set-1)*(+s.opts.legs||1)+s.leg-1);
 let p=s.players[i];p.legs++;log(s,p.name+' gewinnt das Leg');
 if(s.opts.mode!=='X01'){s.done=true;s.winner=i;return}
 if(p.legs>=s.opts.legs){p.sets++;s.players.forEach(q=>q.legs=0);if(p.sets>=s.opts.sets){s.done=true;s.winner=i;return} s.set++;s.leg=1}
 else s.leg++;
 s.legNumber=legNumber+1;
 s.roundStarter=((s.startIndex||0)+s.legNumber)%s.players.length;
 resetLeg(s);s.current=s.roundStarter;
}
function endVisit(s, bust=false){
 let p=s.players[s.current],oldRound=s.round;let points=bust?0:(s.visit.reduce((a,d)=>a+value(d.n,d.m),0));
 if(s.opts.mode==='Shanghai')p.board=[];
 if(s.opts.mode==='Splitscore'){if(!p.hit)p.score=Math.floor(p.score/2);p.hit=0}
 p.visits++;p.high=Math.max(p.high,points);
 log(s,p.name+' · '+(bust?'Überworfen':points+' Punkte'));
 next(s);
 if(s.opts.mode==='Scram'&&s.current===(s.roundStarter||0)){
  let closer=s.players[s.scramPhase];
  if(cricket.every(n=>(closer.marks[n]||0)>=3)){
   if(s.scramPhase===(s.startIndex||0)){s.scramPhase=1-s.scramPhase;s.players[s.scramPhase].marks={};log(s,'Rollenwechsel')}
   else{s.done=true;let [a,b]=s.players;s.winner=a.score===b.score?null:a.score>b.score?0:1}
  }
 }
 if(s.opts.mode==='Elimination'&&s.round>oldRound){
  let alive=s.players.filter(q=>q.life>0),low=Math.min(...alive.map(q=>q.score));
  let losers=alive.filter(q=>q.score===low);
  if(losers.length<alive.length)losers.forEach(q=>q.life=0);
  if(s.players[s.current].life<=0)next(s);
  let survivors=s.players.map((q,i)=>q.life>0?i:-1).filter(i=>i>=0);
  if(survivors.length===1){s.done=true;s.winner=survivors[0]}
  else s.players.forEach(q=>q.score=0);
 }
 if(s.opts.mode!=='X01'&&s.opts.mode!=='Elimination')evaluate(s);
}
function evaluate(s){
 if(s.done)return;
 let ps=s.players, mode=s.opts.mode;
 if(mode==='Scram')return;
 if(mode==='Cricket'||mode==='Tactics'){
  let nums=mode==='Tactics'?[...cricket,13,14]:cricket;
  let i=ps.findIndex(p=>nums.every(n=>(p.marks[n]||0)>=3)&&ps.every(q=>p.score>=q.score));
  if(i>=0){s.done=true;s.winner=i;log(s,ps[i].name+' gewinnt')}
 }else if(mode==='Killer'){
  let alive=ps.map((p,i)=>p.life>0?i:-1).filter(i=>i>=0);
  if(alive.length===1){s.done=true;s.winner=alive[0]}
  else if(ps[s.current].life<=0)next(s);
 }else if(mode==='1 bis 20'||mode==='Around the Clock'){
  let i=ps.findIndex(p=>p.target>20);if(i>=0){s.done=true;s.winner=i}
 }else if(mode==='Tic Tac Toe'){
  const lines=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  let line=lines.find(a=>s.grid[a[0]]!==null&&a.every(k=>s.grid[k]===s.grid[a[0]]));
  if(line){s.done=true;s.winner=s.grid[line[0]]}else if(s.grid.every(x=>x!==null)){s.done=true;s.winner=null}
 }else if(s.round>(mode==='Shanghai'?7:mode==='Shooter'?20:10)){s.done=true;let best=Math.max(...ps.map(p=>p.score));let winners=ps.map((p,i)=>p.score===best?i:-1).filter(i=>i>=0);s.winner=winners.length===1?winners[0]:null}
}
function dart(s,n,m){
 if(s.done||!valid(n,m))throw Error('Ungültiger Wurf');
 let p=s.players[s.current],mode=s.opts.mode, d={n,m},v=value(n,m);
 if(s.visit.length>=3)throw Error('Aufnahme voll');
 if(!s.visit.length)s.visitStart=p.score;
 s.visit.push(d);p.darts++;p.points+=v;
 if(mode==='X01'){
  if((p.score<=40&&p.score>=2&&p.score%2===0)||p.score===50)p.attempts++;
  let r=p.score-v;
  if(r<0||(r===1&&['Double','Master'].includes(s.opts.out))||(r===0&&!finishAllowed(d,s.opts.out))){
   p.score=s.visitStart;p.points-=s.visit.reduce((a,x)=>a+value(x.n,x.m),0);endVisit(s,true);return;
  }
  p.score=r;
  if(r===0){p.checkouts++;p.visits++;p.high=Math.max(p.high,s.visit.reduce((a,x)=>a+value(x.n,x.m),0));log(s,p.name+' checkt aus');winLeg(s,s.current);return}
 }else if(mode==='Scram'){
  if(s.current===s.scramPhase){
   if(cricket.includes(n))p.marks[n]=Math.min(3,(p.marks[n]||0)+m);
  }else if(cricket.includes(n)){
   let closer=s.players[s.scramPhase];if((closer.marks[n]||0)<3)p.score+=v;
  }
 }else if(['Cricket','Tactics'].includes(mode)){
  let nums=mode==='Tactics'?[...cricket,13,14]:cricket;
  if(nums.includes(n)){
   let old=p.marks[n]||0,extra=Math.max(0,old+m-3);
   p.marks[n]=Math.min(3,old+m);
   if(extra&&s.players.some((q,i)=>i!==s.current&&(q.marks[n]||0)<3))p.score+=n*extra;
  }
 }else if(mode==='Highscore')p.score+=v;
 else if(mode==='Shanghai'){
  let target=s.round<=7?s.round:0;if(n===target){p.score+=v;p.board.push(m)}
  if(p.board.includes(1)&&p.board.includes(2)&&p.board.includes(3)){s.done=true;s.winner=s.current}
 }else if(mode==='1 bis 20'||mode==='Around the Clock'){
  if(n===p.target&&(mode==='Around the Clock'||m===1))p.target++;
 }else if(mode==='Killer'){
  let own=s.targets[s.current];
  if(n===own){p.hit=Math.min(3,p.hit+m)}
  else if(p.hit>=3){let j=s.targets.indexOf(n);if(j>=0)s.players[j].life=Math.max(0,s.players[j].life-m)}
 }else if(mode==='Elimination'){
  p.score+=v;
 }else if(mode==='Splitscore'){
  if(n===21-s.round){p.hit+=m;p.score+=v}
 }else if(mode==='Shooter'){
  let target=((s.round-1)%20)+1;if(n===target)p.score+=m;
 }else if(mode==='Tic Tac Toe'){
  if(n>=1&&n<=9&&s.grid[n-1]===null)s.grid[n-1]=s.current;
  if(s.grid.every(x=>x!==null)||[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]].some(a=>s.grid[a[0]]!==null&&a.every(k=>s.grid[k]===s.grid[a[0]]))){evaluate(s);s.visit=[];return}
 }
 if(s.done)return;
 if(s.visit.length===3||mode==='Tic Tac Toe')endVisit(s);
}
function pass(s){if(s.done)return;let left=3-s.visit.length;for(let i=0;i<left&&!s.done;i++){dart(s,0,1);if(!s.visit.length)break}}
function label(d){return d.n===0?'Miss':d.n===25?(d.m===2?'Bull 50':'Bull 25'):(d.m===3?'T':d.m===2?'D':'S')+d.n}
return {order,cricket,modes,create,dart,pass,routes,label,value,valid};
});
