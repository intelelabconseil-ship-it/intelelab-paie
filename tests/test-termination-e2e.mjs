// E2E du module « Licenciement & sorties » (v2.2.0) via CDP.
// Prérequis : preview :3000 + Chrome CDP :9222 + module ws (dans tests/).
// Usage: node test-termination-e2e.mjs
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
const opened = new Promise((r) => ws.on("open", r));
await opened;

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
await S("Network.enable");
await S("Network.setCacheDisabled", { cacheDisabled: true });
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
async function navigate(url) { await S("Page.navigate", { url }); await sleep(1000); }
async function evalJs(expr) {
  const r = await S("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("JS: " + r.exceptionDetails.exception?.description?.slice(0, 400));
  return r.result.value;
}
async function shot(name) {
  const r = await S("Page.captureScreenshot", { format: "jpeg", quality: 55 });
  fs.writeFileSync(`${SHOTS}/${name}.jpg`, Buffer.from(r.data, "base64"));
}
const txt = async (sel) => evalJs(`document.querySelector('${sel}')?.textContent || ""`);

/* ============ T1 : login + accès au module ============ */
console.log("— T1: accès au module Licenciement & sorties");
await navigate(APP);
await sleep(600);
await evalJs(`document.querySelector('#login-view input[name=login]').value='admin'; document.querySelector('#login-view input[name=pass]').value='admin123';`);
await evalJs(`document.querySelector('#login-view form').requestSubmit()`);
await sleep(900);
ok("connexion admin", (await evalJs("!!document.querySelector('#sidebar')")));
ok("entrée menu « Licenciement & sorties » (admin)", (await evalJs("[...document.querySelectorAll('#menu button')].some(b=>b.textContent.includes('Licenciement & sorties'))")));
ok("version 2.2.0 affichée", (await evalJs("document.body.textContent.includes('v2.2.0')")));
ok("auto-test licenciement sans erreur console", consoleErrors.length === 0, consoleErrors[0] || "");

/* ============ T2 : portée client — page « Tous les clients » ============ */
console.log("— T2: portée client");
await evalJs(`go('termination')`);
await sleep(700);
ok("page refuse en mode « Tous les clients »", (await txt(".empty, .note")) !== "");
ok("invite à sélectionner un client", (await evalJs("document.body.textContent.includes('Sélectionnez d\\'abord un client')")));

// sélection du client Atlas Textile
await evalJs(`setActiveClient('c_atlas')`);
await sleep(900);
ok("simulateur affiché pour Atlas", (await evalJs("!!document.querySelector('#term-emp')")));
ok("3 salariés d'Atlas dans le select (+ saisie libre)", (await evalJs("document.querySelectorAll('#term-emp option').length")) === 4);
await shot("30-term-atlas");

/* ============ T3 : préremplissage salarié + calcul en direct ============ */
console.log("— T3: préremplissage & calcul");
// Benjelloun Karim : EMP002, 9 800 DH, embauche 2015-01-15, cadre? poste "Comptable senior" → employé
await evalJs(`termFillFromEmp('e2')`);
await sleep(300);
ok("salaire prérempli 9 800", (await evalJs("document.querySelector('#term-salaire').value")) === "9800");
ok("embauche préremplie 2015-01-15", (await evalJs("document.querySelector('#term-debut').value")) === "2015-01-15");
ok("contrat CDI détecté", (await evalJs("document.querySelector('#term-contrat').value")) === "CDI");
ok("résultat calculé en direct", (await evalJs("!!document.querySelector('#term-result .kpi')")));
// vérif moteur : ancienneté 2015-01-15 → aujourd'hui, tranche 10-11 ans => calcul cohérent
const kpi = await evalJs("[...document.querySelectorAll('#term-result .kpi .n')].map(x=>x.textContent)");
ok("2 KPI affichés (indemnité + total)", kpi.length === 2, kpi.join(" | "));
// changement de motif → abusif : total augmente
await evalJs(`document.querySelector('#term-motif').value='abusif'; termRecalc();`);
await sleep(200);
const kpiAbusif = await evalJs("[...document.querySelectorAll('#term-result .kpi .n')].map(x=>x.textContent)");
ok("motif abusif → total majoré", kpiAbusif[1] !== kpi[1], `${kpi[1]} → ${kpiAbusif[1]}`);
// faute grave → indemnité 0
await evalJs(`document.querySelector('#term-motif').value='faute-grave'; termRecalc();`);
await sleep(200);
const kpiFg = await evalJs("[...document.querySelectorAll('#term-result .kpi .n')].map(x=>x.textContent)");
ok("faute grave → indemnité 0,00 DH", kpiFg[0].includes("0,00"), kpiFg[0]);
// retour motif normal pour la sauvegarde
await evalJs(`document.querySelector('#term-motif').value='licenciement'; termRecalc();`);
await sleep(200);

/* ============ T4 : validation moteur dans le navigateur ============ */
console.log("— T4: moteur (cas de référence du site)");
const m = await evalJs(`(function(){
  const r = computeTermination({categorie:"cadre",typeContrat:"CDI",salaireBrut:12000,dateDebut:"2015-01-01",dateFin:"2023-01-01"});
  return {sev:r.severance, total:r.total, heures:r.totalHeures, notice:r.notice.montant};
})()`);
ok("8 ans cadre 12 000 → 57 300,96 (art. 52)", Math.abs(m.sev - 57300.96) < 0.02, m.sev.toFixed(2));
ok("préavis cadre 3 mois → 36 000", Math.abs(m.notice - 36000) < 0.02, m.notice.toFixed(2));
ok("total 93 300,96", Math.abs(m.total - 93300.96) < 0.02, m.total.toFixed(2));
ok("912 heures cumulées", Math.abs(m.heures - 912) < 0.01, String(m.heures));

/* ============ T5 : enregistrement + état imprimable ============ */
console.log("— T5: enregistrement & état");
await evalJs(`termSave()`);
await sleep(900);
ok("état imprimable ouvert", (await evalJs("document.body.textContent.includes('État d\\'indemnités de fin de contrat')")));
ok("logo INTELELAB sur l'état", (await evalJs("!!document.querySelector('.doc-head img')")));
ok("identité client Atlas sur l'état", (await evalJs("document.body.textContent.includes('Atlas Textile SARL')")));
ok("signature cabinet + salarié", (await evalJs("document.body.textContent.includes('Le cabinet INTELELAB CONSEIL') && document.body.textContent.includes('Le salarié')")));
ok("montant total affiché", (await evalJs("document.body.textContent.includes('TOTAL NET À PAYER')")));
await shot("31-term-etat");

/* ============ T6 : dossiers enregistrés + scoping ============ */
console.log("— T6: dossiers & scoping par client");
await evalJs(`go('termination')`);
await sleep(700);
let nDoss = await evalJs("(async()=>(await dbAllFor('terminations')).length)()");
ok("dossier enregistré pour Atlas (1 nouveau + 1 seed)", nDoss === 2, String(nDoss));
ok("dossier visible dans le tableau du client", (await evalJs("document.body.textContent.includes('Benjelloun')")));
// Sud Agro : uniquement le dossier du seed
await evalJs(`setActiveClient('c_sud')`);
await sleep(800);
nDoss = await evalJs("(async()=>(await dbAllFor('terminations')).length)()");
ok("scoping : Sud Agro ne voit que son dossier seed", nDoss === 1, String(nDoss));
ok("dossier seed Bourkia (saisie libre) présent", (await evalJs("document.body.textContent.includes('Bourkia')")));
ok("badge « saisie libre »", (await evalJs("document.body.textContent.includes('saisie libre')")));
// Médina : rien
await evalJs(`setActiveClient('c_medina')`);
await sleep(800);
nDoss = await evalJs("(async()=>(await dbAllFor('terminations')).length)()");
ok("scoping : Médina Digital n'a aucun dossier", nDoss === 0, String(nDoss));
await shot("32-term-sud");

/* ============ T7 : audit + export/import ============ */
console.log("— T7: audit & sauvegarde");
const auditHas = await evalJs("(async()=>(await dbAll('audit')).some(a=>a.action==='termination.save'))()");
ok("audit trace l'enregistrement (termination.save)", auditHas);
const exportOk = await evalJs("(async()=>{const p=await exportAll();const t=p.data.terminations||[];return t.length===3 && t.every(d=>d.result && d.result.total>=0);})()");
ok("export JSON inclut les 3 dossiers (2 Atlas + 1 Sud) avec résultats", exportOk);
ok("suppression client en cascade inclurait les dossiers", (await evalJs("CLIENT_SCOPED.includes('terminations')")));

/* ============ T8 : saisie libre (hors effectif) ============ */
console.log("— T8: saisie libre");
await evalJs(`setActiveClient('c_medina')`);
await sleep(800);
await evalJs(`document.querySelector('#term-salaire').value='5000';`);
await evalJs(`document.querySelector('#term-debut').value='2020-01-01';`);
await evalJs(`document.querySelector('#term-fin').value='2023-01-01';`);
await evalJs(`document.querySelector('#term-conges').value='10';`);
await evalJs(`termRecalc();`);
await sleep(300);
const libre = await evalJs(`termState.result`);
ok("saisie libre : indemnité 7 539,84 (exemple site)", Math.abs(libre.severance - 7539.84) < 0.02, libre.severance.toFixed(2));
ok("saisie libre : congés 1 923,08", Math.abs(libre.congesMontant - 1923.08) < 0.02, libre.congesMontant.toFixed(2));
ok("saisie libre : total 15 462,92 + préavis employé 2 ans = 5 000", Math.abs(libre.total - 7539.84 - 1923.08 - 5000) < 0.02, libre.total.toFixed(2));

/* ============ T9 : bouton fiche salarié + rôles ============ */
console.log("— T9: fiche salarié & rôles");
await evalJs(`go('employees')`);
await sleep(700);
await evalJs(`[...document.querySelectorAll('table.tbl tbody tr, table.tbl tr')].find(r=>r.textContent.includes('Daoudi'))?.querySelector('button[onclick*="empView"]')?.click()`);
await sleep(400);
ok("bouton « Simuler un licenciement » dans la fiche salarié", (await evalJs("!![...document.querySelectorAll('.modal button')].find(b=>b.textContent.includes('Simuler un licenciement'))")));
await shot("33-term-fiche-btn");
// compta n'a pas accès
await evalJs(`logout()`);
await sleep(900);
await evalJs(`document.querySelector('#login-view input[name=login]').value='compta'; document.querySelector('#login-view input[name=pass]').value='compta123';`);
await evalJs(`document.querySelector('#login-view form').requestSubmit()`);
await sleep(900);
const comptaMenu = await evalJs("[...document.querySelectorAll('#menu button')].some(b=>b.textContent.includes('Licenciement'))");
ok("rôle compta : module absent du menu", !comptaMenu);
const comptaGo = await evalJs(`(function(){go('termination');return new Promise(r=>setTimeout(()=>r(!!document.querySelector('#toasts .toast')||!document.querySelector('#term-emp')),400))})()`);
ok("rôle compta : accès direct bloqué", comptaGo);
// rhw y a accès (session simulée, comme l'e2e existant — le seed ne crée pas ce compte)
const rhwMenu = await evalJs(`(async()=>{
  sessionStorage.setItem('il_session', JSON.stringify({login:'rhw1',name:'RH',role:'rhw'}));
  await render();
  return new Promise(r=>setTimeout(()=>r([...document.querySelectorAll('#menu button')].some(b=>b.textContent.includes('Licenciement'))),300));
})()`);
ok("rôle rhw : module présent dans le menu", rhwMenu);

/* ============ T10 : responsive + console ============ */
console.log("— T10: responsive & console");
await evalJs(`setActiveClient('c_medina')`);
await sleep(800);
await S("Emulation.setDeviceMetricsOverride", { width: 375, height: 800, deviceScaleFactor: 2, mobile: true });
await sleep(500);
await evalJs(`go('termination')`);
await sleep(700);
const scroll375 = await evalJs("document.documentElement.scrollWidth");
ok("pas de scroll horizontal à 375px (module)", scroll375 <= 375, `scrollWidth=${scroll375}`);
await shot("34-term-mobile");
ok("aucune erreur console pendant tout le run", consoleErrors.length === 0, consoleErrors[0] || "");

console.log(`\n════ E2E LICENCIEMENT : ${pass} réussis, ${fail} échecs ════`);
console.log("captures : " + SHOTS);
ws.close();
process.exit(fail ? 1 : 0);
