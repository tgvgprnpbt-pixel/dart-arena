(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.DartVision=factory()})(globalThis,function(){
// DeepDarts calibration labels in the original dataset order.
const angle=9*Math.PI/180,s=Math.sin(angle),c=Math.cos(angle);
const reference=[[-s,-c],[s,c],[-c,s],[c,-s]];
const anchors=[[23,27],[37,58],[81,82],[135,169],[344,319]];
function iou(a,b){
 let l=Math.max(a.x-a.w/2,b.x-b.w/2),r=Math.min(a.x+a.w/2,b.x+b.w/2);
 let t=Math.max(a.y-a.h/2,b.y-b.h/2),d=Math.min(a.y+a.h/2,b.y+b.h/2);
 let intersection=Math.max(0,r-l)*Math.max(0,d-t);
 return intersection/(a.w*a.h+b.w*b.h-intersection||1);
}
// The exported YOLOv4Tiny head already decodes centers and probabilities.
function decode(outputs,threshold=.35){
 let candidates=Array.from({length:5},()=>[]);
 for(let {shape,data} of outputs){
  if(shape.length!==4||shape[0]!==1||shape[3]!==30||![25,50].includes(shape[1])||shape[1]!==shape[2]||data.length!==shape[1]*shape[2]*30)
   throw Error('Das Modell hat ein unbekanntes Ausgabeformat.');
  for(let i=0;i<data.length;i+=10){
   let x=data[i],y=data[i+1],w=data[i+2],h=data[i+3],obj=data[i+4];
   if(![x,y,w,h,obj].every(Number.isFinite)||x<0||x>1||y<0||y>1||w<=0||h<=0)continue;
   for(let k=0;k<5;k++){
    let confidence=obj*data[i+5+k];
    if(Number.isFinite(confidence)&&confidence>=threshold)candidates[k].push({x,y,w,h,confidence,kind:k});
   }
  }
 }
 return candidates.map((list,k)=>{
  list.sort((a,b)=>b.confidence-a.confidence);
  let kept=[];
  for(let item of list.slice(0,200)){
   if(kept.some(old=>iou(old,item)>.45||Math.hypot(old.x-item.x,old.y-item.y)<.012))continue;
   kept.push(item);if(kept.length===(k===0?3:1))break;
  }
  return kept;
 });
}
return {reference,decode,iou};
});

