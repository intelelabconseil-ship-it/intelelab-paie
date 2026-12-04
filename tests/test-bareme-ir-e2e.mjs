// E2E du bloc « Barème IR annuel » (v2.4.0) dans Paramètres, via CDP.
// Vérifie : affichage du barème légal, édition, synchronisation avec la paie,
// persistance après rechargement, restauration légale, audit.
// Prérequis : preview :3000 + Chrome CDP :9222 + module ws.
import WebSocket from "ws";
import fs from "fs";

const CDP_HTTP = "http://127.0.0.1:9222";
const APP = "http://127.0.0.1:3000/";
const SHOTS = "/home/z/my-project/rea-analysis/app-shots";
fs.mkdirSync(SHOTS, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ver = await fetch(`${CDP_HTTP}/json/version`).then((r) => r.json());
const ws = new WebSocket(ver.webSocketDebuggerUrl);
let msgId = 0;
const pending = new Map();
const consoleErrors = [];

ws.on("message", (data) => {
  const m = JSON.parse(data.toString());
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? reject(new Error(m.error.message)) : resolve(m.result);
  } else if (m.method === "Runtime.consoleAPICalled" && (m.params.type === "error" || m.params.type === "EXCEPTION")) {
    consoleErrors.push(m.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
  }
});
await new Promise((r) => ws.on("open", r));
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++msgId;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error("timeout " + method)); } }, 30000);
});

const existing = await fetch(`${CDP_HTTP}/json/list`).then((r) => r.json());
for (const t of existing.filter((x) => x.type === "page" && x.url.includes("127.0.0.1:3000"))) {
  await send("Target.closeTarget", { targetId: t.id }).catch(() => {});
}
const { targetId } = await send("Target.createTarget", { url: "about:blank" });
const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
const S = (m, p = {}) => send(m, p, sessionId);

