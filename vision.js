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