;
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.DartCamera=factory()})(typeof globalThis!=='undefined'?globalThis:this,function(){
const order=[20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
const vision=globalThis.DartVision||(typeof require==='function'?require('./vision.js'):null);
const anchors=[[0,-1],[1,0],[0,1],[-1,0]];
function solve(a,b){
 let m=a.map((r,i)=>[...r,b[i]]),n=b.length;
 for(let c=0;c<n;c++){
  let k=c;for(let i=c+1;i<n;i++)if(Math.abs(m[i][c])>Math.abs(m[k][c]))k=i;
  if(Math.abs(m[k][c])<1e-10)throw Error('Kalibrierpunkte liegen zu nah beieinander.');
  [m[c],m[k]]=[m[k],m[c]];let d=m[c][c];for(let j=c;j<=n;j++)m[c][j]/=d;
  for(let i=0;i<n;i++)if(i!==c){let f=m[i][c];for(let j=c;j<=n;j++)m[i][j]-=f*m[c][j]}
 }
 return m.map(r=>r[n]);
}
function homography(from,to){
 if(from.length!==4||to.length!==4)throw Error('Vier Punkte erforderlich.');
 let a=[],b=[];
 for(let i=0;i<4;i++){let [x,y]=from[i],[u,v]=to[i];
  a.push([x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]);b.push(u,v);
 }
 return [...solve(a,b),1];
}
function project(h,x,y){let z=h[6]*x+h[7]*y+h[8];return [(h[0]*x+h[1]*y+h[2])/z,(h[3]*x+h[4]*y+h[5])/z]}
function score(x,y){
 let r=Math.hypot(x,y);
 if(!Number.isFinite(r)||r>1)return {n:0,m:1,points:0,label:'Aus'};
 if(r<=.0374)return {n:25,m:2,points:50,label:'Doppel Bull'};
 if(r<=.0935)return {n:25,m:1,points:25,label:'Bull'};
 let angle=(Math.atan2(x,-y)*180/Math.PI+360)%360,n=order[Math.floor((angle+9)/18)%20];
 let m=r>=.9529?2:r>=.5824&&r<=.6294?3:1;
 return {n,m,points:n*m,label:(m===3?'Triple ':m===2?'Doppel ':'')+n};
}
function grayscale(rgba){
 let g=new Uint8Array(rgba.length/4);
 for(let i=0,j=0;i<rgba.length;i+=4,j++)g[j]=(rgba[i]*77+rgba[i+1]*150+rgba[i+2]*29)>>8;
 return g;
}
function boardMask(w,h,transform){
 let mask=new Uint8Array(w*h),count=0;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  let [u,v]=project(transform,(x+.5)/w,(y+.5)/h);
  if(u*u+v*v<=1){mask[y*w+x]=1;count++}
 }
 return {mask,count};
}
const modelURL='https://raw.githubusercontent.com/iambhabha/Dart-Vision/ec4f4daf264083a8fd4dda404d2bf17a7cfd4fb6/deepdarts_models/deepdarts_d1.tflite';
const modelHash='8bcaa21b54b053649a4b93929a5e97426e8d4f2eeeee3d749ef77a856df91a3b';
function calibrate(groups){
 if(!groups||groups.length!==5||groups.slice(1).some(g=>!g.length))return null;
 let pts=groups.slice(1).map(g=>[g[0].x,g[0].y]);
 if(pts.some(p=>p.some(v=>!Number.isFinite(v)||v<0||v>1)))return null;
 try{
  let ref=vision.reference,h=homography(pts,ref),inv=homography(ref,pts);
  let center=project(inv,0,0),ring=Array.from({length:32},(_,i)=>project(inv,Math.sin(i*Math.PI/16),-Math.cos(i*Math.PI/16)));
  if(center.some(v=>!Number.isFinite(v)||v<-.1||v>1.1)||ring.some(p=>p.some(v=>!Number.isFinite(v)||v<-.5||v>1.5)))return null;
  let area=Math.abs(ring.reduce((sum,p,i)=>{let q=ring[(i+1)%ring.length];return sum+p[0]*q[1]-q[0]*p[1]},0))/2;
  if(area<.025||area>1.5)return null;
  return {pts,h,inv};
 }catch{return null}
}
function openModelDB(){
 return new Promise((resolve,reject)=>{
  if(!globalThis.indexedDB){reject(Error('Lokaler Modellspeicher ist nicht verfügbar.'));return}
  let req=indexedDB.open('dart-arena-vision',1);
  req.onupgradeneeded=()=>req.result.createObjectStore('models');
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });
}
async function modelStore(mode,value){
 let db=await openModelDB();
 return new Promise((resolve,reject)=>{
  let tx=db.transaction('models',mode==='get'?'readonly':'readwrite'),store=tx.objectStore('models');
  let req=mode==='get'?store.get('deepdarts'):mode==='delete'?store.delete('deepdarts'):store.put(value,'deepdarts');
  tx.oncomplete=()=>{db.close();resolve(req.result)};tx.onerror=()=>{db.close();reject(tx.error)};
  tx.onabort=()=>{db.close();reject(tx.error||Error('Speichern fehlgeschlagen.'))};
 });
}
function checkModel(buffer){
 if(!(buffer instanceof ArrayBuffer)||buffer.byteLength<16||buffer.byteLength>100*1024*1024||
  String.fromCharCode(...new Uint8Array(buffer,4,4))!=='TFL3')throw Error('Bitte eine gültige .tflite-Datei auswählen.');
 return buffer;
}
let active=null;
function stop(){if(active){active.stop();active=null}}
function mount(root){
 stop();
 let stream=null,worker=null,raf=0,timer=0,dead=false,ready=false,running=false,busy=false,inFlight=false,modelInfo=null;
 let calibration=null,pending=null,stable=null,stableCount=0,seen=[],records=[],seq=0;
 let message='Zuerst ein DeepDarts-Modell laden, dann die Kamera starten.';
 let video=document.createElement('video');video.muted=true;video.playsInline=true;video.autoplay=true;video.setAttribute('playsinline','');
 root.innerHTML='<div class="card stack"><div class="row"><h2>Kamera-Test · DeepDarts</h2><button data-page="home">Startseite</button></div>'+
 '<p class="muted">Das Modell sucht vier Referenzpunkte und Dartspitzen im Kamerabild. Vorschläge müssen bestätigt werden.</p>'+
 '<div class="card stack"><h3>1. Modell einrichten</h3><p class="muted">Das Modell wird einmal lokal gespeichert. Das externe Beispiel stammt von GitHub. Seine Weitergaberechte sind nicht geklärt. Alternativ eine eigene passende TFLite-Datei auswählen.</p>'+
 '<div class="actions"><button class="primary" data-cam="download">Beispielmodell laden</button><button data-cam="import">Modell auswählen</button><input type="file" accept=".tflite" data-model-file hidden></div><p data-model-status role="status"></p></div>'+
 '<h3>2. Kamera starten</h3><p class="muted">Die ganze Scheibe mit guter Beleuchtung und der 20 oben ins Bild nehmen. Gerät möglichst ruhig halten.</p>'+
 '<div class="actions"><button class="primary" data-cam="start">Kamera starten</button><button data-cam="stop" disabled>Kamera stoppen</button></div>'+
 '<canvas class="camera-preview" aria-label="Kamerabild und erkannte Punkte"></canvas><p class="hint" role="status" data-cam-status></p>'+
 '<div class="actions"><button data-cam="pause" disabled>Erkennung pausieren</button><button data-cam="reset" disabled>Neue Aufnahme</button></div>'+
 '<div class="card stack"><h3 data-cam-result>Kein Treffer vorgeschlagen</h3><p class="muted">Bei Bedarf die tatsächliche Spitze im Bild antippen. Erst die Bestätigung zählt als Treffer.</p>'+
 '<div class="actions"><button class="primary" data-cam="confirm" disabled>Treffer bestätigen</button><button data-cam="reject" disabled>Verwerfen</button></div></div>'+
 '<h3>Testverlauf</h3><div class="list" data-cam-log></div><p class="muted">Kamerabilder bleiben auf diesem Gerät. Bei entfernten Darts „Neue Aufnahme“ drücken.</p></div>';
 let canvas=root.querySelector('canvas'),ctx=canvas.getContext('2d'),sample=document.createElement('canvas');
 sample.width=sample.height=800;let sampleCtx=sample.getContext('2d',{willReadFrequently:true});
 let status=root.querySelector('[data-cam-status]'),result=root.querySelector('[data-cam-result]'),modelStatus=root.querySelector('[data-model-status]');
 const button=name=>root.querySelector('[data-cam="'+name+'"]');
 function update(){
  if(dead)return;
  status.textContent=message;modelStatus.textContent=modelInfo?'Modell lokal gespeichert.':'Kein Modell gespeichert.';
  button('start').disabled=!modelInfo||!!stream||busy;button('stop').disabled=!stream;
  button('download').disabled=button('import').disabled=!!stream||busy;
  button('pause').disabled=!ready||!!pending;button('pause').textContent=running?'Erkennung pausieren':'Erkennung fortsetzen';
  button('reset').disabled=!ready;button('confirm').disabled=button('reject').disabled=!pending;
  result.textContent=pending&&calibration?'Vorschlag · '+score(...project(calibration.h,...pending)).label:'Kein Treffer vorgeschlagen';
  root.querySelector('[data-cam-log]').textContent=records.length?records.join(' · '):'Noch keine bestätigten Treffer.';
 }
 modelStore('get').then(v=>{if(!dead){modelInfo=v||null;update()}}).catch(e=>{message=e.message;update()});
 async function saveModel(buffer){
  checkModel(buffer);await modelStore('put',buffer);modelInfo=buffer;message='Modell gespeichert. Kamera kann gestartet werden.';
 }
 async function download(){
  busy=true;message='Beispielmodell wird von GitHub geladen …';update();
  try{
   let r=await fetch(modelURL);if(!r.ok)throw Error('Download fehlgeschlagen.');
   let b=checkModel(await r.arrayBuffer());
   if(!crypto.subtle)throw Error('Sichere Verbindung (HTTPS) erforderlich.');
   let digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
   if(digest!==modelHash)throw Error('Prüfsumme des Modells stimmt nicht.');
   await saveModel(b);
  }catch(e){message='Modell konnte nicht geladen werden. '+e.message}
  finally{busy=false;update()}
 }
 function stopStream(){
  running=ready=busy=inFlight=false;clearTimeout(timer);if(raf)cancelAnimationFrame(raf);raf=0;
  if(worker){worker.terminate();worker=null}
  if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;
  calibration=pending=stable=null;stableCount=0;
 }
 function dispose(){dead=true;stopStream();root.removeEventListener('click',click);canvas.removeEventListener('click',tap);
  root.querySelector('[data-model-file]').removeEventListener('change',importFile);document.removeEventListener('visibilitychange',visibility)}
 active={stop:dispose};
 function visibility(){if(document.hidden&&stream){stopStream();message='Kamera im Hintergrund gestoppt. Bitte erneut starten.';update()}}
 document.addEventListener('visibilitychange',visibility);
 function draw(){
  if(dead||!stream)return;
  if(video.readyState>=2){
   ctx.drawImage(video,0,0,canvas.width,canvas.height);
   let size=Math.max(9,canvas.width/65);
   function mark(x,y,color,label){ctx.strokeStyle=color;ctx.fillStyle=color;ctx.lineWidth=3;ctx.beginPath();
    ctx.arc(x*canvas.width,y*canvas.height,size,0,Math.PI*2);ctx.stroke();ctx.font='bold '+size*1.5+'px system-ui';ctx.fillText(label,x*canvas.width+size,y*canvas.height-size)}
   if(calibration){
    ctx.strokeStyle='#52e0ad';ctx.lineWidth=2;ctx.beginPath();
    for(let i=0;i<=100;i++){let a=i*Math.PI/50,[x,y]=project(calibration.inv,Math.sin(a),-Math.cos(a));if(i===0)ctx.moveTo(x*canvas.width,y*canvas.height);else ctx.lineTo(x*canvas.width,y*canvas.height)}ctx.stroke();
    calibration.pts.forEach((p,i)=>mark(...p,'#52e0ad','R'+(i+1)));
   }
   if(pending)mark(...pending,'#ffcf59','?');
  }
  raf=requestAnimationFrame(draw);
 }
 function schedule(){clearTimeout(timer);if(running&&ready&&!pending&&!inFlight)timer=setTimeout(scan,1500)}
 function scan(){
  if(!running||!ready||pending||!worker||video.readyState<2){schedule();return}
  sampleCtx.drawImage(video,0,0,800,800);
  let image=sampleCtx.getImageData(0,0,800,800);inFlight=true;worker.postMessage({type:'scan',id:++seq,buffer:image.data.buffer},[image.data.buffer]);
 }
 function receive(groups){
  let cal=calibrate(groups);calibration=cal;
  if(!cal){stable=null;stableCount=0;message='Vier Referenzpunkte nicht sicher erkannt. Ganze Scheibe und Beleuchtung prüfen.';update();schedule();return}
  let candidate=groups[0].find(g=>{
   let p=project(cal.h,g.x,g.y);
   return Math.hypot(...p)<1.3&&!seen.some(old=>Math.hypot(old[0]-p[0],old[1]-p[1])<.045);
  });
  if(candidate){
   let p=project(cal.h,candidate.x,candidate.y);
   if(stable&&Math.hypot(p[0]-stable[0],p[1]-stable[1])<.035)stableCount++;else stableCount=1;
   stable=p;
   if(stableCount>=2){pending=[candidate.x,candidate.y];running=false;message='Trefferspitze erkannt. Vorschlag prüfen und bestätigen.';update();return}
  }else{stable=null;stableCount=0}
  message='Scheibe erkannt. Warte auf eine neue Dartspitze.';update();schedule();
 }
 async function start(){
  if(!navigator.mediaDevices?.getUserMedia){message='Kamera benötigt HTTPS und einen unterstützten Browser.';update();return}
  busy=true;message='Kamerafreigabe anfragen …';update();
  try{
   let got=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
   if(dead){got.getTracks().forEach(t=>t.stop());return}
   stream=got;video.srcObject=got;await video.play();if(dead){stopStream();return}
   canvas.width=Math.min(960,video.videoWidth);canvas.height=Math.round(canvas.width*video.videoHeight/video.videoWidth);
   if(!canvas.width||!canvas.height)throw Error('Kein Kamerabild.');
   worker=new Worker('detector-worker.js');
   worker.onmessage=e=>{
    if(dead||!worker)return;
    let m=e.data;
    if(m.type==='ready'){busy=false;ready=running=true;message='Modell geladen. Scheibe wird geprüft …';update();schedule()}
    else if(m.type==='result'){inFlight=false;if(running)receive(m.groups);else schedule()}
    else if(m.type==='error'){inFlight=false;running=false;busy=false;message='Modellfehler: '+m.message;update()}
   };
   worker.onerror=()=>{running=false;busy=false;message='Bilderkennung konnte nicht gestartet werden. Browser und Modell prüfen.';update()};
   message='Lokales Erkennungsmodell wird vorbereitet …';update();raf=requestAnimationFrame(draw);
   let buffer=modelInfo.slice(0);worker.postMessage({type:'init',buffer},[buffer]);
  }catch(e){stopStream();message='Kamera konnte nicht gestartet werden. '+e.message;update()}
 }
 function tap(e){
  if(!pending||!calibration)return;
  let r=canvas.getBoundingClientRect();pending=[Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))];update();
 }
 async function importFile(e){
  let file=e.target.files?.[0];if(!file)return;
  busy=true;update();try{await saveModel(await file.arrayBuffer())}catch(err){message=err.message}finally{busy=false;e.target.value='';update()}
 }
 async function click(e){
  let b=e.target.closest('[data-cam]');if(!b||b.disabled)return;
  switch(b.dataset.cam){
   case 'download':await download();return;
   case 'import':root.querySelector('[data-model-file]').click();return;
   case 'start':await start();return;
   case 'stop':stopStream();message='Kamera gestoppt.';break;
   case 'pause':running=!running;stable=null;stableCount=0;clearTimeout(timer);message=running?'Erkennung fortgesetzt.':'Erkennung pausiert.';if(running)schedule();break;
   case 'reset':pending=stable=null;stableCount=0;seen=[];records=[];running=true;message='Neue Aufnahme. Bitte Darts entfernen.';schedule();break;
   case 'confirm':if(pending&&calibration){
    let p=project(calibration.h,...pending),hit=score(...p);seen.push(p);records.unshift(hit.label+' · '+hit.points+' Punkte');
    pending=stable=null;stableCount=0;running=true;message='Bestätigt. Warte auf den nächsten Dart.';schedule();
   }break;
   case 'reject':if(pending&&calibration){seen.push(project(calibration.h,...pending));pending=stable=null;stableCount=0;running=true;message='Vorschlag verworfen.';schedule()}break;
  }
  update();
 }
 root.addEventListener('click',click);canvas.addEventListener('click',tap);
 root.querySelector('[data-model-file]').addEventListener('change',importFile);update();
}
return {order,anchors,homography,project,score,grayscale,boardMask,calibrate,checkModel,mount,stop};
});

