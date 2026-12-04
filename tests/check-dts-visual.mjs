// Vérifications ciblées page Déclarations DTS : débordement desktop 1440,
// visibilité de l'onglet actif mobile, et rendu du tableau complet.
import WebSocket from "ws";
import fs from "fs";

const CDP_HTTP = "http://127.0.0.1:9222";
const APP = "http://127.0.0.1:3000/";
const SHOTS = "/home/z/my-project/rea-analysis/app-shots";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ver = await fetch(`${CDP_HTTP}/json/version`).then((r) => r.json());
const ws = new WebSocket(ver.webSocketDebuggerUrl);
let msgId = 0;
const pending = new Map();
ws.on("message", (data) => {
  const m = JSON.parse(data.toString());
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? reject(new Error(m.error.message)) : resolve(m.result);
  }
});
await new Promise((r) => ws.on("open", r));
async function send(method, params = {}, sessionId) {
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error("timeout " + method)); } }, 30000);
  });
}
const existing = await fetch(`${CDP_HTTP}/json/list`).then((r) => r.json());
for (const t of existing.filter((x) => x.type === "page" && x.url.includes("127.0.0.1:3000"))) {
  await send("Target.closeTarget", { targetId: t.id }).catch(() => {});
}
const { targetId } = await send("Target.createTarget", { url: "about:blank" });
const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
const S = (m, p = {}) => send(m, p, sessionId);
await S("Page.enable");
await S("Runtime.enable");
await S("Page.addScriptToEvaluateOnNewDocument", {
  source: `window.confirm = () => true; window.alert = () => {};
    indexedDB.deleteDatabase("intelelab-paie");`,
});
const evalJs = async (expr) => {
  const r = await S("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("JS: " + r.exceptionDetails.exception?.description?.slice(0, 300));
  return r.result.value;
};
const shot = async (name) => {
  const r = await S("Page.captureScreenshot", { format: "jpeg", quality: 55 });
  fs.writeFileSync(`${SHOTS}/${name}.jpg`, Buffer.from(r.data, "base64"));
};

// login + paie 2026 complète + DTS
await S("Page.navigate", { url: APP }); await sleep(1200);
await evalJs(`document.querySelector('#login-view input[name=login]').value='admin';`);
await evalJs(`document.querySelector('#login-view input[name=pass]').value='admin123';`);
await evalJs(`document.querySelector('#login-view form').requestSubmit()`); await sleep(1000);
await evalJs(`(async()=>{ await setActiveClient('c_atlas'); })()`); await sleep(700);
await evalJs(`(async()=>{ for (let m=1;m<=12;m++){ payPeriod='2026-'+String(m).padStart(2,'0'); await payRunAll(); } })()`);
await sleep(3000);

// --- Desktop 1440 : débordement page + conteneur du tableau ---
await S("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(400);
await evalJs(`(async()=>{ declTab='dts'; go('declarations'); })()`); await sleep(800);
const desk = await evalJs(`JSON.stringify({
  pageScrollW: document.documentElement.scrollWidth,
  innerW: window.innerWidth,
  tblScrollW: document.querySelector('.tbl-wrap')?.scrollWidth,
  tblClientW: document.querySelector('.tbl-wrap')?.clientWidth,
  tblOverflows: (document.querySelector('.tbl-wrap')?.scrollWidth || 0) > (document.querySelector('.tbl-wrap')?.clientWidth || 0) + 2,
  headers: [...document.querySelectorAll('table.tbl tr:first-child th')].map(t=>t.textContent.trim()).length,
})`);
console.log("desktop 1440 :", desk);
const d = JSON.parse(desk);
console.log(d.pageScrollW <= 1441 ? "✓ pas de scroll horizontal page (1440)" : "✗ scroll page !");
console.log(d.tblOverflows ? "→ tableau scrollable DANS son conteneur (comportement attendu)" : "→ tableau tient entièrement");
await shot("25-dts-desktop-full");

// capture bas de page : ligne TOTAUX visible
await evalJs("window.scrollTo(0, document.body.scrollHeight)"); await sleep(400);
await shot("26-dts-desktop-totaux");
await evalJs("window.scrollTo(0, 0)"); await sleep(200);

// --- Mobile 375 : onglet actif différencié ? ---
await S("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
await sleep(500);
const mob = await evalJs(`JSON.stringify({
  pageScrollW: document.documentElement.scrollWidth,
  activeTab: (document.querySelector('.tabs button.active')||{}).textContent,
  activeColor: getComputedStyle(document.querySelector('.tabs button.active')).color,
  activeBorder: getComputedStyle(document.querySelector('.tabs button.active')).borderBottomColor,
  inactiveColor: getComputedStyle(document.querySelector('.tabs button:not(.active)')).color,
  tabCount: document.querySelectorAll('.tabs button').length,
})`);
console.log("mobile 375 :", mob);
const m = JSON.parse(mob);
console.log(m.activeTab?.includes("Traitements") ? "✓ onglet actif = DTS (mobile)" : "✗ onglet actif inattendu");
console.log(m.activeColor !== m.inactiveColor ? "✓ couleur onglet actif ≠ inactif" : "✗ aucune différence de couleur");
await shot("27-dts-mobile-tabs");

// scroll jusqu'au tableau mobile (cartes empilées)
await evalJs("document.querySelector('.tbl-wrap')?.scrollIntoView({block:'center'})"); await sleep(400);
const mobTbl = await evalJs(`JSON.stringify({
  pageScrollW: document.documentElement.scrollWidth,
  cardLabels: [...document.querySelectorAll('table.tbl tr:first-child th')].length,
  dataLabel: document.querySelector('table.tbl tr:nth-child(2) td')?.getAttribute('data-label'),
})`);
console.log("mobile tableau :", mobTbl);
const mt = JSON.parse(mobTbl);
console.log(mt.pageScrollW <= 376 ? "✓ pas de scroll horizontal page (375, tableau)" : "✗ scroll page mobile !");
console.log(mt.dataLabel ? "✓ data-label présent (affichage cartes)" : "✗ data-label manquant");
await shot("28-dts-mobile-table");

ws.close();
console.log("fin vérifications ciblées");
process.exit(0);
