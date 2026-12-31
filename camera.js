(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.DartCamera=factory()})(typeof globalThis!=='undefined'?globalThis:this,function(){
const order=[20,1,18,4,13,6,10,15,2,17,3,19,7,16,8,11,14,9,12,5];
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
// A change detector for testing. A component endpoint is only a suggested tip.
function detect(frame,base,w,h,area,transform){
 if(!base||frame.length!==base.length||!area.count)return null;
 let hist=new Uint32Array(511);
 for(let i=0;i<frame.length;i++)if(area.mask[i])hist[frame[i]-base[i]+255]++;
 let half=area.count/2,acc=0,offset=0;
 for(let i=0;i<hist.length;i++){acc+=hist[i];if(acc>=half){offset=i-255;break}}
 let changed=new Uint8Array(w*h),total=0;
 for(let i=0;i<changed.length;i++)if(area.mask[i]&&Math.abs(frame[i]-base[i]-offset)>24){changed[i]=1;total++}
 if(total<5||total>area.count*.16)return null;
 let seen=new Uint8Array(w*h),best=null;
 for(let start=0;start<changed.length;start++){
  if(!changed[start]||seen[start])continue;
  let stack=[start],pixels=[];seen[start]=1;
  while(stack.length){let i=stack.pop();pixels.push(i);let x=i%w,y=Math.floor(i/w);
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){let xx=x+dx,yy=y+dy;if(xx<0||xx>=w||yy<0||yy>=h)continue;let j=yy*w+xx;if(changed[j]&&!seen[j]){seen[j]=1;stack.push(j)}}
  }
  if(pixels.length<5||pixels.length>450)continue;
  let xs=pixels.map(i=>(i%w+.5)/w),ys=pixels.map(i=>(Math.floor(i/w)+.5)/h);
  let mx=xs.reduce((a,b)=>a+b,0)/xs.length,my=ys.reduce((a,b)=>a+b,0)/ys.length;
  let xx=0,yy=0,xy=0;for(let i=0;i<xs.length;i++){let dx=(xs[i]-mx)*w,dy=(ys[i]-my)*h;xx+=dx*dx;yy+=dy*dy;xy+=dx*dy}
  let angle=.5*Math.atan2(2*xy,xx-yy),dx=Math.cos(angle),dy=Math.sin(angle);
  let lo=Infinity,hi=-Infinity,ends=[];
  for(let i=0;i<xs.length;i++){let t=(xs[i]-mx)*w*dx+(ys[i]-my)*h*dy;if(t<lo){lo=t;ends[0]=[xs[i],ys[i]]}if(t>hi){hi=t;ends[1]=[xs[i],ys[i]]}}
  if(hi-lo<3)continue;
  let radius=p=>Math.hypot(...project(transform,...p)),tip=radius(ends[0])<radius(ends[1])?ends[0]:ends[1];
  if(!best||pixels.length>best.size)best={point:tip,size:pixels.length};
 }
 return best;
}
let active=null;
function stop(){if(active){active.stop();active=null}}
function mount(root){
 stop();
 let stream=null,raf=0,video=document.createElement('video'),canvas,ctx,small,smallCtx,points=[],h=null,inv=null,area=null,base=null,pending=null,pendingFrame=null,stable=null,stableCount=0,lastFrame=0,running=false,dead=false,records=[],message='Kamera starten und anschließend die vier Punkte markieren.';
 video.muted=true;video.playsInline=true;video.autoplay=true;video.setAttribute('playsinline','');
 video.className='camera-feed';
 root.innerHTML='<div class="card stack"><div class="row"><h2>Kamera-Test</h2><button data-page="home">Startseite</button></div><p class="muted">Testweise Bildänderungen erkennen. Markiere zuerst den äußeren Doppelring oben bei 20, rechts bei 6, unten bei 3 und links bei 11.</p>'+
 '<div class="actions"><button class="primary" data-cam="start">Kamera starten</button><button data-cam="stop" disabled>Kamera stoppen</button></div>'+
 '<canvas class="camera-preview" aria-label="Kamerabild, zum Markieren antippen"></canvas>'+
 '<p class="hint" role="status" data-cam-status></p><div class="actions"><button data-cam="calibrate" disabled>Neu kalibrieren</button><button data-cam="baseline" disabled>Leere / aktuelle Scheibe als Ausgangspunkt</button><button data-cam="detect" disabled>Erkennung starten</button></div>'+
 '<div class="card stack"><h3 data-cam-result>Kein Treffer vorgeschlagen</h3><p class="muted">Bei einem Vorschlag die markierte Spitze prüfen. Du kannst sie durch Tippen ins Bild korrigieren.</p><div class="actions"><button class="primary" data-cam="confirm" disabled>Treffer bestätigen</button><button data-cam="reject" disabled>Verwerfen</button></div></div>'+
 '<h3>Testverlauf</h3><div class="list" data-cam-log></div><p class="muted">Bilder bleiben auf diesem Gerät. Die Erkennung ist ein experimenteller Vorschlag und wird nicht automatisch gewertet.</p></div>';
 root.appendChild(video);
 canvas=root.querySelector('canvas');ctx=canvas.getContext('2d');small=document.createElement('canvas');smallCtx=small.getContext('2d',{willReadFrequently:true});
 let status=root.querySelector('[data-cam-status]'),result=root.querySelector('[data-cam-result]');
 const button=name=>root.querySelector('[data-cam="'+name+'"]');
 function update(){
  status.textContent=message;
  button('start').disabled=!!stream;button('stop').disabled=!stream;
  button('calibrate').disabled=!stream;button('baseline').disabled=!h||!stream;
  button('detect').disabled=!base||!stream;button('detect').textContent=running?'Erkennung pausieren':'Erkennung starten';
  button('confirm').disabled=!pending;button('reject').disabled=!pending;
  result.textContent=pending?'Vorschlag · '+score(...project(h,...pending)).label:'Kein Treffer vorgeschlagen';
  root.querySelector('[data-cam-log]').textContent=records.length?records.join(' · '):'Noch keine bestätigten Treffer.';
 }
 function capture(){
  smallCtx.drawImage(video,0,0,small.width,small.height);
  return grayscale(smallCtx.getImageData(0,0,small.width,small.height).data);
 }
 function resetState(){points=[];h=null;inv=null;area=null;base=null;pending=null;pendingFrame=null;running=false;stable=null;stableCount=0}
 function stopStream(){
  running=false;if(raf)cancelAnimationFrame(raf);raf=0;
  if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;resetState();
 }
 function stop(){dead=true;stopStream();root.removeEventListener('click',click);canvas.removeEventListener('click',tap);document.removeEventListener('visibilitychange',visibility)}
 active={stop};
 function visibility(){if(document.hidden&&stream){stopStream();message='Kamera im Hintergrund gestoppt. Bitte erneut starten.';update()}}
 document.addEventListener('visibilitychange',visibility);
 function draw(ts){
  if(dead||!stream)return;
  if(video.readyState>=2){
   ctx.drawImage(video,0,0,canvas.width,canvas.height);
   ctx.lineWidth=Math.max(2,canvas.width/300);ctx.font='bold '+Math.max(14,canvas.width/35)+'px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';
   function mark(x,y,text,color){ctx.strokeStyle=color;ctx.fillStyle=color;ctx.beginPath();ctx.arc(x*canvas.width,y*canvas.height,Math.max(7,canvas.width/65),0,Math.PI*2);ctx.stroke();ctx.fillText(text,x*canvas.width,y*canvas.height-20)}
   points.forEach((p,i)=>mark(...p,['20','6','3','11'][i],'#52e0ad'));
   if(inv){
    ctx.strokeStyle='#52e0ad88';ctx.beginPath();
    for(let i=0;i<=100;i++){let a=i*Math.PI*2/100,[x,y]=project(inv,Math.sin(a),-Math.cos(a));if(i===0)ctx.moveTo(x*canvas.width,y*canvas.height);else ctx.lineTo(x*canvas.width,y*canvas.height)}ctx.stroke();
   }
   if(pending)mark(...pending,'?','#ffcf59');
   if(running&&!pending&&base&&area&&ts-lastFrame>250){
    lastFrame=ts;let frame=capture(),candidate=detect(frame,base,small.width,small.height,area,h);
    if(candidate){
     let p=candidate.point;
     if(stable&&Math.hypot(p[0]-stable[0],p[1]-stable[1])<.025)stableCount++;else stableCount=1;
     stable=p;
     if(stableCount>=3){pending=p;pendingFrame=frame;running=false;message='Möglicher Treffer. Spitze prüfen und bestätigen oder verwerfen.';update()}
    }else{stable=null;stableCount=0}
   }
  }
  raf=requestAnimationFrame(draw);
 }
 async function start(){
  if(!navigator.mediaDevices?.getUserMedia){message='Kamera benötigt HTTPS und einen unterstützten Browser.';update();return}
  button('start').disabled=true;message='Kamerafreigabe anfragen …';status.textContent=message;
  try{
   let got=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
   if(dead){got.getTracks().forEach(t=>t.stop());return}
   stream=got;video.srcObject=stream;await video.play();
   if(dead){stopStream();return}
   let ratio=video.videoWidth/video.videoHeight;if(!Number.isFinite(ratio)||ratio<=0)throw Error('Kein Kamerabild');
   canvas.width=Math.min(960,video.videoWidth);canvas.height=Math.round(canvas.width/ratio);
   small.width=240;small.height=Math.round(240/ratio);
   resetState();message='Tippe auf den äußeren Doppelring bei 20, dann 6, 3 und 11.';update();raf=requestAnimationFrame(draw);
  }catch(e){stopStream();message='Kamera nicht verfügbar. Freigabe und HTTPS prüfen. '+(e.name==='NotAllowedError'?'Zugriff wurde abgelehnt.':'');update()}
 }
 function tap(e){
  if(!stream)return;
  let r=canvas.getBoundingClientRect(),p=[(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];
  if(!h){
   points.push(p);
   if(points.length===4){
    try{h=homography(points,anchors);inv=homography(anchors,points);area=boardMask(small.width,small.height,h);message='Kalibriert. Scheibe frei halten und Ausgangspunkt aufnehmen.'}
    catch(err){resetState();message=err.message+' Bitte erneut markieren.'}
   }else message='Nächster Punkt am äußeren Doppelring: '+[20,6,3,11][points.length]+'.';
   update();return;
  }
  if(!base){message='Zuerst den Ausgangspunkt aufnehmen.';update();return}
  pending=p;pendingFrame=capture();running=false;message='Manuell markierte Spitze prüfen.';update();
 }
 async function click(e){
  let b=e.target.closest('[data-cam]');if(!b||b.disabled)return;
  switch(b.dataset.cam){
   case 'start':await start();return;
   case 'stop':stopStream();message='Kamera gestoppt.';break;
   case 'calibrate':resetState();message='Tippe auf den äußeren Doppelring bei 20, dann 6, 3 und 11.';break;
   case 'baseline':base=capture();pending=null;pendingFrame=null;running=false;stable=null;stableCount=0;message='Ausgangspunkt gespeichert. Erkennung starten.';break;
   case 'detect':running=!running;stable=null;stableCount=0;message=running?'Warte auf eine Bildänderung. Hände aus dem Bild nehmen.':'Erkennung pausiert.';break;
   case 'confirm':if(pending){let [x,y]=project(h,...pending),hit=score(x,y);records.unshift(hit.label+' · '+hit.points+' Punkte');base=pendingFrame;pending=null;pendingFrame=null;running=true;message='Bestätigt. Warte auf den nächsten Treffer.'}break;
   case 'reject':base=pendingFrame||base;pending=null;pendingFrame=null;running=true;message='Verworfen. Warte auf die nächste Änderung.';break;
  }
  update();
 }
 root.addEventListener('click',click);canvas.addEventListener('click',tap);update();
}
return {order,anchors,homography,project,score,grayscale,boardMask,detect,mount,stop};
});
