// Recapture ciblée : ligne TOTAUX du tableau DTS (scrollIntoView de la ligne).
import WebSocket from "ws";
import fs from "fs";
const CDP_HTTP = "http://127.0.0.1:9222";
const APP = "http://127.0.0.1:3000/";
const SHOTS = "/home/z/my-project/rea-analysis/app-shots";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ver = await fetch(`${CDP_HTTP}/json/version`).then((r) => r.json());
const ws = new WebSocket(ver.webSocketDebuggerUrl);
let msgId = 0; const pending = new Map();
ws.on("message", (data) => {
  const m = JSON.parse(data.toString());
  if (m.id && pending.has(m.id)) { const { resolve, reject } = pending.get(m.id); pending.delete(m.id); m.error ? reject(new Error(m.error.message)) : resolve(m.result); }
});
await new Promise((r) => ws.on("open", r));
async function send(method, params = {}, sessionId) {
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error("timeout")); } }, 30000);
  });
}
const existing = await fetch(`${CDP_HTTP}/json/list`).then((r) => r.json());
for (const t of existing.filter((x) => x.type === "page" && x.url.includes("127.0.0.1:3000"))) await send("Target.closeTarget", { targetId: t.id }).catch(() => {});
const { targetId } = await send("Target.createTarget", { url: "about:blank" });
const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
const S = (m, p = {}) => send(m, p, sessionId);
await S("Page.enable"); await S("Runtime.enable");
await S("Page.addScriptToEvaluateOnNewDocument", { source: `window.confirm=()=>true;window.alert=()=>{};indexedDB.deleteDatabase("intelelab-paie");` });
await S("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
const evalJs = async (expr) => {
  const r = await S("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("JS: " + r.exceptionDetails.exception?.description?.slice(0, 300));
  return r.result.value;
};
await S("Page.navigate", { url: APP }); await sleep(1200);
await evalJs(`document.querySelector('#login-view input[name=login]').value='admin';`);
await evalJs(`document.querySelector('#login-view input[name=pass]').value='admin123';`);
await evalJs(`document.querySelector('#login-view form').requestSubmit()`); await sleep(1000);
await evalJs(`(async()=>{ await setActiveClient('c_atlas'); })()`); await sleep(700);
await evalJs(`(async()=>{ for (let m=1;m<=12;m++){ payPeriod='2026-'+String(m).padStart(2,'0'); await payRunAll(); } })()`); await sleep(3000);
await evalJs(`(async()=>{ declTab='dts'; go('declarations'); })()`); await sleep(1000);
// scroller la ligne TOTAUX dans le viewport
await evalJs(`document.querySelector('table.tbl tr.total')?.scrollIntoView({block:'center'})`); await sleep(500);
const info = await evalJs(`JSON.stringify({
  totalRow: !!document.querySelector('table.tbl tr.total'),
  totalTexts: [...document.querySelectorAll('table.tbl tr.total td')].map(t=>t.textContent.trim()),
  scrollY: window.scrollY, docH: document.body.scrollHeight,
})`);
console.log(info);
const r = await S("Page.captureScreenshot", { format: "jpeg", quality: 60 });
fs.writeFileSync(`${SHOTS}/26-dts-desktop-totaux.jpg`, Buffer.from(r.data, "base64"));
console.log("capture 26 réécrite");
ws.close(); process.exit(0);