;
const E=DartEngine, $=s=>document.querySelector(s), app=$('#app'), modal=$('#modal');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const defaults={players:[{name:'Spieler 1',bot:0},{name:'Spieler 2',bot:0}],history:[],settings:{speech:true,callerVersion:1},game:null};
let data;try{data={...defaults,...JSON.parse(localStorage.getItem('dart-arena-v1')||'{}')}}catch{data=defaults}
if(!data.settings) data.settings={};
if(!data.settings.callerVersion){data.settings.speech=true;data.settings.callerVersion=1;try{localStorage.setItem('dart-arena-v1',JSON.stringify(data))}catch{}}
if(!data.settings.femaleVoiceVersion){data.settings.voiceURI='';data.settings.femaleVoiceVersion=1;try{localStorage.setItem('dart-arena-v1',JSON.stringify(data))}catch{}}
let page='home',undo=[],selectedMode='X01',mult=1,inputMode='board',botTimer=null,room=null,pollTimer=null,tv=false,setupSelection=[],setupNames={},tournament=null,speechBatch=null,botWaitSince=0,lastTap={key:'',at:0};
function save(){try{localStorage.setItem('dart-arena-v1',JSON.stringify(data))}catch{}}
let toastTimer;function toast(t){$('#toast').textContent=t;$('#toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),2500)}
function say(t,force=false){
 if((!data.settings.speech&&!force)||!('speechSynthesis' in window)||!window.SpeechSynthesisUtterance)return;
 if(speechBatch){speechBatch.push(t);return}
 try{
  let u=new window.SpeechSynthesisUtterance(t),voice=preferredVoice();
  u.lang=voice?.lang||'de-DE';if(voice)u.voice=voice;
  u.rate=Number(data.settings.rate)||0.92;u.pitch=Number(data.settings.pitch)||1;
  if(force)window.speechSynthesis.cancel();window.speechSynthesis.speak(u);
 }catch{}
}
function batchSpeech(fn){
 if(speechBatch)return fn();
 speechBatch=[];
 try{return fn()}finally{let parts=speechBatch;speechBatch=null;if(parts.length)say(parts.map(t=>/[.!?]$/.test(t)?t:t+'.').join(' '))}
}
function germanVoices(){
 if(!window.speechSynthesis?.getVoices)return [];
 return window.speechSynthesis.getVoices().filter(v=>/^de(?:[-_]|$)/i.test(v.lang)).sort((a,b)=>voiceRank(b)-voiceRank(a)||a.name.localeCompare(b.name));
}
function voiceRank(v){
 let name=v.name||'',rank=0;
 if(/female|weiblich|anna|katja|hedda|marlene|vicki|vicky|petra|amala|seraphina|helena|lena|maria|susan|sabine|stefanie|jenny|lotte|miriam|claudia|elke|viktoria/i.test(name))rank+=20;
 if(/male|männlich|conrad|florian|hans|stefan|daniel|markus|thomas|andreas|jonas/i.test(name)&&!/female/i.test(name))rank-=15;
 if(/natural|neural|premium|enhanced|online/i.test(name))rank+=5;
 if(/google|katja|conrad|seraphina|florian|anna|helena/i.test(name))rank+=2;
 if(/^de[-_]de$/i.test(v.lang))rank+=2;
 if(v.localService)rank+=1;
 return rank;
}
function preferredVoice(){
 let voices=germanVoices();
 return voices.find(v=>v.voiceURI===data.settings.voiceURI)||voices[0]||null;
}
function spokenNumber(n){
 let small=['null','eins','zwei','drei','vier','fünf','sechs','sieben','acht','neun','zehn','elf','zwölf','dreizehn','vierzehn','fünfzehn','sechzehn','siebzehn','achtzehn','neunzehn'];
 let tens=['','','zwanzig','dreißig','vierzig','fünfzig','sechzig','siebzig','achtzig','neunzig'];
 if(n<20)return small[n]||String(n);
 if(n<100){let unit=n%10;return (unit?(unit===1?'ein':small[unit])+'und':'')+tens[Math.floor(n/10)]}
 if(n<1000){let h=Math.floor(n/100),rest=n%100;return (h===1?'ein':small[h])+'hundert'+(rest?spokenNumber(rest):'')}
 return String(n);
}
function announceHit(n,m){
 let label=n===0?'Aus':n===25?(m===2?'Doppel Bull':'Bull'):
  (m===3?'Triple ':m===2?'Doppel ':'')+spokenNumber(n);
 say(label.charAt(0).toUpperCase()+label.slice(1)+'.');
}
function announceTurn(s,phrase='ist am Zug'){
 if(!s||s.done)return;
 let p=s.players[s.current];
 batchSpeech(()=>{
  say(p.name+' '+phrase+'.');
  if(s.opts.mode==='X01'&&data.settings.restSpeech!==false&&p.score>0&&p.score<180)
   say('Rest '+spokenNumber(p.score)+'.');
 });
}
function announceOutcome(s,before){
 if(s.opts.mode!=='X01')return;
 if(s.done||s.leg!==before.leg||s.set!==before.set){say('Ausgecheckt.');return}
 if(s.visit.length===0&&s.log[0]?.includes('Überworfen'))say('Überworfen.');
}
function turnBefore(s){return {leg:s.leg,set:s.set}}
function announceRemoteTurn(before,after){
 if(!before||!after||before.done)return;
 if(after.done){say(after.winner===null?'Spiel beendet, unentschieden':after.players[after.winner].name+' gewinnt');return}
 if(before.current!==after.current||before.leg!==after.leg||before.set!==after.set||
    (after.visit.length===0&&(before.visit.length>0||before.log[0]!==after.log[0]))){
  announceTurn(after);
 }
}
function go(p){if(page==='camera'&&p!=='camera')globalThis.DartCamera?.stop();page=p;delete modal.dataset.board;modal.open&&modal.close();render()}
function dialog(html){modal.innerHTML=html;if(!modal.open)modal.showModal()}
function closeButton(){return '<button type="button" data-act="close">Schließen</button>'}
function render(){
 document.body.classList.toggle('tv',tv);
 document.body.classList.toggle('playing',page==='game'&&!!data.game&&!data.game.done&&!tv);
 $('#nav').querySelectorAll('button').forEach(b=>b.classList.toggle('active',b.dataset.page===page));
 $('#connection').textContent=room?'● Online · '+room.code:'● Lokal bereit';
 clearTimeout(botTimer);
 if(tv){renderGame();return}
 if(page==='camera'){
  app.innerHTML='<div id="camera-test"></div>';
  try{
   if(!globalThis.DartCamera)throw Error('Kamera-Modul fehlt');
   globalThis.DartCamera.mount($('#camera-test'));
  }catch(err){
   console.error('Kamera-Test konnte nicht geöffnet werden',err);
   app.innerHTML='<div class="card stack"><h2>Kamera-Test konnte nicht geöffnet werden</h2><p>Bitte die App mit Internet erneut laden.</p><button data-page="camera">Erneut versuchen</button><button data-page="home">Startseite</button></div>';
  }
  return;
 }
 if(page==='home')home();else if(page==='players')playersPage();else if(page==='stats')statsPage();else if(page==='settings')settingsPage();else if(page==='game')renderGame();else if(page==='tournament')tournamentPage();else if(page==='lobby')lobby();
 if(modal.dataset.board&&modal.open)refreshBoardDialog();
}
const descriptions={'X01':'301, 501 oder 701 · Legs & Sets','Cricket':'Zahlen schließen und Punkte sammeln','Tactics':'Cricket mit 13 und 14','Highscore':'In 10 Runden möglichst hoch punkten','Elimination':'Punkte sammeln, niedrigste scheiden aus','Killer':'Markiere Ziele und treffe Gegner','Shanghai':'Zahlen 1–7 und Shanghai-Finish','Shooter':'Triff das Rundenziel','Splitscore':'Ziel treffen oder Punkte halbieren','1 bis 20':'Zahlen der Reihe nach treffen','Around the Clock':'Von 1 bis 20 im Uhrzeigersinn','Scram':'Cricket mit gemeinsamen Zielen','Tic Tac Toe':'Fülle eine Dreierreihe'};
const icons=['◎','✕','▦','★','⇣','♜','◇','⌖','◐','①','◷','▤','▦'];
function home(){
 app.innerHTML='<section class="hero"><div class="copy"><div class="eyebrow">Deine Dart-Zentrale</div><h1>Spiel starten.</h1><p>Trainiere, spiele gegen Freunde und behalte deine Fortschritte im Blick.</p></div><svg class="art" viewBox="0 0 200 200" aria-hidden="true"><g fill="none" stroke="#52e0ad"><circle cx="100" cy="100" r="87" stroke-width="2"/><circle cx="100" cy="100" r="70" stroke-width="12" stroke-dasharray="11 11"/><circle cx="100" cy="100" r="49" stroke-width="2"/><circle cx="100" cy="100" r="34" stroke-width="8" stroke-dasharray="10 10"/><circle cx="100" cy="100" r="13" stroke-width="6"/><path d="M100 100L169 31 M151 49L149 26 165 12 169 31 189 35 174 49Z" stroke-width="5" stroke-linejoin="round"/></g></svg></section>'+
 (data.game&&!data.game.done?'<section class="section card row"><div><h3>Spiel fortsetzen</h3><p class="muted">'+esc(data.game.opts.mode)+' · '+esc(data.game.players[data.game.current].name)+' am Zug</p></div><button class="primary" data-act="resume">Fortsetzen</button></section>':'')+
 '<section class="section"><div class="sectionhead"><h2>Spielmodi</h2><span class="pill">'+E.modes.length+' Modi</span></div><div class="grid">'+E.modes.map((m,i)=>'<button class="mode" data-mode="'+esc(m)+'"><span class="symbol">'+icons[i]+'</span><strong>'+esc(m)+'</strong><small>'+esc(descriptions[m])+'</small></button>').join('')+'</div></section>'+
 '<section class="section"><h2>Gemeinsam spielen</h2><div class="actions" style="margin-top:12px"><button data-act="online">Online-Raum</button><button data-act="tournament">Turnier erstellen</button>'+(tournament?'<button data-act="tournamentpage">Turnier fortsetzen</button>':'')+'</div></section>'+
 '<section class="section"><h2>Kamera</h2><p class="muted">Treffererkennung ausprobieren.</p><button data-page="camera" style="margin-top:10px">Kamera-Test öffnen</button></section>';
}
function setup(mode){
 selectedMode=mode;setupSelection=data.players.map((_,i)=>i);setupNames={};
 if(!setupSelection.length)setupSelection=[0];
 showSetup();
}
function showSetup(){
 dialog('<form id="setupForm" class="stack"><div class="row"><h2>'+esc(selectedMode)+'</h2><button type="button" data-act="close">×</button></div>'+
 '<label>Mitspieler und Namen</label><div class="list">'+data.players.map((p,i)=>'<div class="nameedit"><input type="checkbox" name="player" aria-label="Spieler auswählen" value="'+i+'" '+(setupSelection.includes(i)?'checked':'')+'><input name="alias'+i+'" aria-label="Spielername" maxlength="32" value="'+esc(setupNames[i]??p.name)+'">'+(p.bot?'<small class="muted">Bot '+p.bot+'</small>':'')+'</div>').join('')+'</div>'+
 '<div class="actions"><button type="button" data-act="quickplayer">+ Gast</button><button type="button" data-act="quickbot">+ Bot</button></div>'+
 (selectedMode==='X01'?'<div class="fields"><label>Startpunkte<select name="start">'+[101,201,301,501,701,901].map(n=>'<option '+(n===501?'selected':'')+'>'+n+'</option>').join('')+'</select></label><label>Out<select name="out"><option>Double</option><option>Straight</option><option>Master</option></select></label><label>Legs pro Set<input name="legs" type="number" min="1" max="20" value="1"></label><label>Gewinnsets<input name="sets" type="number" min="1" max="10" value="1"></label></div>':'<p class="muted">'+esc(descriptions[selectedMode])+'</p>')+
 '<button class="primary" type="submit">Spiel starten</button></form>');
}
function nextStarter(names){
 let labels=names.map(p=>typeof p==='string'?p:p.name);
 let key=JSON.stringify([...labels].sort()),last=data.startRotations?.find(r=>r.key===key)?.name;
 let previous=labels.indexOf(last),index=previous<0?0:(previous+1)%labels.length;
 return {key,index,name:labels[index]};
}
function rememberStarter(rotation){
 data.startRotations=[rotation,...(data.startRotations||[]).filter(r=>r.key!==rotation.key)].slice(0,100);
}
function start(names,opts){
 let rotation=nextStarter(names);
 data.game=E.create(names,{...opts,startIndex:rotation.index});rememberStarter(rotation);
 undo=[];room=null;stopPolling();save();go('game');announceTurn(data.game,'beginnt');
}
async function rematch(){
 let s=data.game;if(!s?.done)return;
 if(room){if(room.host)await roomAction({type:'rematch'});return}
 let opts={...s.opts};delete opts.tournamentIndex;
 start(s.players.map(p=>({name:p.name,bot:p.bot})),opts);
}
function playersPage(){
 app.innerHTML='<div class="sectionhead"><div><div class="eyebrow">Profile</div><h2>Spieler</h2></div><button class="primary" data-act="addplayer">+ Spieler</button></div><div class="list">'+data.players.map((p,i)=>'<div class="card row"><div><h3>'+esc(p.name)+'</h3><p class="muted">'+(p.bot?'Computer · Stufe '+p.bot:'Mensch')+'</p></div><div class="actions"><button data-edit="'+i+'">Bearbeiten</button><button class="danger" data-remove="'+i+'">Löschen</button></div></div>').join('')+'</div>';
}
function playerDialog(i=null,bot=false){
 let p=i===null?{name:bot?'Bot '+(data.players.length+1):'',bot:bot?3:0}:data.players[i];
 dialog('<form id="playerForm" class="stack" data-index="'+(i===null?'':i)+'"><h2>'+(i===null?'Spieler hinzufügen':'Spieler bearbeiten')+'</h2><label>Name<input name="name" required maxlength="32" value="'+esc(p.name)+'"></label><label>Spielertyp<select name="bot"><option value="0">Mensch</option>'+Array.from({length:7},(_,k)=>'<option value="'+(k+1)+'" '+(p.bot===k+1?'selected':'')+'>Bot · Stufe '+(k+1)+'</option>').join('')+'</select></label><div class="actions"><button class="primary">Speichern</button>'+closeButton()+'</div></form>');
}
function renameDialog(i){
 if(room||!data.game)return;
 let p=data.game.players[i],profile=data.players.find(q=>q.name===p.name&&q.bot===p.bot);
 dialog('<form id="renameForm" class="stack" data-index="'+i+'"><h2>Spieler umbenennen</h2><label>Name<input name="name" required maxlength="32" value="'+esc(p.name)+'"></label>'+
 (profile?'<label class="row">Auch im Spielerprofil speichern <input type="checkbox" name="profile" checked></label>':'')+
 '<div class="actions"><button class="primary">Speichern</button>'+closeButton()+'</div></form>');
}
function renameInGame(i,name,saveProfile){
 let s=data.game,p=s.players[i],old=p.name;
 if(s.players.some((q,j)=>j!==i&&q.name===name))throw Error('Dieser Name spielt bereits mit');
 let profile=data.players.find(q=>q.name===old&&q.bot===p.bot);
 if(saveProfile&&data.players.some(q=>q!==profile&&q.name===name))throw Error('Dieses Spielerprofil existiert bereits');
 p.name=name;if(saveProfile&&profile)profile.name=name;
 undo=undo.map(raw=>{let g=JSON.parse(raw);if(g.players[i])g.players[i].name=name;return JSON.stringify(g)});
 if(tournament&&s.opts.tournamentIndex!==undefined){
  tournament.names=tournament.names.map(n=>n===old?name:n);
  tournament.matches.forEach(m=>{for(let k of ['a','b','winner'])if(m[k]===old)m[k]=name});
  persistTournament();
 }
 save();modal.close();render();if(s.current===i&&!s.done)say(name+' ist am Zug');
}
function statsPage(){
 let rows=data.history;
 let totals={};for(let g of rows.filter(g=>g.mode==='X01'))for(let p of g.players){
  let t=totals[p.name]||(totals[p.name]={matches:0,wins:0,points:0,darts:0,attempts:0,checkouts:0});
  t.matches++;t.wins+=g.winner===p.name?1:0;for(let k of ['points','darts','attempts','checkouts'])t[k]+=p[k]||0;
 }
 let comparison=Object.keys(totals).length?'<section class="section"><h2>X01 · Spielervergleich</h2><div class="card scroll"><table><tr><th>Spieler</th><th>Matches</th><th>Siege</th><th>Average</th><th>Checkout</th></tr>'+Object.entries(totals).map(([n,t])=>'<tr><td>'+esc(n)+'</td><td>'+t.matches+'</td><td>'+t.wins+'</td><td>'+(t.darts?t.points*3/t.darts:0).toFixed(1)+'</td><td>'+(t.attempts?(100*t.checkouts/t.attempts).toFixed(1)+' %':'–')+'</td></tr>').join('')+'</table></div><p class="muted">Checkout-Quote zählt Darts bei einem möglichen Ein-Dart-Double als Versuche.</p></section>':'';
 app.innerHTML='<div class="sectionhead"><div><div class="eyebrow">Spielverlauf</div><h2>Statistik</h2></div></div>'+
 (rows.length?'<div class="grid"><div class="card"><p class="muted">Matches</p><h1>'+rows.length+'</h1></div><div class="card"><p class="muted">Geworfene Darts</p><h1>'+rows.reduce((a,g)=>a+g.players.reduce((b,p)=>b+p.darts,0),0)+'</h1></div></div>'+comparison+'<section class="section"><h2>Letzte Matches</h2><div class="list">'+rows.slice(0,100).map(g=>'<div class="card"><div class="row"><h3>'+esc(g.mode)+'</h3><small class="muted">'+new Date(g.date).toLocaleString('de-DE')+'</small></div><div class="scroll"><table><tr><th>Spieler</th><th>Average*</th><th>Darts</th><th>High</th></tr>'+g.players.map(p=>'<tr><td>'+esc(p.name)+(g.winner===p.name?' 🏆':'')+'</td><td>'+(p.darts?p.points/p.darts*3:0).toFixed(1)+'</td><td>'+p.darts+'</td><td>'+p.high+'</td></tr>').join('')+'</table></div></div>').join('')+'</div><p class="muted">* Drei-Dart-Durchschnitt aus eingegebenen Wurfwerten.</p></section>':'<div class="card"><p class="muted">Nach deinem ersten abgeschlossenen Match erscheinen hier die Statistiken.</p></div>');
}
function settingsPage(){
 let voices=germanVoices(),rate=data.settings.rate||0.92,pitch=data.settings.pitch||1;
 app.innerHTML='<div class="sectionhead"><h2>Optionen</h2></div><div class="card stack"><h3>Sprachausgabe</h3><label class="row">Spieler und Spielverlauf ansagen <input id="speechSetting" type="checkbox" '+(data.settings.speech?'checked':'')+'></label>'+
 '<label class="row">Rest unter 180 beim Zugbeginn ansagen <input id="restSpeechSetting" type="checkbox" '+(data.settings.restSpeech!==false?'checked':'')+'></label>'+
 '<label>Deutsche Stimme<select id="voiceSetting"><option value="">Frauenstimme automatisch'+(voices[0]?' · '+esc(voices[0].name):'')+'</option>'+
 voices.map(v=>'<option value="'+esc(v.voiceURI)+'" '+(data.settings.voiceURI===v.voiceURI?'selected':'')+'>'+esc(v.name)+(v.localService?' · lokal':'')+'</option>').join('')+'</select></label>'+
 '<p class="muted">Die App bevorzugt eine Frauenstimme, sofern sie am Stimmnamen erkennbar ist. Verfügbare Stimmen hängen von Browser und Gerät ab.</p>'+
 '<label>Sprechtempo <span id="rateValue">'+Number(rate).toFixed(2)+'</span><input id="rateSetting" type="range" min="0.7" max="1.3" step="0.05" value="'+rate+'"></label>'+
 '<label>Tonhöhe <span id="pitchValue">'+Number(pitch).toFixed(2)+'</span><input id="pitchSetting" type="range" min="0.7" max="1.3" step="0.05" value="'+pitch+'"></label>'+
 '<button data-act="testspeech">Ansage testen</button></div><div class="card stack section"><h3>Daten</h3><button data-act="export">Daten exportieren</button><label>Daten importieren<input id="importFile" type="file" accept="application/json"></label><button data-act="online">Online-Raum</button><p class="muted">Daten werden auf diesem Gerät im Browser gespeichert.</p></div>';
}
function board(){
 const cx=150,cy=150,rad=a=>a*Math.PI/180,pt=(r,a)=>[cx+r*Math.sin(rad(a)),cy-r*Math.cos(rad(a))].join(' ');
 function wedge(r1,r2,a,b){return 'M '+pt(r1,a)+' L '+pt(r2,a)+' A '+r2+' '+r2+' 0 0 1 '+pt(r2,b)+' L '+pt(r1,b)+' A '+r1+' '+r1+' 0 0 0 '+pt(r1,a)+' Z'}
 let out='<svg class="dartboard" viewBox="0 0 300 300" aria-label="Interaktive Dartscheibe, schwarzer Rand zählt als Aus"><rect width="300" height="300" fill="transparent" data-n="0" data-m="1"/><circle cx="150" cy="150" r="148" fill="#222326" stroke="#516174" stroke-width="2" data-n="0" data-m="1" aria-label="Aus"/>';
 E.order.forEach((n,i)=>{
  let a=i*18-9,b=a+18,alt=i%2,parts=[[20,61,1],[61,79,3],[79,103,1],[103,122,2]];
  parts.forEach(([r1,r2,m])=>{let fill=m===1?(alt?'#e7d5ad':'#252b2e'):(alt?'#23876c':'#bd4148');out+='<path data-n="'+n+'" data-m="'+m+'" d="'+wedge(r1,r2,a,b)+'" fill="'+fill+'" stroke="#65716e" stroke-width=".7"/>'});
  let [x,y]=pt(134,i*18).split(' ');out+='<text x="'+x+'" y="'+y+'">'+n+'</text>';
 });
 out+='<circle data-n="25" data-m="1" cx="150" cy="150" r="20" fill="#23876c" stroke="#65716e"/><circle data-n="25" data-m="2" cx="150" cy="150" r="9" fill="#bd4148" stroke="#65716e"/></svg>';return out;
}
function refreshBoardDialog(){
 let s=data.game;
 if(!s||s.done||page!=='game'){delete modal.dataset.board;if(modal.open)modal.close();return}
 let p=s.players[s.current],enabled=!p.bot&&(!room||room.seat===s.current);
 modal.innerHTML='<div class="stack"><div class="row"><div><div class="eyebrow">Große Dartscheibe</div><h2>'+esc(p.name)+' ist am Zug</h2></div><button data-act="close">Schließen</button></div>'+
 '<div class="boardwrap">'+board()+'</div><div class="row"><div class="actions">'+[0,1,2].map(i=>'<span class="chip">'+(s.visit[i]?E.label(s.visit[i]):'Dart '+(i+1))+'</span>').join('')+'</div>'+
 '<div class="actions"><button data-n="0" data-m="1" '+(!enabled?'disabled':'')+'>Daneben</button><button data-act="pass" '+(!enabled?'disabled':'')+'>Aufnahme beenden</button><button data-act="undo" '+(!undo.length&&!room?'disabled':'')+'>Zurück</button></div></div></div>';
}
function openBoardDialog(){
 modal.dataset.board='1';refreshBoardDialog();if(modal.dataset.board&&!modal.open)modal.showModal();
}
function renderGame(){
 let s=data.game;if(!s){go('home');return}
 let mode=s.opts.mode,p=s.players[s.current],x=mode==='X01';
 let cards='<div class="scorecards">'+s.players.map((q,i)=>'<div class="scorecard '+(i===s.current&&!s.done?'current':'')+'"><h3>'+esc(q.name)+(q.bot?' 🤖':'')+'</h3><div class="number">'+(mode==='Killer'?q.life:q.score)+'</div><small>'+(x?'Legs '+q.legs+' · Sets '+q.sets:mode==='Killer'?'Leben · Ziel '+s.targets[i]+' · Markiert '+q.hit+'/3':mode==='Elimination'&&q.life===0?'Ausgeschieden':'Darts '+q.darts)+'</small></div>').join('')+'</div>';
 if(tv){app.innerHTML='<div class="eyebrow">Dart Alkoholigens · '+esc(mode)+'</div>'+cards+'<p class="muted">'+(s.done?'Spiel beendet':esc(p.name)+' am Zug')+'</p>';return}
 let route=x&&!s.done?E.routes(p.score,s.opts.out,3-s.visit.length):null;
 let head='<div class="sectionhead"><div><div class="eyebrow">'+esc(mode)+(x?' · Satz '+s.set+' · Leg '+s.leg:' · Runde '+s.round)+'</div><h2>'+(s.done?(s.winner===null?'Unentschieden':esc(s.players[s.winner].name)+' gewinnt'):esc(p.name)+' ist am Zug')+'</h2></div><div class="actions">'+(!room?'<button data-act="renames">Namen ändern</button>':'')+'<button data-act="tv">▣ TV</button><button data-act="exitgame">Startseite</button></div></div>';
 let marks=['Cricket','Tactics','Scram'].includes(mode)?'<div class="card section"><h3>Cricket-Tabelle</h3><div class="scroll"><table><tr><th>Zahl</th>'+s.players.map(q=>'<th>'+esc(q.name)+'</th>').join('')+'</tr>'+[...E.cricket,...(mode==='Tactics'?[13,14]:[])].map(n=>'<tr><td>'+n+'</td>'+s.players.map(q=>'<td>'+('●'.repeat(q.marks[n]||0)||'–')+'</td>').join('')+'</tr>').join('')+'</table></div></div>':'';
 let special=mode==='Tic Tac Toe'?'<div class="card section"><h3>Spielfeld</h3><div class="numgrid">'+s.grid.map((v,i)=>'<div class="mark">'+(v===null?i+1:esc(s.players[v].name))+'</div>').join('')+'</div><p class="muted">Triff eine freie Zahl von 1 bis 9.</p></div>':'';
 let enabled=!s.done&&!p.bot&&(!room||room.seat===s.current);
 let inputTabs='<div class="tabs">'+['board','keys','total'].map((m,i)=>'<button data-input="'+m+'" class="'+(inputMode===m?'selected':'')+'">'+['Scheibe','Tasten','Summe'][i]+'</button>').join('')+'</div>';
 let entry='<div class="card stack arena-entry">'+
 (inputMode==='board'?'<div class="boardwrap">'+board()+'</div>':
 inputMode==='keys'?'<div class="tabs">'+[1,2,3].map((m,i)=>'<button data-mult="'+m+'" class="'+(mult===m?'selected':'')+'">'+['Single','Double','Triple'][i]+'</button>').join('')+'</div><div class="numgrid">'+Array.from({length:20},(_,i)=>'<button data-n="'+(i+1)+'">'+(i+1)+'</button>').join('')+'<button data-n="25" data-m="1">Bull 25</button><button data-n="25" data-m="2">Bull 50</button><button data-n="0" data-m="1">Miss</button></div>':
 '<form id="totalForm" class="stack"><label>Aufnahmepunkte<input name="total" type="number" min="0" max="180" required></label><p class="muted">Summeneingabe ist für X01 und Highscore verfügbar.</p><button class="primary" '+(!['X01','Highscore'].includes(mode)?'disabled':'')+'>Übernehmen</button></form>')+'</div>';
 let info='<div class="card stack arena-info"><h3>Eingabe</h3>'+inputTabs+
 (inputMode==='board'?'<button data-act="bigboard">⛶ Großansicht</button>':'')+
 '<h3>Aktuelle Aufnahme</h3><div class="actions">'+[0,1,2].map(i=>'<span class="chip">'+(s.visit[i]?E.label(s.visit[i]):'Dart '+(i+1))+'</span>').join('')+'</div>'+
 (route?'<div class="hint">Checkout · '+route.map(E.label).join(' → ')+'</div>':'')+
 (['1 bis 20','Around the Clock'].includes(mode)?'<div class="hint">Ziel: '+p.target+'</div>':'')+
 (['Shanghai','Splitscore','Shooter'].includes(mode)?'<div class="hint">Rundenziel: '+(mode==='Splitscore'?21-s.round:s.round)+'</div>':'')+
 (mode==='Scram'?'<div class="hint">'+esc(s.players[s.scramPhase].name)+' schließt die Zahlen</div>':'')+
 '<div class="actions"><button data-n="0" data-m="1" '+(!enabled?'disabled':'')+'>Miss</button><button data-act="pass" '+(!enabled?'disabled':'')+'>Aufnahme beenden</button><button data-act="undo" '+(!undo.length&&!room?'disabled':'')+'>↶ Zurück</button></div>'+
 ('webkitSpeechRecognition' in window||'SpeechRecognition' in window?'<button data-act="voice">♩ Spracheingabe</button>':'')+
 '<p class="muted">'+(p.bot?'Computer spielt …':room&&!enabled?'Warte auf den anderen Spieler …':'Eingabe bereit')+'</p>'+
 '<h3>Spielverlauf</h3><div class="list">'+s.log.slice(0,7).map(l=>'<div class="listrow muted">'+esc(l)+'</div>').join('')+'</div></div>';
 let finished='<div class="card row"><h3>Match abgeschlossen</h3><div class="actions">'+(undo.length?'<button data-act="undo">↶ Zurück</button>':'')+(s.opts.tournamentIndex!==undefined?'<button data-act="tournamentpage">Zum Turnier</button>':'')+
 (!room||room.host?'<button class="primary" data-act="rematch">Revanche</button>':'<span class="muted">Gastgeber kann Revanche starten.</span>')+
 '<button data-act="newgame">Neues Spiel</button></div></div>';
 app.innerHTML=s.done?head+cards+marks+special+finished:
 '<div class="arena-layout"><section class="arena-board controls" aria-label="Dart-Eingabe">'+entry+'</section><aside class="arena-sidebar">'+head+cards+marks+special+info+'</aside></div>';
 if(p.bot&&!s.done&&!room)botTimer=setTimeout(botMove,650);
}
function snapshot(){undo.push(JSON.stringify(data.game));if(undo.length>200)undo.shift()}
function finishCheck(wasDone){
 let s=data.game;if(s.done&&!wasDone){let winner=s.winner===null?null:s.players[s.winner].name;
 data.history.unshift({mode:s.opts.mode,date:new Date().toISOString(),winner,players:JSON.parse(JSON.stringify(s.players))});
 data.history=data.history.slice(0,500);say(winner?winner+' gewinnt':'Unentschieden');
 if(tournament&&tournament.active!==null&&s.opts.tournamentIndex===tournament.active){let match=tournament.matches[tournament.active];match.winner=s.winner===null?match.a:(s.players[s.winner].name);tournament.active=null;persistTournament();if(s.winner===null)toast('Unentschieden · Erster Spieler gewinnt laut Turnierregel')}
 }else if(!s.done&&s.visit.length===0)announceTurn(s);
 save();render();
}
async function actDart(n,m){
 if(!data.game||data.game.done)return;
 if(!E.valid(n,m))return;
 if(room){await roomAction({type:'dart',n,m});return}
 snapshot();let was=data.game.done,before=turnBefore(data.game);
 try{batchSpeech(()=>{E.dart(data.game,n,m);announceHit(n,m);announceOutcome(data.game,before);finishCheck(was)})}catch(e){undo.pop();toast(e.message)}
}
function botMove(){
 let s=data.game;if(page!=='game'||!s||s.done||!s.players[s.current].bot||room)return;
 if(data.settings.speech&&window.speechSynthesis&&(window.speechSynthesis.speaking||window.speechSynthesis.pending)){
  if(!botWaitSince)botWaitSince=Date.now();
  if(Date.now()-botWaitSince<7000){botTimer=setTimeout(botMove,250);return}
 }
 botWaitSince=0;
 let p=s.players[s.current],level=p.bot,n,m=1;
 if(s.opts.mode==='X01'){
  let route=E.routes(p.score,s.opts.out,3-s.visit.length);
  if(route&&Math.random()<.30+level*.085){({n,m}=route[0])}
  else{n=20;m=3;if(Math.random()> .15+level*.105){n=E.order[Math.floor(Math.random()*20)];m=1}else if(Math.random()<.28)m=1}
 }else if(s.opts.mode==='Scram'){let closer=s.players[s.scramPhase];n=E.cricket.find(k=>(closer.marks[k]||0)<3)||20;m=Math.random()<level/12?3:1}
 else if(['Cricket','Tactics'].includes(s.opts.mode)){n=[...E.cricket,...(s.opts.mode==='Tactics'?[13,14]:[])].find(k=>(p.marks[k]||0)<3)||20;m=Math.random()<level/12?3:1}
 else if(['1 bis 20','Around the Clock'].includes(s.opts.mode))n=Math.random()<.35+level*.08?p.target:0;
 else if(s.opts.mode==='Tic Tac Toe')n=s.grid.findIndex(v=>v===null)+1;
 else if(s.opts.mode==='Killer'){n=p.hit<3?s.targets[s.current]:s.targets[(s.current+1)%s.players.length];m=1}
 else if(s.opts.mode==='Shanghai')n=s.round<=7?s.round:0;
 else if(s.opts.mode==='Splitscore')n=21-s.round;
 else if(s.opts.mode==='Shooter')n=((s.round-1)%20)+1;
 else {n=20;m=Math.random()<level/10?3:1}
 actDart(n,m);
}
function stopPolling(){clearInterval(pollTimer);pollTimer=null}
async function api(path,body){
 let r=await fetch('/api/'+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});
 let j=await r.json();if(!r.ok)throw Error(j.error||'Verbindung fehlgeschlagen');return j;
}
function onlineDialog(){
 dialog('<div class="stack"><h2>Online-Raum</h2><p class="muted">Erstelle einen Raum oder tritt mit einem Raumcode bei. Beide Geräte müssen diesen Server erreichen können.</p><form id="roomForm" class="stack"><label>Dein Name<input name="name" required maxlength="32" value="'+esc(data.players.find(p=>!p.bot)?.name||'Spieler')+'"></label><label>Raumcode zum Beitreten<input name="code" maxlength="6" placeholder="Leer lassen zum Erstellen" style="text-transform:uppercase"></label><button class="primary">Raum öffnen</button></form>'+closeButton()+'</div>');
}
function acceptRoom(r,token){
 let changed=!room||room.version!==r.version;
 let previous=room&&room.code===r.code&&page==='game'?data.game:null;
 room={code:r.code,token:token||room?.token,turn:r.turn,seat:r.seat,version:r.version,host:r.host,names:r.names};
 try{sessionStorage.setItem('dart-arena-room',JSON.stringify({code:room.code,token:room.token}))}catch{}
 if(r.game){if(changed){if(previous?.done&&!r.game.done)announceTurn(r.game,'beginnt');else if(previous)announceRemoteTurn(previous,r.game);else announceTurn(r.game,'beginnt')}data.game=r.game;save()}
 if(changed){if(r.game){page='game';if(r.game.done&&!data.history.some(h=>h.roomCode===r.code&&(h.matchNumber||1)===(r.matchNumber||1))){let s=r.game;data.history.unshift({roomCode:r.code,matchNumber:r.matchNumber||1,mode:s.opts.mode,date:new Date().toISOString(),winner:s.winner===null?null:s.players[s.winner].name,players:s.players});save()}}else page='lobby';if(modal.open)modal.close();render()}
}
function pollRoom(){
 stopPolling();pollTimer=setInterval(async()=>{if(!room)return;try{let r=await api('room?code='+room.code+'&token='+room.token);acceptRoom(r)}catch(e){$('#connection').textContent='● Verbindung prüfen'}},1500);
}
async function roomAction(action){
 if(!room)return;
 let previous=data.game,rotation=['start','rematch'].includes(action.type)?nextStarter(room.names):null;
 if(rotation)action={...action,startIndex:rotation.index};
 try{let r=await api('action',{code:room.code,token:room.token,action});
  if(rotation){rememberStarter(rotation);save()}
  batchSpeech(()=>{
   if(previous&&r.game&&action.type==='dart')announceHit(action.n,action.m);
   if(previous&&r.game&&['dart','pass','sequence'].includes(action.type))announceOutcome(r.game,turnBefore(previous));
   acceptRoom(r)
  })
 }catch(e){toast(e.message)}
}
function lobby(){
 app.innerHTML='<div class="card stack"><div class="eyebrow">Online</div><h2>Raum '+esc(room?.code)+'</h2><p class="muted">Teile den Code mit Spielern im selben erreichbaren Netzwerk.</p>'+
 '<div id="lobbyPlayers" class="muted">'+esc(room?.names?.join(' · ')||'Warte auf Mitspieler …')+'</div>'+
 (room?.host?'<form id="lobbyForm" class="stack"><label>Spielmodus<select name="mode">'+E.modes.map(m=>'<option>'+esc(m)+'</option>').join('')+'</select></label><div class="fields" id="lobbyX01"><label>Startpunkte<select name="start">'+[101,201,301,501,701,901].map(n=>'<option '+(n===501?'selected':'')+'>'+n+'</option>').join('')+'</select></label><label>Out<select name="out"><option>Double</option><option>Straight</option><option>Master</option></select></label><label>Legs<input name="legs" type="number" min="1" max="20" value="1"></label><label>Sets<input name="sets" type="number" min="1" max="10" value="1"></label></div><button class="primary">Spiel starten</button></form>':'<p>Der Gastgeber startet das Spiel.</p>')+
 '<button data-act="leaveroom">Raum verlassen</button></div>';
}
async function leaveRoom(){
 if(room){try{await api('action',{code:room.code,token:room.token,action:{type:'leave'}})}catch(e){toast(e.message);return}}
 stopPolling();room=null;try{sessionStorage.removeItem('dart-arena-room')}catch{}data.game=null;save();go('home');
}
function tournamentDialog(){
 dialog('<form id="tournamentForm" class="stack"><h2>Turnier erstellen</h2><label>Spieler (mindestens zwei auswählen)</label>'+data.players.map((p,i)=>'<label class="row"><span>'+esc(p.name)+'</span><input type="checkbox" name="p" value="'+i+'" checked></label>').join('')+
 '<label>System<select name="type"><option value="ko">K.-o.</option><option value="rr">Jeder gegen jeden</option></select></label><label>Startpunkte<select name="start"><option>301</option><option selected>501</option><option>701</option></select></label><button class="primary">Turnier erstellen</button>'+closeButton()+'</form>');
}
function makeTournament(names,type,start){
 let matches=[];
 if(type==='rr'){for(let i=0;i<names.length;i++)for(let j=i+1;j<names.length;j++)matches.push({a:names[i],b:names[j],winner:null,round:1})}
 else{let size=2**Math.ceil(Math.log2(names.length)),arr=[...names];while(arr.length<size)arr.push(null);
 for(let i=0;i<size;i+=2){let a=arr[i],b=arr[i+1];matches.push({a,b,winner:!a?b:!b?a:null,round:1})}}
 return {names,type,start,matches,active:null};
}
function advanceTournament(){
 let t=tournament;if(!t||t.type!=='ko')return;
 let r=Math.max(...t.matches.map(m=>m.round)),last=t.matches.filter(m=>m.round===r);
 if(last.length>1&&last.every(m=>m.winner)){for(let i=0;i<last.length;i+=2)t.matches.push({a:last[i].winner,b:last[i+1]?.winner||null,winner:last[i+1]?null:last[i].winner,round:r+1});advanceTournament()}
}
function tournamentPage(){
 let t=tournament;if(!t){go('home');return}
 advanceTournament();
 let pending=t.matches.some(m=>!m.winner),champ=t.type==='ko'?t.matches.at(-1).winner:null;
 if(t.type==='rr'&&!pending){let wins=t.names.map(n=>[n,t.matches.filter(m=>m.winner===n).length]).sort((a,b)=>b[1]-a[1]);champ=wins.filter(w=>w[1]===wins[0][1]).map(w=>w[0]).join(' / ')}
 app.innerHTML='<div class="sectionhead"><h2>Turnier</h2><button data-act="tournament">Neues Turnier</button></div><div class="card stack">'+(champ?'<div class="hint">🏆 '+esc(champ)+'</div>':'')+
 t.matches.map((m,i)=>'<div class="listrow"><div><small class="muted">Runde '+m.round+'</small><h3>'+esc(m.a||'Freilos')+' · '+esc(m.b||'Freilos')+'</h3>'+(m.winner?'<small class="muted">Sieger: '+esc(m.winner)+'</small>':'')+'</div>'+(!m.winner?'<button data-match="'+i+'">Spielen</button>':'')+'</div>').join('')+'</div>';
}
function persistTournament(){data.tournament=tournament;save()}
function exportData(){
 let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.download='dart-arena-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
function voice(){
 let R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R)return;
 let r=new R();r.lang='de-DE';r.onresult=e=>{let text=e.results[0][0].transcript.toLowerCase(),num=text.match(/\d+/);
 if(!num){toast('Bitte Zahl sprechen');return}
 let n=+num[0],m=/triple|dreifach/.test(text)?3:/double|doppel/.test(text)?2:1;
 if(E.valid(n,m))actDart(n,m);else toast('Ungültiger Wurf')};r.onerror=()=>toast('Spracheingabe nicht verfügbar');r.start();toast('Sprich Zahl und Feldart');
}
function totalDarts(total,s){
 let remaining=3-s.visit.length,p=s.players[s.current],out=s.opts.out;
 let all=[...E.order.flatMap(n=>[3,2,1].map(m=>({n,m}))),{n:25,m:2},{n:25,m:1},{n:0,m:1}];
 function search(sum,count,path,score){
  if(count===0)return sum===0?path:null;
  for(let d of all){
   let v=E.value(d.n,d.m);if(v>sum)continue;
   let r=score-v;
   if(s.opts.mode==='X01'&&(r<0||r===1&&out==='Double'||r===0&&!(out==='Double'?d.m===2:out==='Master'?d.m>=2:true)))continue;
   if(s.opts.mode==='X01'&&r===0)return sum===v?[...path,d]:null;
   let found=search(sum-v,count-1,[...path,d],r);if(found)return found;
  }return null;
 }
 return search(total,remaining,[],p.score);
}
document.addEventListener('click',async e=>{
 let el=e.target.closest('[data-page],[data-mode],[data-act],[data-edit],[data-remove],[data-input],[data-mult],[data-n],[data-match],[data-rename]');
 if(!el)return;
 if(el.dataset.page){tv=false;go(el.dataset.page);return}
 if(el.dataset.mode){setup(el.dataset.mode);return}
 if(el.dataset.edit!==undefined){playerDialog(+el.dataset.edit);return}
 if(el.dataset.rename!==undefined){renameDialog(+el.dataset.rename);return}
 if(el.dataset.remove!==undefined){let i=+el.dataset.remove;dialog('<div class="stack"><h2>Spieler löschen?</h2><p>'+esc(data.players[i].name)+'</p><button class="danger" data-act="confirmremove" data-index="'+i+'">Löschen</button>'+closeButton()+'</div>');return}
 if(el.dataset.input){inputMode=el.dataset.input;render();return}
 if(el.dataset.mult){mult=+el.dataset.mult;render();return}
 if(el.dataset.n!==undefined){
  let s=data.game;if(!s||s.done||s.players[s.current].bot||room&&room.seat!==s.current)return;
  let n=+el.dataset.n,m=+(el.dataset.m||mult),key=n+':'+m,now=Date.now();
  if(lastTap.key===key&&now-lastTap.at<200)return;
  lastTap={key,at:now};await actDart(n,m);return
 }
 if(el.dataset.match!==undefined){let i=+el.dataset.match,m=tournament.matches[i];tournament.active=i;persistTournament();start([m.a,m.b].map(n=>data.players.find(p=>p.name===n)||n),{mode:'X01',start:tournament.start,tournamentIndex:i});return}
 let act=el.dataset.act;
 if(act==='close'){delete modal.dataset.return;delete modal.dataset.board;modal.close()}
 else if(act==='bigboard')openBoardDialog();
 else if(act==='resume')go('game');
 else if(act==='rematch')await rematch();
 else if(act==='newgame'||act==='exitgame'){if(room){dialog('<div class="stack"><h2>Raum verlassen?</h2><p>Eine laufende Partie wird für alle Teilnehmer beendet.</p><button class="danger" data-act="leaveroom">Raum verlassen</button>'+closeButton()+'</div>')}else go('home')}
 else if(act==='addplayer')playerDialog();
 else if(act==='renames')dialog('<div class="stack"><h2>Namen ändern</h2>'+data.game.players.map((p,i)=>'<button data-rename="'+i+'">'+esc(p.name)+'</button>').join('')+closeButton()+'</div>');
 else if(act==='quickplayer'||act==='quickbot'){
  setupSelection=[...modal.querySelectorAll('[name=player]:checked')].map(x=>+x.value);
  data.players.forEach((p,i)=>{setupNames[i]=modal.querySelector('[name=alias'+i+']')?.value??p.name});
  playerDialog(null,act==='quickbot');modal.dataset.return='setup';
 }
 else if(act==='confirmremove'){data.players.splice(+el.dataset.index,1);save();modal.close();render()}
 else if(act==='pass'){
  let s=data.game;if(!s||s.done||s.players[s.current].bot)return;
  if(room){await roomAction({type:'pass'});return}
  snapshot();batchSpeech(()=>{E.pass(s);finishCheck(false)});
 }
 else if(act==='undo'){
  if(room){await roomAction({type:'undo'});return}
  if(undo.length){let was=data.game.done;data.game=JSON.parse(undo.pop());if(was){data.history.shift();let i=data.game.opts.tournamentIndex;if(tournament&&i!==undefined){tournament.matches[i].winner=null;tournament.active=i;persistTournament()}}save();render()}
 }
 else if(act==='tv'){window.open(location.pathname+'?tv=1','dart-arena-tv')}
 else if(act==='online')onlineDialog();
 else if(act==='leaveroom'){if(modal.open)modal.close();await leaveRoom()}
 else if(act==='tournament')tournamentDialog();
 else if(act==='tournamentpage')go('tournament');
 else if(act==='voice')voice();
 else if(act==='testspeech'){
  if(!('speechSynthesis' in window)||!window.SpeechSynthesisUtterance)toast('Sprachausgabe wird von diesem Browser nicht unterstützt');
   else{window.speechSynthesis.cancel();say('Anna ist am Zug. Rest einhundertvierzig.',true)}
 }
 else if(act==='export')exportData();
});
document.addEventListener('submit',async e=>{
 let f=e.target;e.preventDefault();let fd=new FormData(f);
 try{
 if(f.id==='setupForm'){
  let ids=fd.getAll('player').map(Number);if(!ids.length)throw Error('Bitte Spieler auswählen');
  let names=ids.map(i=>String(fd.get('alias'+i)||'').trim());
  if(names.some(n=>!n)||new Set(names).size!==names.length)throw Error('Bitte unterschiedliche Namen eingeben');
  if(ids.some((i,k)=>data.players.some((p,j)=>j!==i&&!ids.includes(j)&&p.name===names[k])))throw Error('Ein Spielerprofil mit diesem Namen existiert bereits');
  start(ids.map((i,k)=>({...data.players[i],name:names[k]})),{mode:selectedMode,start:+fd.get('start')||501,out:fd.get('out')||'Double',legs:+fd.get('legs')||1,sets:+fd.get('sets')||1});
  ids.forEach((i,k)=>data.players[i].name=names[k]);save();modal.close();
 }else if(f.id==='renameForm'){
  let name=String(fd.get('name')||'').trim();if(!name)throw Error('Name fehlt');
  renameInGame(+f.dataset.index,name,fd.has('profile'));
 }else if(f.id==='playerForm'){
  let name=String(fd.get('name')).trim();if(!name)throw Error('Name fehlt');
  let p={name,bot:+fd.get('bot')};let i=f.dataset.index;
  if(i===''){data.players.push(p);setupSelection.push(data.players.length-1)}else data.players[+i]=p;
  save();if(modal.dataset.return==='setup'){delete modal.dataset.return;showSetup()}else{modal.close();render()}
 }else if(f.id==='totalForm'){
  let s=data.game,ds=totalDarts(+fd.get('total'),s);if(!ds)throw Error('Diese Summe ist mit den verbleibenden Darts nicht möglich');
  if(room){await roomAction({type:'sequence',darts:ds});return}
   snapshot();let before=turnBefore(s);batchSpeech(()=>{for(let d of ds){E.dart(s,d.n,d.m);if(s.done||s.visit.length===0)break}announceOutcome(s,before);finishCheck(false)});
 }else if(f.id==='roomForm'){
  let code=String(fd.get('code')).trim().toUpperCase(),name=String(fd.get('name')).trim();
  let r=await api(code?'join':'create',{code,name});modal.close();acceptRoom(r,r.token);pollRoom();
 }else if(f.id==='lobbyForm'){await roomAction({type:'start',mode:fd.get('mode'),start:+fd.get('start'),out:fd.get('out'),legs:+fd.get('legs'),sets:+fd.get('sets')})}
 else if(f.id==='tournamentForm'){
  let names=fd.getAll('p').map(i=>data.players[+i].name);if(names.length<2||new Set(names).size!==names.length)throw Error('Mindestens zwei Spieler mit unterschiedlichen Namen auswählen');
  tournament=makeTournament(names,fd.get('type'),+fd.get('start'));persistTournament();modal.close();go('tournament');
 }
 }catch(err){toast(err.message)}
});
document.addEventListener('change',async e=>{
 if(e.target.name==='mode'&&$('#lobbyX01'))$('#lobbyX01').hidden=e.target.value!=='X01';
 if(e.target.id==='speechSetting'){data.settings.speech=e.target.checked;save();if(e.target.checked)say('Sprachausgabe eingeschaltet');else if(window.speechSynthesis)window.speechSynthesis.cancel()}
 if(e.target.id==='restSpeechSetting'){data.settings.restSpeech=e.target.checked;save()}
  if(e.target.id==='voiceSetting'){data.settings.voiceURI=e.target.value;save();window.speechSynthesis?.cancel();say('Anna ist am Zug. Rest einhundertvierzig.',true)}
 if(e.target.id==='rateSetting'||e.target.id==='pitchSetting'){let key=e.target.id==='rateSetting'?'rate':'pitch';data.settings[key]=+e.target.value;save()}
 if(e.target.id==='importFile'&&e.target.files[0]){
  try{let d=JSON.parse(await e.target.files[0].text());if(!Array.isArray(d.players)||!Array.isArray(d.history)||!d.players.every(p=>typeof p.name==='string'))throw Error();
  dialog('<div class="stack"><h2>Backup importieren?</h2><p>Die aktuellen lokalen Daten werden ersetzt.</p><button class="primary" data-act="importconfirm">Importieren</button>'+closeButton()+'</div>');window.pendingImport=d;
  }catch{toast('Ungültige Sicherungsdatei')}
 }
});
document.addEventListener('input',e=>{
 if(e.target.id==='rateSetting'||e.target.id==='pitchSetting'){
  let key=e.target.id==='rateSetting'?'rate':'pitch';data.settings[key]=+e.target.value;
  let out=$('#'+key+'Value');if(out)out.textContent=(+e.target.value).toFixed(2);
 }
});
document.addEventListener('close',e=>{if(e.target===modal)delete modal.dataset.board},true);
document.addEventListener('click',e=>{if(e.target.closest('[data-act=importconfirm]')&&window.pendingImport){
 data={...defaults,...window.pendingImport};window.pendingImport=null;save();modal.close();go('home');
}});
window.addEventListener('storage',e=>{if(e.key==='dart-arena-v1'&&tv){try{data=JSON.parse(e.newValue);render()}catch{}}});
try{tournament=data.tournament||null}catch{}
if(new URLSearchParams(location.search).has('tv')){tv=true;page='game'}
if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
if(window.speechSynthesis?.addEventListener)window.speechSynthesis.addEventListener('voiceschanged',()=>{if(page==='settings')settingsPage()});
render();
if(!tv){try{let saved=JSON.parse(sessionStorage.getItem('dart-arena-room')||'null');if(saved){
 api('room?code='+saved.code+'&token='+saved.token).then(r=>{acceptRoom(r,saved.token);pollRoom()}).catch(()=>sessionStorage.removeItem('dart-arena-room'));
}}catch{}}
