import WebSocket from "ws";
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
const ver=await fetch("http://127.0.0.1:9222/json/version").then(r=>r.json());
const ws=new WebSocket(ver.webSocketDebuggerUrl);
let msgId=0;const pending=new Map();
ws.on("message",(d)=>{const m=JSON.parse(d.toString());
  if(m.id&&pending.has(m.id)){const{resolve,reject}=pending.get(m.id);pending.delete(m.id);m.error?reject(new Error(m.error.message)):resolve(m.result);}});
await new Promise(r=>ws.on("open",r));
const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=++msgId;
  pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));
  setTimeout(()=>{if(pending.has(id)){pending.delete(id);reject(new Error("timeout"));}},30000);});
const existing=await fetch("http://127.0.0.1:9222/json/list").then(r=>r.json());
for(const t of existing.filter(x=>x.type==="page"&&x.url.includes("127.0.0.1:3000"))) await send("Target.closeTarget",{targetId:t.id}).catch(()=>{});
const {targetId}=await send("Target.createTarget",{url:"about:blank"});
const {sessionId}=await send("Target.attachToTarget",{targetId,flatten:true});
const S=(m,p={})=>send(m,p,sessionId);
await S("Page.enable");await S("Runtime.enable");
await S("Page.addScriptToEvaluateOnNewDocument",{source:`window.confirm=()=>true;window.alert=()=>{};indexedDB.deleteDatabase("intelelab-paie");`});
await S("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
await S("Page.navigate",{url:"http://127.0.0.1:3000/"});
await sleep(1200);
const ev=async(expr)=>(await S("Runtime.evaluate",{expression:expr,returnByValue:true,awaitPromise:true})).result.value;
await ev(`document.querySelector('#login-view input[name=login]').value='admin';document.querySelector('#login-view input[name=pass]').value='admin123';document.querySelector('#login-view form').requestSubmit();`);
await sleep(1200);
await ev(`(async()=>{await setActiveClient('c_atlas');go('paie-run');})()`);
await sleep(800);
// ouvrir le details de EMP001 et vérifier les débordements
const res=await ev(`(async()=>{
  const d=document.querySelector('details'); if(d) d.open=true;
  await new Promise(r=>setTimeout(r,300));
  const cards=[...document.querySelectorAll('.card')];
  const overflows=[];
  for(const c of cards){
    const r=c.getBoundingClientRect();
    if(r.width>0 && (r.right>1441 || r.left<-1)) overflows.push({card:c.textContent.slice(0,40),left:Math.round(r.left),right:Math.round(r.right)});
  }
  const doc={w:document.documentElement.scrollWidth};
  const fields=[...document.querySelectorAll('.card .field input')].slice(0,5).map(i=>{const r=i.getBoundingClientRect();return {w:Math.round(r.width),right:Math.round(r.right)};});
  return JSON.stringify({overflows,doc,fields});
})()`);
console.log(res);
const shot=await S("Page.captureScreenshot",{format:"jpeg",quality:55});
const fs=await import("fs");
fs.writeFileSync("/home/z/my-project/rea-analysis/app-shots/06c-paie-run-details-open.jpg",Buffer.from(shot.data,"base64"));
console.log("capture sauvée");
process.exit(0);