await S("Page.enable");
await S("Runtime.enable");
await S("Network.enable");
await S("Page.addScriptToEvaluateOnNewDocument", {
  // reset de la base au PREMIER chargement uniquement — sessionStorage survit aux
  // navigations du même onglet, donc le rechargement de T5 conserve la base
  // (nécessaire pour vérifier la persistance du barème)
  source: `window.confirm = () => true; window.alert = () => {};
    if (!sessionStorage.getItem('il_test_reset')) { sessionStorage.setItem('il_test_reset','1'); indexedDB.deleteDatabase("intelelab-paie"); }`,
});
await S("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => {
  cond ? pass++ : fail++;
  console.log(`${cond ? "✓" : "✗ ÉCHEC"} ${name}${extra ? " — " + extra : ""}`);
  if (!cond) process.exitCode = 1;
};
async function evalJs(expr) {
  const r = await S("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("JS: " + r.exceptionDetails.exception?.description?.slice(0, 400));
  return r.result.value;
}
async function shot(name) {
  const r = await S("Page.captureScreenshot", { format: "jpeg", quality: 55 });
  fs.writeFileSync(`${SHOTS}/${name}.jpg`, Buffer.from(r.data, "base64"));
}

/* ============ T1 : login + page Paramètres ============ */
console.log("— T1: affichage du bloc barème IR");
await S("Page.navigate", { url: APP });
await sleep(1000);
await evalJs(`document.querySelector('#login-view input[name=login]').value='admin'; document.querySelector('#login-view input[name=pass]').value='admin123';`);
await evalJs(`document.querySelector('#login-view form').requestSubmit()`);
await sleep(1000);
ok("version 3.3.0", (await evalJs("document.body.textContent.includes('v3.3.0')")));
await evalJs(`go('settings')`);
await sleep(800);
ok("titre « Barème IR annuel » présent", (await evalJs("!![...document.querySelectorAll('h3')].find(h=>h.textContent.includes('Barème IR annuel'))")));
ok("référence LF 2025 / LF 2026 affichée", (await evalJs("document.body.textContent.includes('LF 2025 loi 60-24') && document.body.textContent.includes('LF 2026 loi 50-25')")));
const nRows = await evalJs("document.querySelectorAll('#ir-bareme-table tr').length - 1");
ok("6 tranches affichées", nRows === 6, String(nRows));
const borne0 = await evalJs("document.querySelector('#ir-bareme-table .ir-borne')?.value");
ok("première borne = 40 000 (tranche exonérée LF 2025)", borne0 === "40000", String(borne0));
ok("dernière ligne = tranche ouverte « Au-delà de 180 000 »", (await evalJs("document.querySelector('#ir-bareme-table tr:last-child td').textContent.includes('Au-delà de 180000') || document.querySelector('#ir-bareme-table tr:last-child td').textContent.replace(/\\s/g,'').includes('Au-delàde180000')")));
ok("aperçu mensuel dérivé affiché", (await evalJs("document.querySelector('#ir-preview-mensuel')?.textContent.replace(/\\s/g,'').includes('3333,33')")));
ok("aperçu : 37 % (− 2 283,33 DH)", (await evalJs("document.querySelector('#ir-preview-mensuel')?.textContent.replace(/\\s/g,'').includes('37%(−2283,33DH)')")));
await shot("40-settings-ir-bareme");

/* ============ T2 : contrôle des valeurs légales ============ */
console.log("— T2: valeurs légales dans le formulaire");
const val = await evalJs(`(function(){
  const rows=[...document.querySelectorAll('#ir-bareme-table tr')].slice(1);
  return rows.map(tr=>({
    borne: tr.querySelector('.ir-borne')?.value ?? null,
    taux: tr.querySelector('.ir-taux')?.value,
    deduct: tr.querySelector('.ir-deduct')?.value,
  }));
})()`);
ok("taux 0/10/20/30/34/37", val.map(v => Number(v.taux)).join(",") === "0,10,20,30,34,37", val.map(v => v.taux).join(","));
ok("sommes à déduire 0/4000/10000/18000/22000/27400", val.map(v => Number(v.deduct)).join(",") === "0,4000,10000,18000,22000,27400");
ok("bornes 40000/60000/80000/100000/180000", val.filter(v => v.borne).map(v => Number(v.borne)).join(",") === "40000,60000,80000,100000,180000");

/* ============ T3 : aperçu en direct après édition ============ */
console.log("— T3: aperçu mensuel en direct");
// barème modifié cohérent : exonération 60 000, 2e borne 70 000 → seuil mensuel 5 000
await evalJs(`document.querySelector('#ir-bareme-table .ir-borne').value='60000'; document.querySelectorAll('#ir-bareme-table .ir-borne')[1].value='70000'; irPreviewUpdate();`);
await sleep(200);
ok("aperçu mis à jour : exonération mensuelle 5 000", (await evalJs("document.querySelector('#ir-preview-mensuel').textContent.replace(/\\s/g,'').includes('5000,00DH:0%')")));
ok("aperçu : 2e seuil mensuel 5 833,33 (70 000/12)", (await evalJs("document.querySelector('#ir-preview-mensuel').textContent.replace(/\\s/g,'').includes('5833,33')")));
// borne invalide (décroissante) → message d'erreur
await evalJs(`document.querySelectorAll('#ir-bareme-table .ir-borne')[1].value='30000'; irPreviewUpdate();`);
await sleep(200);
ok("bornes décroissantes → avertissement", (await evalJs("document.querySelector('#ir-preview-mensuel').textContent.includes('Bornes croissantes requises')")));
// bornes égales → refus aussi
await evalJs(`document.querySelectorAll('#ir-bareme-table .ir-borne')[1].value='60000'; irPreviewUpdate();`);
await sleep(200);
ok("bornes égales → avertissement", (await evalJs("document.querySelector('#ir-preview-mensuel').textContent.includes('Bornes croissantes requises')")));

/* ============ T4 : enregistrement + synchronisation paie ============ */
console.log("— T4: enregistrement & synchronisation moteur");
// état de référence : paie de Yasmine (SNI ≈ 12 844 → tranche 34 %) avec barème légal
await evalJs(`setActiveClient('c_atlas')`);
await sleep(700);
await evalJs(`payPeriod='2026-11'; payRunOne('e1')`);
await sleep(600);
const irAvant = await evalJs(`(async()=>{const p=await dbAll('payslips');const s=p.find(x=>x.empId==='e1'&&x.period==='2026-11');return s?s.irNet:null;})()`);
ok("IR de référence calculé (barème légal, tranche 34 %)", irAvant !== null && irAvant > 2000, String(irAvant));

// exonère jusqu'à 200 000 DH/an (seuil mensuel 16 666,67 > SNI 12 844) → IR doit tomber à 0
// (les 5 bornes sont relevées pour garder une séquence strictement croissante)
await evalJs(`(function(){
  const b=document.querySelectorAll('#ir-bareme-table .ir-borne');
  b[0].value='200000'; b[1].value='210000'; b[2].value='220000'; b[3].value='230000'; b[4].value='240000';
  irPreviewUpdate();
})()`);
await sleep(200);
await evalJs(`document.querySelector('#ir-form').requestSubmit()`);
await sleep(700);
const savedBareme = await evalJs(`(async()=>{const s=await dbGet('settings','paie');return s.baremeIR;})()`);
ok("barème persisté dans les settings (1re borne 200 000)", savedBareme && savedBareme[0].upTo === 200000);
ok("audit settings.baremeIR journalisé", (await evalJs(`(async()=>(await dbAll('audit')).some(a=>a.action==='settings.baremeIR'))()`)));
ok("moteur synchronisé : seuil mensuel 16 666,67", (await evalJs("PAYROLL_CONST.irBrackets[0].upTo")) === 16666.67);

// recalcul du bulletin avec le barème modifié → IR 0 (SNI sous le seuil)
await evalJs(`payRunOne('e1')`);
await sleep(600);
const irApres = await evalJs(`(async()=>{const p=await dbAll('payslips');const s=p.find(x=>x.empId==='e1'&&x.period==='2026-11');return s?s.irNet:null;})()`);
ok("bulletin recalculé : IR 0 sous le nouveau seuil d'exonération", irApres === 0, `${irAvant} → ${irApres}`);

// restauration du barème légal → IR de référence
await evalJs(`irRestoreLegal()`);
await sleep(700);
ok("tableau restauré : borne 40 000", (await evalJs("document.querySelector('#ir-bareme-table .ir-borne')?.value")) === "40000");
await evalJs(`document.querySelector('#ir-form').requestSubmit()`);
await sleep(700);
await evalJs(`payRunOne('e1')`);
await sleep(600);
const irRestaure = await evalJs(`(async()=>{const p=await dbAll('payslips');const s=p.find(x=>x.empId==='e1'&&x.period==='2026-11');return s?s.irNet:null;})()`);
ok("IR restauré à la valeur de référence", Math.abs((irRestaure ?? 0) - (irAvant ?? 0)) < 0.02, `${irRestaure}`);

/* ============ T5 : persistance après rechargement ============ */
console.log("— T5: persistance après rechargement");
// applique un barème personnalisé, recharge la page, vérifie que le moteur l'a rechargé
await evalJs(`(function(){
  const b=document.querySelectorAll('#ir-bareme-table .ir-borne');
  b[0].value='200000'; b[1].value='210000'; b[2].value='220000'; b[3].value='230000'; b[4].value='240000';
  irPreviewUpdate();
})()`);
await evalJs(`document.querySelector('#ir-form').requestSubmit()`);
// requestSubmit n'attend pas le handler async (dbPut) : poll jusqu'à persistance effective
await evalJs(`(async()=>{
  for (let i=0;i<50;i++){
    const s=await dbGet('settings','paie');
    if (s && s.baremeIR && s.baremeIR[0].upTo===200000) return true;
    await new Promise(r=>setTimeout(r,100));
  }
  return false;
})()`);
await S("Page.navigate", { url: APP });
await sleep(1500);
// la session sessionStorage survit au rechargement : reconnexion seulement si le login est affiché
const needsLogin = await evalJs("!!document.querySelector('#login-view')");
if (needsLogin) {
  await evalJs(`document.querySelector('#login-view input[name=login]').value='admin'; document.querySelector('#login-view input[name=pass]').value='admin123';`);
  await evalJs(`document.querySelector('#login-view form').requestSubmit()`);
  await sleep(1200);
}
await evalJs(`(async()=>{ if(!document.querySelector('#sidebar')) await boot(); })()`);
await sleep(800);
const borneApresReload = await evalJs("baremeIRAnnuel[0].upTo");
ok("barème personnalisé rechargé au démarrage (borne 200 000)", borneApresReload === 200000, String(borneApresReload));
// remet le barème légal pour l'état final
await evalJs(`go('settings')`);
await sleep(700);
await evalJs(`irRestoreLegal()`);
await sleep(700);
await evalJs(`document.querySelector('#ir-form').requestSubmit()`);
await sleep(600);

/* ============ T6 : charges de famille LF 2026 + déclarations ============ */
console.log("— T6: charges de famille 50 DH & déclaration IR");
ok("déduction famille 50 DH/mois (LF 2026)", (await evalJs("PAYROLL_CONST.familyDeduction")) === 50);
// payPeriod a été réinitialisé au mois courant par le rechargement : recalculer le bulletin
await evalJs(`setActiveClient('c_atlas')`);
await sleep(500);
await evalJs(`payPeriod='2026-11'; payRunOne('e1')`);
await sleep(600);
const ded = await evalJs(`(async()=>{const p=await dbAll('payslips');const s=p.find(x=>x.empId==='e1'&&x.period==='2026-11');return s?s.dedFamille:null;})()`);
ok("bulletin : déduction famille appliquée (Yasmine 2 enfants + conjoint ? fiche : conjointCharge=false → 2×50=100)", ded !== null && Math.abs(ded - 100) < 0.02, String(ded));
// la déclaration IR (DGI 9421) doit exister et refléter le barème
await evalJs(`go('declarations')`);
await sleep(700);
ok("déclaration IR DGI 9421 accessible", (await evalJs("document.body.textContent.includes('9421')")));
await shot("41-settings-ir-apres");

/* ============ T7 : responsive + console ============ */
console.log("— T7: responsive & console");
await S("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 2, mobile: true });
await sleep(400);
await evalJs(`go('settings')`);
await sleep(700);
const scroll375 = await evalJs("document.documentElement.scrollWidth");
ok("pas de scroll horizontal à 375px (Paramètres + bloc IR)", scroll375 <= 375, `scrollWidth=${scroll375}`);
await shot("42-settings-ir-mobile");
ok("aucune erreur console pendant tout le run", consoleErrors.length === 0, consoleErrors[0] || "");

console.log(`\n════ E2E BARÈME IR : ${pass} réussis, ${fail} échecs ════`);
console.log("captures : " + SHOTS);
ws.close();
process.exit(fail ? 1 : 0);
