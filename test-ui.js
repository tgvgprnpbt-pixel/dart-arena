const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const elements=new Map(),events={};
function element(id){if(!elements.has(id))elements.set(id,{innerHTML:'',textContent:'',open:false,dataset:{},classList:{add(){},remove(){},toggle(){}},querySelectorAll(){return []},querySelector:s=>element(id+' '+s),appendChild(){},addEventListener(){},removeEventListener(){},setAttribute(){},getContext(){return {}},showModal(){this.open=true},close(){this.open=false}});return elements.get(id)}
let created=0;
const document={querySelector:element,body:element('body'),createElement:t=>element(t+(++created)),removeEventListener(){},addEventListener:(name,fn)=>events[name]=fn};
const storage=()=>({getItem(){return null},setItem(){},removeItem(){}});
const ctx=vm.createContext({document,localStorage:storage(),sessionStorage:storage(),navigator:{},location:{search:'',protocol:'http:'},window:{addEventListener(){}},URLSearchParams,console,setTimeout:()=>1,clearTimeout(){},clearInterval(){},setInterval:()=>1});
for(let f of ['engine.js','app.js'])vm.runInContext(fs.readFileSync(__dirname+'/'+f,'utf8'),ctx,{filename:f});
const run=s=>vm.runInContext(s,ctx);
assert.match(element('#app').innerHTML,/Spiel starten/);
run("setup('X01')");assert.match(element('#modal').innerHTML,/setupForm/);
run("data.startRotations=[];start(['Anna','Ben'],{mode:'X01',start:501})");
assert.match(element('#app').innerHTML,/dartboard/);assert.match(element('#app').innerHTML,/501/);
assert.match(element('#app').innerHTML,/arena-board[\s\S]*dartboard[\s\S]*arena-sidebar[\s\S]*scorecards/);
run('actDart(20,3)');assert.match(element('#app').innerHTML,/441/);
for(let p of ['players','stats','settings','home'])run("go('"+p+"')");
run("data.startRotations=[];start(['Anna','Ben'],{mode:'Cricket'})");assert.match(element('#app').innerHTML,/Cricket-Tabelle/);
const spoken=[];
ctx.window.SpeechSynthesisUtterance=class{constructor(text){this.text=text}};
ctx.window.speechSynthesis={speak:u=>spoken.push(u.text),cancel(){}};
run("data.startRotations=[];start(['Anna','Ben'],{mode:'X01',start:501})");spoken.length=0;
run('actDart(20,3);actDart(19,2);actDart(5,1)');
assert.deepEqual(spoken,['Triple zwanzig.','Doppel neunzehn.','Fünf. Ben ist am Zug.']);
run('actDart(25,2);actDart(0,1)');
assert.deepEqual(spoken.slice(-2),['Doppel Bull.','Aus.']);
run('let oldTurn=JSON.parse(JSON.stringify(data.game));E.pass(data.game);announceRemoteTurn(oldTurn,data.game)');
assert.equal(spoken.at(-1),'Anna ist am Zug.');
run('data.settings.speech=false;actDart(20,1)');assert.equal(spoken.at(-1),'Anna ist am Zug.');
run("renameInGame(1,'Max',false)");assert.match(element('#app').innerHTML,/Max/);
ctx.window.speechSynthesis.getVoices=()=>[
 {name:'German basic',lang:'de-DE',voiceURI:'basic',localService:true},
 {name:'German Natural',lang:'de-DE',voiceURI:'natural',localService:false}
];
assert.equal(run('preferredVoice().voiceURI'),'natural');
run("data.settings.voiceURI='basic'");assert.equal(run('preferredVoice().voiceURI'),'basic');
ctx.window.speechSynthesis.getVoices=()=>[
 {name:'Conrad Natural',lang:'de-DE',voiceURI:'male',localService:true},
 {name:'Katja',lang:'de-DE',voiceURI:'female',localService:true}
];
run("data.settings.voiceURI=''");assert.equal(run('preferredVoice().voiceURI'),'female');
run("data.startRotations=[];start(['Anna','Ben'],{mode:'X01'});openBoardDialog()");assert.match(element('#modal').innerHTML,/dartboard/);
assert.match(run('board()'),/<rect[^>]*data-n="0"/);
assert.match(run('board()'),/aria-label="Aus"/);
assert.doesNotMatch(run('board()'),/AUS<\/text>|viewBox="-20/);
run('actDart(1,1)');assert.match(element('#modal').innerHTML,/Dart 2/);
run("data.settings.speech=true;data.startRotations=[];start(['Anna','Ben'],{mode:'X01',start:40})");spoken.length=0;
run('actDart(20,3)');
assert.deepEqual(spoken,['Triple zwanzig. Überworfen. Ben ist am Zug. Rest vierzig.']);
run("data.settings.restSpeech=false;actDart(0,1)");
assert.equal(spoken.at(-1),'Aus.');
run("data.settings.restSpeech=true;data.startRotations=[];start(['Anna','Ben'],{mode:'X01',start:181});data.game.players[1].score=179");
spoken.length=0;
run('actDart(1,1);actDart(1,1);actDart(1,1)');
assert.deepEqual(spoken,['Eins.','Eins.','Eins. Ben ist am Zug. Rest einhundertneunundsiebzig.']);
run("data.startRotations=[];start(['Anna','Ben'],{mode:'X01',start:181})");
assert.equal(spoken.at(-1),'Anna beginnt.');
run("data.startRotations=[];start(['Anna','Ben'],{mode:'X01',start:180})");
assert.equal(spoken.at(-1),'Anna beginnt.');
run("data.startRotations=[];start(['Anna','Ben'],{mode:'X01',start:179})");
assert.equal(spoken.at(-1),'Anna beginnt. Rest einhundertneunundsiebzig.');
run("go('camera')");
assert.match(element('#camera-test').innerHTML,/Kamera starten/);
run("go('home')");
assert.match(element('#app').innerHTML,/Spiel starten/);
run("data.startRotations=[];start(['Anna','Ben','Clara'],{mode:'X01',start:40})");
assert.equal(run('data.game.current'),0);
run("data.game.done=true;data.game.winner=0;render()");
assert.match(element('#app').innerHTML,/data-act="rematch"/);
run('rematch()');assert.equal(run('data.game.current'),1);
assert.equal(run('data.game.opts.start'),40);
run('data.game.done=true;rematch()');assert.equal(run('data.game.current'),2);
run("data.game.done=true;start(['Clara','Anna','Ben'],{mode:'X01'})");
assert.equal(run('data.game.players[data.game.current].name'),'Anna');
console.log('Oberflächen- und Render-Tests erfolgreich.');
