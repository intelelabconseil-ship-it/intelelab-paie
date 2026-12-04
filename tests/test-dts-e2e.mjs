// Suite E2E du volet DTS (Déclaration des traitements et salaires — v2.4.0)
// via CDP (WebSocket direct). Prérequis : preview :3000 + Chrome CDP :9222 + module ws.
// Scénario : paie Atlas sur 12 mois → onglet DTS → contrôles → XML téléchargé.
import WebSocket from "ws";
import fs from "fs";

const CDP_HTTP = "http://127.0.0.1:9222";
const APP = "http://127.0.0.1:3000/";
const SHOTS = "/home/z/my-project/rea-analysis/app-shots";
const DL = "/tmp/dts-download";
fs.mkdirSync(SHOTS, { recursive: true });
fs.rmSync(DL, { recursive: true, force: true });
fs.mkdirSync(DL, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ver = await fetch(`${CDP_HTTP}/json/version`).then((r) => r.json());
const ws = new WebSocket(ver.webSocketDebuggerUrl);
let msgId = 0;
const pending = new Map();
const consoleMsgs = [];

ws.on("message", (data) => {
  const m = JSON.parse(data.toString());
  if (m.id && pending.has(m.id)) {
    const { resolve, reject } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? reject(new Error(m.error.message)) : resolve(m.result);
  } else if (m.method === "Runtime.consoleAPICalled") {
    consoleMsgs.push({ type: m.params.type, text: m.params.args.map((a) => a.value ?? a.description ?? "").join(" ") });
  } else if (m.method === "Runtime.exceptionThrown") {
    consoleMsgs.push({ type: "EXCEPTION", text: m.params.exceptionDetails.text + " " + (m.params.exceptionDetails.exception?.description || "") });
  }
});
await new Promise((r) => ws.on("open", r));

async function send(method, params = {}, sessionId) {
  const id = ++msgId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error("timeout " + method)); } }, 40000);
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
await S("Network.enable");
await S("Network.setCacheDisabled", { cacheDisabled: true });
await S("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: DL, eventsEnabled: true });
await S("Page.addScriptToEvaluateOnNewDocument", {
  source: `window.confirm = () => true; window.alert = () => {};
    indexedDB.deleteDatabase("intelelab-paie");`,
});
await S("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

let pass = 0, fail = 0;
const ok = (name, cond, extra = "") => {
  cond ? pass++ : fail++;
  console.log(`${cond ? "✓" : "✗ ÉCHEC"} ${name}${extra ? " — " + extra : ""}`);
  if (!cond) process.exitCode = 1;
};
const navigate = async (url) => { await S("Page.navigate", { url }); await sleep(1000); };
const evalJs = async (expr) => {
  const r = await S("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("JS: " + r.exceptionDetails.exception?.description?.slice(0, 400));
  return r.result.value;
};
const shot = async (name) => {
  const r = await S("Page.captureScreenshot", { format: "jpeg", quality: 55 });
  fs.writeFileSync(`${SHOTS}/${name}.jpg`, Buffer.from(r.data, "base64"));
};

/* ============ T1 : login + paie Atlas 12 mois ============ */
console.log("— T1: préparation paie Atlas sur 12 mois 2026");
await navigate(APP);
await sleep(800);
await evalJs(`document.querySelector('#login-view input[name=login]').value='admin';`);
await evalJs(`document.querySelector('#login-view input[name=pass]').value='admin123';`);
await evalJs(`document.querySelector('#login-view form').requestSubmit()`);
await sleep(1000);
ok("connexion admin", await evalJs("!!document.querySelector('#sidebar')"));
await evalJs(`(async()=>{ await setActiveClient("c_atlas"); })()`);
await sleep(700);
// paie des 12 mois de 2026
await evalJs(`(async()=>{
  for (let m = 1; m <= 12; m++) {
    payPeriod = '2026-' + String(m).padStart(2, '0');
    await payRunAll();
  }
})()`);
await sleep(3500);
const nSlips = await evalJs("(async()=>(await dbAllFor('payslips')).length)()");
ok("36 bulletins Atlas (3 salariés × 12 mois)", nSlips === 36, String(nSlips));

/* ============ T2 : rubrique Déclarations — onglets ============ */
console.log("— T2: rubrique Déclarations à onglets");
await evalJs("go('declarations')");
await sleep(700);
ok("titre « Déclarations »", (await evalJs("document.querySelector('.page-title h1')?.textContent")) === "Déclarations");
const tabs = await evalJs("[...document.querySelectorAll('.tabs button')].map(b=>b.textContent.trim())");
ok("2 onglets présents", tabs.length === 2, tabs.join(" | "));
ok("onglet CNSS (mensuel)", tabs.some((t) => t.includes("CNSS")), tabs.join(" | "));
ok("onglet DTS 9421 (annuel)", tabs.some((t) => t.includes("Traitements & salaires")), tabs.join(" | "));
ok("volet social actif par défaut : bordereau CNSS", (await evalJs("document.getElementById('content').textContent.includes('Bordereau CNSS')")));
ok("l'ancien contenu (état IR mensuel) toujours là", (await evalJs("document.getElementById('content').textContent.includes('IR — état DGI')")));
await shot("20-declarations-onglet-social");

// bascule vers l'onglet DTS
await evalJs(`(async()=>{ declTab='dts'; await refreshContent(); })()`);
await sleep(700);
ok("volet DTS affiché : titre état 9421", (await evalJs("document.getElementById('content').textContent.includes('Déclaration des traitements et salaires')")));
ok("mention art. 79 CGI", (await evalJs("document.getElementById('content').textContent.includes('art. 79 CGI')")));
ok("échéance 1er mars 2027 affichée", (await evalJs("document.getElementById('content').textContent.includes('1er mars 2027')")));
ok("sélecteur d'année présent", (await evalJs("!!document.querySelector('.card select')")));
const annees = await evalJs("[...document.querySelectorAll('.card select option')].map(o=>o.value)");
ok("année 2026 sélectionnable", annees.includes("2026"), annees.join(","));
await shot("21-declarations-dts");

/* ============ T3 : tableau DTS — colonnes SIMPL ============ */
console.log("— T3: tableau du personnel permanent");
const headers = await evalJs("[...document.querySelectorAll('table.tbl tr:first-child th')].map(t=>t.textContent.trim())");
const need = ["Matricule", "Nom", "Prénom", "N° CNI", "Identifiant fiscal", "Revenu brut imposable", "Total des déductions", "Revenu net imposable", "I.R. prélevé", "Période (mois)"];
for (const h of need) ok(`colonne « ${h} »`, headers.includes(h), headers.join(" | "));
const rows = await evalJs("[...document.querySelectorAll('table.tbl tr')].filter(r=>r.querySelector('td')).length");
ok("3 lignes salariés + ligne TOTAUX", rows === 4, String(rows));
const totals = await evalJs("[...document.querySelectorAll('table.tbl tr.total td')].map(t=>t.textContent.trim())");
ok("ligne TOTAUX présente (colspan 5 + 5 montants + période)", totals.length === 6 && totals[0] === "TOTAUX", totals.join(" | "));
// KPI
const kpis = await evalJs("[...document.querySelectorAll('.kpi .n')].map(e=>e.textContent.trim())");
ok("KPI : 3 salariés déclarés", kpis[0] === "3", kpis.join(" | "));
ok("KPI : IR prélevé annuel 36 165,96 DH", kpis[3].includes("165,96"), kpis[3]);
ok("contrôles : 0 erreur bloquante", (await evalJs("!!document.querySelector('.note') && document.getElementById('content').textContent.includes('prête pour dépôt')")),
  await evalJs("document.querySelector('.card h3 .badge')?.textContent || '—'"));

/* ============ T4 : cohérence des montants avec les bulletins ============ */
console.log("— T4: cohérence moteur");
const coherent = await evalJs(`(async()=>{
  const dts = dtsLoad();
  const slips = (await dbAllFor('payslips')).filter(s=>s.period.startsWith('2026'));
  const l1 = dts.lignes.find(l=>l.matricule==='EMP001');
  const e1slips = slips.filter(s=>s.empId==='e1');
  const okBrut = Math.abs(l1.revenuBrutImposable - e1slips.reduce((t,s)=>t+s.sbi,0)) < 0.05;
  const okIr = Math.abs(l1.irPreleve - e1slips.reduce((t,s)=>t+s.irNet,0)) < 0.05;
  const okDed = Math.abs(l1.totalDeduction - e1slips.reduce((t,s)=>t+s.cnss+s.amo+s.fraisPro,0)) < 0.05;
  const okTot = Math.abs(dts.totaux.irPreleve - slips.reduce((t,s)=>t+s.irNet,0)) < 0.05;
  return JSON.stringify({okBrut, okIr, okDed, okTot, ir: dts.totaux.irPreleve});
})()`);
const c = JSON.parse(coherent);
ok("EMP001 : brut annuel = Σ SBI", c.okBrut, coherent);
ok("EMP001 : IR annuel = Σ IR bulletins", c.okIr, coherent);
ok("EMP001 : déductions = Σ (CNSS+AMO+FP)", c.okDed, coherent);
ok("totaux XML = Σ IR de tous les bulletins", c.okTot, coherent);
const reduc = await evalJs("(dtsLoad().lignes.find(l=>l.matricule==='EMP002')||{}).nbrReductions");
ok("EMP002 : 4 réductions (3 enfants + conjoint)", reduc === 4, String(reduc));

/* ============ T5 : contrôles bloquants ============ */
console.log("— T5: contrôles avant dépôt");
// corrompre le CIN d'EMP001 → erreur bloquante, XML refusé
await evalJs(`(async()=>{
  const e = await dbGet('employees','e1');
  e.cin = 'XX';
  await dbPut('employees', e);
  await refreshContent();
})()`);
await sleep(700);
ok("CIN invalide → erreur bloquante affichée", (await evalJs("document.getElementById('content').textContent.includes('bloquante') && document.getElementById('content').textContent.includes('CIN')")));
const xmlBlocked = await evalJs(`(async()=>{ dtsDownloadXml(dtsLoad()); return true; })()`);
await sleep(500);
ok("génération XML bloquée (toast erreur)", (await evalJs("[...document.querySelectorAll('.toast.error')].some(t=>t.textContent.includes('bloqué'))")));
const dlEmpty1 = fs.readdirSync(DL).filter((f) => f.endsWith(".xml"));
ok("aucun fichier XML téléchargé", dlEmpty1.length === 0, dlEmpty1.join(","));
await shot("22-dts-erreurs-bloquantes");
// restauration
await evalJs(`(async()=>{
  const e = await dbGet('employees','e1');
  e.cin = 'AB123456';
  await dbPut('employees', e);
  await refreshContent();
})()`);
await sleep(700);
ok("CIN restauré : plus d'erreur", (await evalJs("document.getElementById('content').textContent.includes('prête pour dépôt')")));

/* ============ T6 : génération + téléchargement XML ============ */
console.log("— T6: téléchargement du XML");
await evalJs(`dtsDownloadXml(dtsLoad())`);
// attendre le téléchargement
let xmlFile = null;
for (let i = 0; i < 20 && !xmlFile; i++) {
  await sleep(300);
  const f = fs.readdirSync(DL).find((x) => x.endsWith(".xml"));
  if (f) xmlFile = `${DL}/${f}`;
}
ok("fichier XML téléchargé", !!xmlFile, xmlFile || "rien dans " + DL);
ok("toast succès affiché", (await evalJs("[...document.querySelectorAll('.toast:not(.error)')].some(t=>t.textContent.includes('généré'))")));
if (xmlFile) {
  const xml = fs.readFileSync(xmlFile, "utf8");
  ok("nom officiel IR_<IF>_<année>", /IR_40125896_2026\.xml$/.test(xmlFile), xmlFile.split("/").pop());
  ok("prologue XML utf-8", xml.startsWith('<?xml version="1.0" encoding="utf-8"?>'));
  ok("racine TraitementEtSalaire", xml.includes("<TraitementEtSalaire"));
  ok("identifiant fiscal employeur", xml.includes("<identifiantFiscal>40125896</identifiantFiscal>"));
  ok("effectif total 3", xml.includes("<effectifTotal>3</effectifTotal>"));
  ok("3 blocs PersonnelPermanent", (xml.match(/<PersonnelPermanent>/g) || []).length === 3);
  ok("CIN EMP001", xml.includes("<numCNI>AB123456</numCNI>"));
  ok("montant IR à 2 décimales", /<irPreleve>\d+\.\d{2}<\/irPreleve>/.test(xml));
  const m = xml.match(/<totalMtIrPrelevePP>([\d.]+)</);
  ok("totalMtIrPrelevePP = 36165.96", m && m[1] === "36165.96", m && m[1]);
  ok("collections vides émises", xml.includes("<listStagiaires />") && xml.includes("<listVersements />"));
  // comparaison structurelle avec le modèle officiel uploadé IR_1600029_2016.xml
  const model = fs.readFileSync("/home/z/my-project/upload/IR_1600029_2016.xml", "utf8");
  const tags = (s) => [...s.matchAll(/<([A-Za-z][\w]*)[ >/]/g)].map((x) => x[1]).filter((t) => !["xsd", "xsi", "xml"].includes(t));
  const modelTags = tags(model);
  const genTags = tags(xml);
  const missing = modelTags.filter((t) => !genTags.includes(t));
  ok("toutes les balises du modèle DGI présentes", missing.length === 0, missing.join(","));
  ok("audit loggé", (await evalJs(`(async()=>(await dbAll('audit')).some(a=>a.action==='dts.xml'))()`)));
}

/* ============ T7 : client sans paie + sans client ============ */
console.log("— T7: cas limites");
// client sans aucune paie : message d'aide + bouton XML désactivé
await evalJs(`(async()=>{ await setActiveClient('c_sud'); })()`);
await sleep(700);
await evalJs("go('declarations')");
await sleep(500);
await evalJs(`(async()=>{ declTab='dts'; await refreshContent(); })()`);
await sleep(600);
ok("client sans paie : message d'aide", (await evalJs("document.getElementById('content').textContent.includes('Aucune paie calculée en')")));
ok("bouton XML désactivé sans données", (await evalJs("document.querySelector('button.btn[onclick*=dtsDownloadXml]')?.disabled === true")));
await shot("22b-dts-client-sans-paie");
// sans client sélectionné : invitation
await evalJs(`(async()=>{ await setActiveClient(''); })()`);
await sleep(700);
await evalJs("go('declarations')");
await sleep(500);
ok("sans client : invitation à sélectionner", (await evalJs("document.getElementById('content').textContent.includes('Sélectionnez d\\'abord un client')")));

/* ============ T8 : responsive 375px ============ */
console.log("— T8: responsive mobile 375px");
await evalJs(`(async()=>{ await setActiveClient("c_atlas"); })()`);
await sleep(700);
await S("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
await sleep(500);
await evalJs(`(async()=>{ declTab='dts'; await refreshContent(); })()`);
await sleep(600);
const sw = await evalJs("document.documentElement.scrollWidth");
ok("pas de scroll horizontal à 375px (DTS)", sw <= 376, `scrollWidth=${sw}`);
await shot("23-dts-mobile-375");

/* ============ T9 : non-régression volet social ============ */
console.log("— T9: non-régression volet CNSS");
await S("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await sleep(400);
await evalJs(`(async()=>{ declTab='social'; await refreshContent(); })()`);
await sleep(600);
ok("bordereau CNSS toujours présent", (await evalJs("document.getElementById('content').textContent.includes('Bordereau CNSS')")));
ok("AMO / CNOPS présent", (await evalJs("document.getElementById('content').textContent.includes('AMO / CNOPS')")));
ok("TFP présente", (await evalJs("document.getElementById('content').textContent.includes('Taxe formation professionnelle')")));
ok("onglet DTS encore accessible", (await evalJs("[...document.querySelectorAll('.tabs button')].some(b=>b.textContent.includes('Traitements'))")));
await shot("24-declarations-social-regression");

/* ============ T10 : console propre ============ */
console.log("— T10: console navigateur");
const errors = consoleMsgs.filter((m) => m.type === "error" || m.type === "EXCEPTION");
ok("aucune erreur console", errors.length === 0, errors.slice(0, 3).map((e) => e.text.slice(0, 140)).join(" ;; "));
const dtsSelf = consoleMsgs.find((m) => m.text.includes("Auto-test DTS"));
ok("auto-test DTS sans échec", !dtsSelf || !dtsSelf.text.includes("ÉCHEC"));

console.log(`\n════ E2E DTS : ${pass} réussis, ${fail} échecs ════`);
console.log("captures :", SHOTS);
console.log("XML téléchargé :", xmlFile);
process.exit(fail ? 1 : 0);
