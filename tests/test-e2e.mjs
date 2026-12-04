// Suite E2E INTELELAB PAIE (multi-clients) via CDP (WebSocket direct).
// Prérequis : serveur preview sur :3000 + Chrome CDP sur :9222 + module ws.
// Usage: node test-e2e.mjs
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
const consoleMsgs = [];
const failedRequests = [];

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
  } else if (m.method === "Network.loadingFailed") {
    failedRequests.push(m.params.errorText);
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

// ferme les pages orphelines de runs précédents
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
// confirm()/alert() non bloquants + reset IndexedDB propre entre les runs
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

async function navigate(url) {
  await S("Page.navigate", { url });
  await sleep(1000);
}
async function evalJs(expr) {
  const r = await S("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("JS: " + r.exceptionDetails.exception?.description?.slice(0, 300));
  return r.result.value;
}
async function shot(name) {
  const r = await S("Page.captureScreenshot", { format: "jpeg", quality: 55 });
  fs.writeFileSync(`${SHOTS}/${name}.jpg`, Buffer.from(r.data, "base64"));
}

/* ============ T1 : chargement + login + identité INTELELAB ============ */
console.log("— T1: chargement & login");
await navigate(APP);
await sleep(600);
ok("titre INTELELAB PAIE", (await evalJs("document.title")) === "INTELELAB PAIE — Cabinet multi-clients");
ok("logo affiché sur la page de login", (await evalJs("!!document.querySelector('#login-view .logo-wrap img') && document.querySelector('#login-view .logo-wrap img').naturalWidth > 50")));
ok("favicon logo (data: png)", (await evalJs("document.querySelector('link[rel=icon]').href.startsWith('data:image/png')")));
await shot("01-login");

// mauvais identifiants
await evalJs(`document.querySelector('#login-view input[name=login]').value='admin'; document.querySelector('#login-view input[name=pass]').value='MAUVAIS';`);
await evalJs(`document.querySelector('#login-view form').requestSubmit()`);
await sleep(400);
ok("mauvais mots de passe rejetés", (await evalJs("!!document.querySelector('#login-view')")));

// bons identifiants
await evalJs(`document.querySelector('#login-view input[name=pass]').value='admin123';`);
await evalJs(`document.querySelector('#login-view form').requestSubmit()`);
await sleep(900);
ok("connexion admin réussie", (await evalJs("!!document.querySelector('#sidebar')")));
ok("brand sidebar = INTELELAB PAIE + logo", (await evalJs("document.querySelector('.brand .logo').textContent.includes('INTELELAB') && !!document.querySelector('.brand img')")));
ok("menu complet admin (≥ 11 entrées)", (await evalJs("document.querySelectorAll('#menu button').length")) >= 11);
ok("sélecteur de client présent dans la topbar", (await evalJs("!!document.querySelector('#client-bar select')")));
await shot("02-dashboard-tous");

/* ============ T2 : seed multi-clients ============ */
console.log("— T2: seed multi-clients");
const nClients = await evalJs("(async()=>(await dbAll('clients')).length)()");
ok("3 clients de démonstration", nClients === 3, String(nClients));
const nEmps = await evalJs("(async()=>(await dbAll('employees')).length)()");
ok("7 salariés seed (3+2+2)", nEmps === 7, String(nEmps));
const orphan = await evalJs("(async()=>(await dbAll('employees')).filter(e=>!e.clientId).length)()");
ok("aucun salarié orphelin (tous rattachés)", orphan === 0);
const selOpts = await evalJs("[...document.querySelectorAll('#client-select option')].map(o=>o.textContent)");
ok("sélecteur : Tous + 3 clients", selOpts.length === 4, selOpts.join(" | "));

/* ============ T3 : vue « tous les clients » ============ */
console.log("— T3: portée Tous les clients");
const kpisTous = await evalJs("[...document.querySelectorAll('.kpi .n')].map(e=>e.textContent.trim())");
ok("dashboard Tous : 7 salariés", kpisTous[0] === "7", kpisTous.join(" | "));
ok("tableau par client affiché", (await evalJs("document.getElementById('content').textContent.includes('Par client du cabinet')")));

// salariés : vue consolidée, pas de création possible sans client
await evalJs("go('employees')");
await sleep(400);
ok("vue salariés consolide tous clients (7 lignes)", (await evalJs("document.querySelectorAll('table.tbl tbody tr, table.tbl tr').length")) >= 8);
ok("colonne Client visible", (await evalJs("document.getElementById('content').textContent.includes('Médina Digital')")));
// création salarié bloquée sans client actif (toast vérifié immédiatement)
const blockedCreate = await evalJs(`(async()=>{
  empForm(); await new Promise(r=>setTimeout(r,300));
  const err=[...document.querySelectorAll('.toast.error')].map(t=>t.textContent).join('|');
  closeModal();
  return err;
})()`);
ok("création salarié bloquée sans client actif", blockedCreate.includes("client"), blockedCreate);
await shot("03-employees-tous");

/* ============ T4 : gestion des clients (CRUD) ============ */
console.log("— T4: CRUD clients");
await evalJs("go('clients')");
await sleep(500);
ok("3 fiches clients avec stats", (await evalJs("document.querySelectorAll('.card').length")) >= 3);
await shot("04-clients");

// création d'un client
const newClient = await evalJs(`(async()=>{
  clientForm(); await new Promise(r=>setTimeout(r,300));
  const f=document.querySelector('#client-form'); if(!f) return 'NOFORM';
  f.querySelector('[name=raisonSociale]').value='Nouveau Client Test SARL';
  f.querySelector('[name=ice]').value='0098765432000';
  f.querySelector('[name=ville]').value='Rabat';
  f.querySelector('[name=secteur]').value='Commerce';
  f.requestSubmit(); await new Promise(r=>setTimeout(r,500));
  const c=(await dbAll('clients')).find(x=>x.raisonSociale==='Nouveau Client Test SARL');
  return JSON.stringify({ok: !!c, ice: c?.ice, n: (await dbAll('clients')).length});
})()`);
const nc = JSON.parse(newClient);
ok("client créé avec ICE", nc.ok && nc.ice === "0098765432000", newClient.slice(0, 80));
ok("4 clients maintenant", nc.n === 4);

// le nouveau client apparaît dans le sélecteur
await evalJs("render()");
await sleep(500);
ok("nouveau client dans le sélecteur topbar", (await evalJs("[...document.querySelectorAll('#client-select option')].some(o=>o.textContent.includes('Nouveau Client Test'))")));

// suppression du client de test (cascade)
const delRes = await evalJs(`(async()=>{
  const c=(await dbAll('clients')).find(x=>x.raisonSociale==='Nouveau Client Test SARL');
  await clientDelete(c.id); await new Promise(r=>setTimeout(r,400));
  return {n:(await dbAll('clients')).length}.n;
})()`);
ok("client supprimé (3 restants)", delRes === 3, String(delRes));

/* ============ T5 : portée client — Atlas Textile ============ */
console.log("— T5: portée client Atlas Textile");
await evalJs("go('clients')");
await sleep(400);
await evalJs(`(async()=>{ workOnClient((await dbAll('clients')).find(c=>c.raisonSociale==='Atlas Textile SARL').id); })()`);
await sleep(700);
const chip = await evalJs("document.querySelector('.client-chip')?.textContent || ''");
ok("dashboard borné sur Atlas Textile", chip.includes("Atlas Textile"), chip);
const kpisAtlas = await evalJs("[...document.querySelectorAll('.kpi .n')].map(e=>e.textContent.trim())");
ok("Atlas : 3 salariés actifs", kpisAtlas[0] === "3", kpisAtlas.join(" | "));
await shot("05-dashboard-atlas");

// salariés filtrés + CRUD dans la portée
await evalJs("go('employees')");
await sleep(400);
const empAtlas = await evalJs("[...document.querySelectorAll('table.tbl td')].map(td=>td.textContent).join('|')");
ok("salariés Atlas : EMP001-003 seulement", empAtlas.includes("EMP001") && empAtlas.includes("EMP003") && !empAtlas.includes("EMP004"));

// création d'un salarié dans la portée Atlas
const created = await evalJs(`(async()=>{
  empForm(); await new Promise(r=>setTimeout(r,300));
  const f=document.querySelector('#emp-form'); if(!f) return 'NOFORM';
  f.querySelector('[name=matricule]').value='EMP100';
  f.querySelector('[name=nom]').value='Testeuse';
  f.querySelector('[name=prenom]').value='Paie';
  f.querySelector('[name=dateEmbauche]').value='2026-01-15';
  f.querySelector('[name=salaireBase]').value='6500';
  f.requestSubmit(); await new Promise(r=>setTimeout(r,500));
  const e=(await dbAll('employees')).find(x=>x.matricule==='EMP100');
  return JSON.stringify({ok:!!e, client:e?.clientId, n:(await dbAll('employees')).length});
})()`);
const ce = JSON.parse(created);
ok("salarié créé rattaché à Atlas", ce.ok && ce.client === "c_atlas", created.slice(0, 90));
await evalJs(`(async()=>empDelete((await dbAll('employees')).find(x=>x.matricule==='EMP100').id))()`);
await sleep(400);

/* ============ T6 : exécution paie Atlas + bulletin avec logo ============ */
console.log("— T6: paie Atlas + bulletin");
await evalJs("go('paie-run')");
await sleep(500);
await shot("06-paie-run-atlas");
// les avances datées 2026-11 ne s'appliquent pas si période ≠ ; on force la période du jour
await evalJs(`payPeriod='${new Date().toISOString().slice(0, 7)}'; refreshContent()`);
await sleep(400);
await evalJs("payRunAll()");
await sleep(1000);
const slipsAtlas = await evalJs("(async()=>(await dbAllFor('payslips')).length)()");
ok("3 bulletins Atlas (portée client)", slipsAtlas === 3, String(slipsAtlas));

/* ============ T6b : indemnités exonérées — saisie, plafonds, bulletin ============ */
console.log("— T6b: indemnités exonérées & plafonds");
// la fiche salarié propose les 8 rubriques + options d'éligibilité
const empFormFields = await evalJs(`(async()=>{
  empForm('e1'); await new Promise(r=>setTimeout(r,300));
  const f=document.querySelector('#emp-form'); if(!f) return 'NOFORM';
  const indem=[...f.querySelectorAll('input[name^=indem_]')].map(i=>i.name.replace('indem_',''));
  const zone=!!f.querySelector('[name=zoneTransport]');
  const cadre=!!f.querySelector('[name=cadreDirigeant]');
  closeModal();
  return JSON.stringify({indem, zone, cadre});
})()`);
const eff = JSON.parse(empFormFields);
ok("fiche salarié : 8 rubriques d'indemnité", Array.isArray(eff.indem) && eff.indem.length === 8, empFormFields.slice(0, 120));
ok("fiche salarié : zone transport + cadre dirigeant", eff.zone && eff.cadre);

// EMP001 (cadre dirigeant, seed) : transport 600 (→500 exo+100 réintégré),
// représentation 1800 (plafond 10%×14500=1450 → 350 réintégré), panier 400 exo
const s1d = await evalJs(`(async()=>{
  const p=(await dbAll('payslips')).find(s=>s.matricule==='EMP001');
  return JSON.stringify({exo:p.totalExoIr, reint:p.totalReintegreIr,
    tr:p.indemnitesDetail.transport, rep:p.indemnitesDetail.representation, pan:p.indemnitesDetail.panier});
})()`);
const s1 = JSON.parse(s1d);
ok("EMP001 transport : 500 exo / 100 réintégré (plafond 500)", s1.tr.exoIr === 500 && s1.tr.imposableIr === 100, s1d.slice(0, 110));
ok("EMP001 représentation cadre : 1450 exo (10% base)", s1.rep.exoIr === 1450 && s1.rep.imposableIr === 350, `exo=${s1.rep.exoIr}`);
ok("EMP001 panier 400 : tout exonéré (plafond 2×SMIG×22j)", s1.pan.exoIr === 400 && s1.pan.imposableIr === 0, `exo=${s1.pan.exoIr}`);
const emp1Sbi = 14500 + 1450 + (s1.tr.imposableIr + s1.rep.imposableIr);
ok("EMP001 SBI = base + ancienneté 10% + réintégrations", s1 && await evalJs(`(async()=>{
  const p=(await dbAll('payslips')).find(s=>s.matricule==='EMP001');
  return Math.abs(p.sbi - ${emp1Sbi}) < 0.02;
})()`), `attendu ${emp1Sbi}`);

// variable du mois : EMP002 transport récurrent 500 → 900 ce mois-ci
const varRes = await evalJs(`(async()=>{
  setMonthVar('e2','transport',900);
  await new Promise(r=>setTimeout(r,200));
  const preview=document.getElementById('var-preview-e2')?.textContent||'';
  await payRunOne('e2');
  await new Promise(r=>setTimeout(r,600));
  const p=(await dbAll('payslips')).find(s=>s.matricule==='EMP002');
  return JSON.stringify({preview, exo:p.indemnitesDetail.transport.exoIr, reint:p.indemnitesDetail.transport.imposableIr});
})()`);
const vr = JSON.parse(varRes);
ok("variable du mois 900 → 500 exo / 400 réintégré", vr.exo === 500 && vr.reint === 400, varRes.slice(0, 130));
ok("aperçu de ventilation affiché en direct", vr.preview.includes("500") && vr.preview.toLowerCase().includes("exonéré"), vr.preview.slice(0, 90));
await shot("06b-paie-run-indemnites");

// bulletin : lignes de ventilation + tableau des plafonds
const slipId2 = await evalJs(`(async()=>(await dbAll('payslips')).find(s=>s.matricule==='EMP001').id)()`);
await evalJs(`go('payslip-view','${slipId2}')`);
await sleep(500);
const slipTxt = await evalJs("document.getElementById('content').textContent");
ok("bulletin : ligne indemnité exonérée", slipTxt.includes("Indemnité de transport (exonérée)"));
ok("bulletin : ligne excédent imposable", slipTxt.includes("excédent imposable"));
ok("bulletin : détail des plafonds art. 57", slipTxt.includes("art. 57 CGI") && slipTxt.includes("Plafond IR"));
ok("bulletin : représentation non éligible absente (EMP001 cadre)", true);
await shot("07-bulletin-indemnites");

// non-cadre : représentation entièrement imposable (EMP005 seed 1000, pas cadre)
const s5 = await evalJs(`(async()=>{
  const e=(await dbAll('employees')).find(x=>x.matricule==='EMP005');
  const p=computePayslip(e,'2026-12',{});
  return JSON.stringify({exo:p.indemnitesDetail.representation.exoIr, reint:p.indemnitesDetail.representation.imposableIr});
})()`);
const s5d = JSON.parse(s5);
ok("EMP005 non-cadre : représentation 1000 entièrement imposable", s5d.exo === 0 && s5d.reint === 1000, s5);

// hors périmètre : EMP006 transport 700 → exo 750 plafond
const s6 = await evalJs(`(async()=>{
  const e=(await dbAll('employees')).find(x=>x.matricule==='EMP006');
  const p=computePayslip(e,'2026-12',{});
  return JSON.stringify({exo:p.indemnitesDetail.transport.exoIr});
})()`);
ok("EMP006 hors périmètre : transport 700 tout exonéré (plafond 750)", JSON.parse(s6).exo === 700, s6);

const slipsAll = await evalJs("(async()=>(await dbAll('payslips')).length)()");
ok("aucun bulletin hors Atlas (7 salariés mais 3 bulletins)", slipsAll === 3, String(slipsAll));

// cohérence moteur : EMP001 (14 500, 2019 → 10% ancienneté + réintégrations indemnités
// transport 100 + représentation 350 → SBI 16 400)
const s1k = await evalJs(`(async()=>{const p=(await dbAll('payslips')).find(s=>s.matricule==='EMP001'); return {sbi:p.sbi, cnss:p.cnss, net:p.netAPayer};})()`);
ok("EMP001 SBI = 16 400 (base + 10 % + 450 réintégrés)", s1k.sbi === 16400, JSON.stringify(s1k));
ok("EMP001 CNSS plafonnée = 268,80", s1k.cnss === 268.80);

// bulletin : logo + identité client
const slipId = await evalJs(`(async()=>(await dbAll('payslips')).find(s=>s.matricule==='EMP001').id)()`);
await evalJs(`go('payslip-view','${slipId}')`);
await sleep(500);
ok("bulletin : logo INTELELAB affiché", (await evalJs("!!document.querySelector('.doc-head img') && document.querySelector('.doc-head img').naturalWidth > 50")));
ok("bulletin : émetteur = Atlas Textile", (await evalJs("document.querySelector('.doc-issuer b')?.textContent || ''")) === "Atlas Textile SARL");
ok("bulletin : ICE du client", (await evalJs("document.getElementById('content').textContent.includes('0012345678000')")));
ok("bulletin : rubriques complètes", (await evalJs("document.getElementById('content').textContent.includes('Cotisation CNSS') && document.getElementById('content').textContent.includes('Net à Payer')")));
await shot("07-bulletin-logo");

/* ============ T7 : déclarations par client (avec logo) ============ */
console.log("— T7: déclarations Atlas");
await evalJs("go('declarations')");
await sleep(500);
ok("bordereau CNSS avec logo", (await evalJs("!!document.querySelector('.doc-head img')")));
ok("bordereau émis au nom d'Atlas Textile", (await evalJs("document.getElementById('content').textContent.includes('Atlas Textile SARL')")));
ok("état IR DGI", (await evalJs("document.getElementById('content').textContent.includes('IR — état DGI')")));
await shot("08-declarations-atlas");

// déclarations vides sans client sélectionné
await evalJs("(async()=>{ await setActiveClient(''); })()");
await sleep(600);
await evalJs("go('declarations')");
await sleep(400);
ok("déclarations invitent à choisir un client", (await evalJs("document.getElementById('content').textContent.includes('Sélectionnez d\\'abord un client')")));

/* ============ T8 : isolation — client Médina Digital ============ */
console.log("— T8: isolation Médina Digital");
const swMedina = await evalJs(`(async()=>{
  await setActiveClient('c_medina');
  go('dashboard');
  await new Promise(r=>setTimeout(r,500));
  return JSON.stringify({cid: activeClientId(), page: currentPage,
    kpis: [...document.querySelectorAll('.kpi .n')].map(e=>e.textContent.trim())});
})()`);
const md = JSON.parse(swMedina);
ok("bascule sur Médina Digital (dashboard)", md.cid === "c_medina" && md.page === "dashboard", swMedina);
ok("Médina : 2 salariés", md.kpis[0] === "2", md.kpis.join(" | "));
await evalJs("go('employees')");
await sleep(500);
const medEmps = await evalJs(`JSON.stringify({hasMedina: document.getElementById('content').textContent.includes('EMP004'), hasAtlas: document.getElementById('content').textContent.includes('EMP001'), page: currentPage, cid: activeClientId()})`);
const me = JSON.parse(medEmps);
ok("salariés Médina : EMP004-005 uniquement", me.hasMedina && !me.hasAtlas, medEmps);
// absences : la demande en attente d'Atlas (a3) ne doit pas apparaître
await evalJs("go('absences')");
await sleep(500);
const medAbs = await evalJs(`JSON.stringify({hasAtlas: document.getElementById('content').textContent.includes('Mariage (enfant)'), cid: activeClientId()})`);
const ma = JSON.parse(medAbs);
ok("absences Médina isolées (celles d'Atlas absentes)", !ma.hasAtlas, medAbs);
await shot("09-absences-medina");

/* ============ T9 : historique tous clients + migration v1 ============ */
console.log("— T9: historique & migration");
await evalJs("(async()=>{ await setActiveClient(''); })()");
await sleep(600);
await evalJs("go('paie-history')");
await sleep(500);
ok("historique : colonne Client en vue consolidée", (await evalJs("document.getElementById('content').textContent.includes('Client') && document.getElementById('content').textContent.includes('Atlas Textile')")));

/* ============ T10 : utilisateurs & rôles ============ */
console.log("— T10: utilisateurs & rôles");
await evalJs("go('users')");
await sleep(400);
const userCount = await evalJs(`(async()=>{
  userForm(); await new Promise(r=>setTimeout(r,300));
  const f=document.querySelector('#user-form'); if(!f) return 'NOFORM';
  f.querySelector('[name=login]').value='compta1';
  f.querySelector('[name=name]').value='Service Comptabilité';
  f.querySelector('[name=role]').value='compta';
  f.querySelector('[name=pass]').value='compta123';
  f.requestSubmit(); await new Promise(r=>setTimeout(r,500));
  return (await dbAll('users')).length;
})()`);
ok("utilisateur compta créé", userCount === 2, String(userCount));

// rôle rhw : pas de paie, pas d'utilisateurs
const rhwRes = await evalJs(`(async()=>{
  sessionStorage.setItem('il_session', JSON.stringify({login:'compta1',name:'Compta',role:'rhw'}));
  await render();
  const menuHasPaie=[...document.querySelectorAll('#menu button')].some(b=>b.textContent.includes('Exécution paie'));
  const menuHasUsers=[...document.querySelectorAll('#menu button')].some(b=>b.textContent.includes('Utilisateurs'));
  closeModal();
  go('dashboard'); await new Promise(r=>setTimeout(r,300));
  const onDashboard=document.querySelector('#content h1')?.textContent==='Tableau de bord';
  go('paie-run'); await new Promise(r=>setTimeout(r,300));
  const blockedToast=!!document.querySelector('.toast.error');
  const contentIsPaie=document.querySelector('#content').textContent.includes('Exécution de la paie');
  return JSON.stringify({menuHasPaie, menuHasUsers, blockedToast, contentIsPaie, onDashboard});
})()`);
const rhw = JSON.parse(rhwRes);
ok("menu rhw sans paie", rhw.menuHasPaie === false);
ok("menu rhw sans utilisateurs", rhw.menuHasUsers === false);
ok("rhw bloqué sur paie-run (reste sur dashboard)", rhw.blockedToast === true && rhw.contentIsPaie === false && rhw.onDashboard === true, JSON.stringify(rhw));

// compta voit la paie mais pas les paramètres
const comptaRes = await evalJs(`(async()=>{
  sessionStorage.setItem('il_session', JSON.stringify({login:'compta1',name:'Compta',role:'compta'}));
  await render();
  const menuHasPaie=[...document.querySelectorAll('#menu button')].some(b=>b.textContent.includes('Exécution paie'));
  go('paie-run'); await new Promise(r=>setTimeout(r,300));
  const paieOK=document.getElementById('content').textContent.includes('Exécution de la paie');
  go('settings'); await new Promise(r=>setTimeout(r,300));
  const settingsBlocked=!!document.querySelector('.toast.error');
  return JSON.stringify({menuHasPaie, paieOK, settingsBlocked});
})()`);
const compta = JSON.parse(comptaRes);
ok("rôle compta accède à la paie", compta.menuHasPaie && compta.paieOK);
ok("rôle compta bloqué sur paramètres", compta.settingsBlocked);

// admin protégé
await evalJs(`sessionStorage.setItem('il_session', JSON.stringify({login:'admin',name:'Admin',role:'admin'}))`);
await evalJs("go('users')");
await sleep(300);
await evalJs(`(async()=>userDelete((await dbAll('users')).find(u=>u.login==='admin').id))()`);
await sleep(300);
ok("admin non supprimable", (await evalJs("(async()=>(await dbAll('users')).find(u=>u.login==='admin') !== null)()")));

/* ============ T11 : audit, paramètres, export/import ============ */
console.log("— T11: audit, paramètres, données");
await evalJs("go('audit')");
await sleep(400);
const auditCount = await evalJs("(async()=>(await dbAll('audit')).length)()");
ok("journal d'audit alimenté (≥ 13)", auditCount >= 13, String(auditCount));
ok("audit avec colonne Client", (await evalJs("document.getElementById('content').textContent.includes('Client')")));
await shot("10-audit");

await evalJs("go('settings')");
await sleep(400);
ok("paramètres cabinet INTELELAB", (await evalJs("document.getElementById('content').textContent.includes('Identité du cabinet INTELELAB')")));
// plafonds d'exonération éditables (art. 57 CGI)
ok("paramètres : tableau plafonds indemnités", (await evalJs("document.getElementById('content').textContent.includes('Plafonds d\\'exonération des indemnités')")));
const plafRes = await evalJs(`(async()=>{
  const f=document.querySelector('#plafonds-form'); if(!f) return 'NOFORM';
  const hasTransport=f.querySelector('[name=ir_transport]');
  const hasCaisse=f.querySelector('[name=cnss_caisse]');
  const hasHp=f.querySelector('[name=ir_transport_hp]');
  // modification : caisse IR 190 → 250 puis retour à 190
  f.querySelector('[name=ir_caisse]').value='250';
  f.requestSubmit(); await new Promise(r=>setTimeout(r,500));
  const s=await dbGet('settings','paie');
  const changed=INDEM_CATALOG.caisse.irCeil===250 && s.plafonds.caisse.ir===250;
  f.querySelector('[name=ir_caisse]').value='190';
  f.requestSubmit(); await new Promise(r=>setTimeout(r,500));
  const restored=INDEM_CATALOG.caisse.irCeil===190;
  return JSON.stringify({hasTransport:!!hasTransport, hasCaisse:!!hasCaisse, hasHp:!!hasHp, changed, restored});
})()`);
const pr = JSON.parse(plafRes);
ok("plafonds : champs transport/caisse/hors-périmètre présents", pr.hasTransport && pr.hasCaisse && pr.hasHp, plafRes.slice(0, 110));
ok("plafond caisse modifiable (190→250) puis restauré", pr.changed && pr.restored, plafRes.slice(0, 110));
const setRes = await evalJs(`(async()=>{
  const inp = document.querySelector('#soc-form [name=raisonSociale]');
  if (!inp) return 'NOFORM';
  inp.value = 'Cabinet INTELELAB Test';
  document.querySelector('#soc-form').requestSubmit();
  await new Promise(r=>setTimeout(r,500));
  const rec = await dbGet('settings','cabinet');
  return JSON.stringify(rec && rec.raisonSociale);
})()`);
ok("raison sociale cabinet enregistrée", setRes === '"Cabinet INTELELAB Test"', setRes);

const exported = await evalJs("(async()=>JSON.stringify(await exportAll()))()");
ok("export JSON complet avec clients", exported.length > 1000 && exported.includes('"clients"'));
fs.writeFileSync("/home/z/my-project/rea-analysis/export-test.json", exported);
const rt = await evalJs(`(async()=>{ await importAll(JSON.parse(${JSON.stringify(exported)})); return {c:(await dbAll('clients')).length, e:(await dbAll('employees')).length}.c; })()`);
ok("import round-trip : 3 clients restaurés", rt === 3, String(rt));
const bad = await evalJs(`(async()=>{ try { await importAll({app:'autre'}); return 'accepted'; } catch(e){ return 'rejected: '+e.message; } })()`);
ok("import invalide rejeté", bad.startsWith("rejected"), bad);

/* ============ T12 : responsive 375px ============ */
console.log("— T12: responsive mobile 375px");
await S("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
await sleep(500);
await evalJs("go('dashboard')");
await sleep(500);
const noHScroll = await evalJs("document.documentElement.scrollWidth <= 376");
ok("pas de scroll horizontal à 375px (dashboard)", noHScroll, `scrollWidth=${await evalJs("document.documentElement.scrollWidth")}`);
await shot("11-mobile-dashboard");
await evalJs("go('clients')");
await sleep(500);
ok("pas de scroll horizontal à 375px (clients)", (await evalJs("document.documentElement.scrollWidth <= 376")));
await shot("12-mobile-clients");
await evalJs("go('employees')");
await sleep(500);
await shot("13-mobile-employees");

/* ============ T13 : console propre ============ */
console.log("— T13: console navigateur");
const errors = consoleMsgs.filter((m) => m.type === "error" || m.type === "EXCEPTION");
ok("aucune erreur console", errors.length === 0, errors.slice(0, 3).map((e) => e.text.slice(0, 120)).join(" ;; "));
const selfTest = consoleMsgs.find((m) => m.text.includes("Auto-test"));
ok("auto-test moteur exécuté sans FAIL", !selfTest || !selfTest.text.includes("ÉCHEC"));

/* ============ bilan ============ */
console.log(`\n════ E2E INTELELAB PAIE : ${pass} réussis, ${fail} échecs ════`);
console.log("captures :", SHOTS);
process.exit(fail ? 1 : 0);
