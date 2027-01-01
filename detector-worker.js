importScripts('litert/runtime.js','vision.js');
let model=null,initialized=false;
self.onmessage=async e=>{
 let {type,id,buffer}=e.data;
 try{
  if(type==='init'){
   if(!initialized){
    // Emscripten otherwise resolves the WASM relative to this worker.
    self.Module={locateFile:name=>new URL('litert/'+name,self.location.href).href};
    await Lite.loadLiteRt(new URL('litert/',self.location.href).href);initialized=true
   }
   if(model)model.delete();
   model=await Lite.loadAndCompile(new Uint8Array(buffer),{accelerator:'wasm'});
   self.postMessage({type:'ready',id});return;
  }
  if(type==='scan'){
   if(!model)throw Error('Modell ist noch nicht geladen.');
   let rgba=new Uint8ClampedArray(buffer),rgb=new Float32Array(800*800*3);
   if(rgba.length!==800*800*4)throw Error('Ungültiges Kamerabild.');
   for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i]/255;rgb[j++]=rgba[i+1]/255;rgb[j++]=rgba[i+2]/255}
   let input=new Lite.Tensor(rgb,[1,800,800,3]),outputs=[];
   try{
    outputs=await model.run(input);
    let heads=[];
    for(let o of outputs){
     let cpu=await o.moveTo('wasm');
     try{heads.push({shape:cpu.shape,data:cpu.toTypedArray().slice()})}finally{cpu.delete()}
    }
    if(heads.length!==2)throw Error('Erwartet werden zwei DeepDarts-Ausgaben.');
    self.postMessage({type:'result',id,groups:DartVision.decode(heads)});
   }finally{input.delete();for(let o of outputs)o.delete()}
  }
 }catch(err){self.postMessage({type:'error',id,message:err.message||'Modellfehler'})}
};
