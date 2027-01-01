const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const E=require('./engine.js');
const root=__dirname,rooms=new Map(),port=Number(process.env.PORT)||8080;
const files=new Set(['index.html','style.css','engine.js','camera.js','app.js','sw.js','manifest.json','icon.svg','icon-192.png','icon-512.png','vision.js','detector-worker.js','litert/runtime.js','litert/litert_wasm_internal.js','litert/litert_wasm_internal.wasm','litert/litert_wasm_compat_internal.js','litert/litert_wasm_compat_internal.wasm']);
const token=()=>crypto.randomBytes(24).toString('hex');
function code(){let c;do{c=crypto.randomBytes(4).toString('hex').slice(0,6).toUpperCase()}while(rooms.has(c));return c}
function reply(res,status,obj){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(obj))}
function fail(msg){throw Error(msg)}
function name(v){let n=String(v||'').trim();if(!n||n.length>32)fail('Name muss 1 bis 32 Zeichen haben');return n}
function publicRoom(r,t){let seat=r.members.findIndex(m=>m.token===t);if(seat<0)fail('Ungültiger Zugang');
 return {code:r.code,version:r.version,matchNumber:r.matchNumber||1,seat,host:seat===0,turn:r.game?.current??null,names:r.members.map(m=>m.name),game:r.game}}
async function body(req){let chunks='',size=0;for await(const c of req){size+=c.length;if(size>20000)fail('Anfrage zu groß');chunks+=c}return JSON.parse(chunks||'{}')}
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm'};
http.createServer(async(req,res)=>{
 try{
  let url=new URL(req.url,'http://localhost'),p=url.pathname;
  if(p.startsWith('/api/')){
   let op=p.slice(5);
   if(op==='room'&&req.method==='GET'){
    let r=rooms.get((url.searchParams.get('code')||'').toUpperCase());if(!r)fail('Raum nicht gefunden');r.touched=Date.now();return reply(res,200,publicRoom(r,url.searchParams.get('token')));
   }
   if(req.method!=='POST')return reply(res,405,{error:'Methode nicht erlaubt'});
   let b=await body(req);
   if(op==='create'){
    if(rooms.size>=200)fail('Zu viele Räume');
    let t=token(),r={code:code(),members:[{name:name(b.name),token:t}],game:null,version:1,history:[],touched:Date.now()};
    rooms.set(r.code,r);return reply(res,200,{...publicRoom(r,t),token:t});
   }
   if(op==='join'){
    let r=rooms.get(String(b.code||'').toUpperCase());if(!r||r.game)fail('Raum nicht gefunden oder bereits gestartet');
    if(r.members.length>=12)fail('Raum ist voll');
    let n=name(b.name);if(r.members.some(m=>m.name===n))fail('Name bereits vergeben');
    let t=token();r.members.push({name:n,token:t});r.version++;r.touched=Date.now();return reply(res,200,{...publicRoom(r,t),token:t});
   }
   if(op==='action'){
    let r=rooms.get(String(b.code||'').toUpperCase());if(!r)fail('Raum nicht gefunden');
    let seat=r.members.findIndex(m=>m.token===b.token);if(seat<0)fail('Ungültiger Zugang');
    let a=b.action||{};r.touched=Date.now();
    if(a.type==='leave'){
     if(!r.game){r.members.splice(seat,1);if(!r.members.length)rooms.delete(r.code)}
     else{if(!r.game.done){r.game.done=true;r.game.winner=null;r.game.log.unshift('Partie durch Verlassen des Raums beendet')}r.members[seat].token=null}
     r.version++;return reply(res,200,{ok:true});
    }else if(a.type==='start'){
     if(seat!==0||r.game||r.members.length<2||!E.modes.includes(a.mode))fail('Mindestens zwei Spieler und Gastgeber erforderlich');
     let start=[101,201,301,501,701,901].includes(a.start)?a.start:501;
     let out=['Double','Straight','Master'].includes(a.out)?a.out:'Double';
     let legs=Number.isInteger(a.legs)&&a.legs>=1&&a.legs<=20?a.legs:1;
     let sets=Number.isInteger(a.sets)&&a.sets>=1&&a.sets<=10?a.sets:1;
     let startIndex=Number.isInteger(a.startIndex)&&a.startIndex>=0&&a.startIndex<r.members.length?a.startIndex:0;
     r.game=E.create(r.members.map(m=>m.name),{mode:a.mode,start,out,legs,sets,startIndex});
     r.matchNumber=1;
    }else if(a.type==='rematch'){
     if(seat!==0||!r.game?.done||r.members.some(m=>!m.token))fail('Revanche ist für den Gastgeber nach Spielende verfügbar');
     let startIndex=Number.isInteger(a.startIndex)&&a.startIndex>=0&&a.startIndex<r.members.length?a.startIndex:0;
     r.game=E.create(r.members.map(m=>m.name),{...r.game.opts,startIndex});
     r.history=[];r.matchNumber=(r.matchNumber||1)+1;
    }else if(a.type==='undo'){
     let h=r.history.at(-1);if(!h||(seat!==0&&seat!==h.seat))fail('Kein eigener Zug zum Zurücknehmen');
     r.game=JSON.parse(r.history.pop().state);
    }else{
     if(!r.game||r.game.done||r.game.current!==seat)fail('Du bist nicht am Zug');
     let copy=JSON.stringify(r.game),next=JSON.parse(copy);
     if(a.type==='dart')E.dart(next,a.n,a.m);
     else if(a.type==='pass')E.pass(next);
     else if(a.type==='sequence'&&['X01','Highscore'].includes(next.opts.mode)&&Array.isArray(a.darts)&&a.darts.length<=3){
      for(let d of a.darts){E.dart(next,d.n,d.m);if(next.done||next.visit.length===0)break}
     }else fail('Unbekannte Aktion');
     r.history.push({state:copy,seat});if(r.history.length>100)r.history.shift();r.game=next;
    }
    r.version++;return reply(res,200,publicRoom(r,b.token));
   }
   return reply(res,404,{error:'Unbekannte Anfrage'});
  }
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);return res.end()}
  let f=p==='/'?'index.html':p.slice(1);if(!files.has(f)){res.writeHead(404);return res.end('Nicht gefunden')}
  res.writeHead(200,{'Content-Type':types[path.extname(f)],'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'});
  if(req.method==='HEAD')return res.end();fs.createReadStream(path.join(root,f)).pipe(res);
 }catch(e){if(!res.headersSent)reply(res,400,{error:e.message||'Ungültige Anfrage'});else res.end()}
}).listen(port,'0.0.0.0',()=>{
 console.log('Dart Alkoholigens läuft auf http://localhost:'+port+'\nFür andere Geräte im LAN die IP-Adresse dieses Computers verwenden.');
 if(process.argv.includes('--open')&&process.platform==='win32'){
  require('node:child_process').execFile('rundll32.exe',['url.dll,FileProtocolHandler','http://localhost:'+port],()=>{});
 }
});
setInterval(()=>{let cutoff=Date.now()-6*60*60*1000;for(let [c,r] of rooms)if(r.touched<cutoff)rooms.delete(c)},60000).unref();
