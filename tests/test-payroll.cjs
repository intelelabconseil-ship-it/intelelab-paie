// Suite de tests du moteur de paie Maroc 2026 — exécutée avec Node.
// Charge le moteur depuis la source de vérité (humantal-src/payroll.js).
"use strict";
const fs = require("fs");
const vm = require("vm");
const src = fs.readFileSync("/home/z/my-project/scripts/humantal-src/payroll.js", "utf8");
vm.runInThisContext(src);

let pass = 0, fail = 0;
function approx(name, got, want, tol = 0.02) {
  const ok = Math.abs(got - want) <= tol;
  ok ? pass++ : fail++;
  console.log(`${ok ? "✓" : "✗ ÉCHEC"} ${name}: obtenu=${Number(got).toFixed(2)} attendu=${Number(want).toFixed(2)}`);
  if (!ok) process.exitCode = 1;
}

console.log("=== T1 : salarié 7 000 DH, 6 ans d'ancienneté, marié 2 enfants, conjoint à charge ===");
{
  const emp = { id:"1", matricule:"E1", nom:"X", prenom:"Y", salaireBase:7000, dateEmbauche:"2020-01-01", enfants:2, conjointCharge:true };
  const r = computePayslip(emp, "2026-01");
  approx("prime ancienneté 10%", r.primeAnc, 700);
  approx("SBI", r.sbi, 7700);
  approx("CNSS plafonnée 6000×4,48%", r.cnss, 268.80);
  approx("AMO 7700×2,26%", r.amo, 174.02);
  approx("frais pro 25% (SBI≥6500)", r.fraisPro, 1925.00);
  approx("SNI", r.sni, 5332.18);
  approx("IR brut 20% − 833,33", r.irBrut, 233.11);
  approx("déduction famille 3×50 (LF 2026)", r.dedFamille, 150);
  approx("IR net", r.irNet, round2(233.11 - 150));
  approx("net à payer", r.netAPayer, round2(7700 - 268.80 - 174.02 - round2(233.11 - 150)));
  approx("coût patronal", r.coutPatronal, 7700 + 6000*0.2109 + 7700*0.0411 + 7700*0.016 + 7700*0.0185);
}

console.log("\n=== T2 : salarié 5 000 DH, embauché 2025 (0% ancienneté), célibataire ===");
{
  const emp = { id:"2", matricule:"E2", nom:"A", prenom:"B", salaireBase:5000, dateEmbauche:"2025-06-01", enfants:0 };
  const r = computePayslip(emp, "2026-01");
  approx("pas de prime ancienneté", r.primeAnc, 0);
  approx("SBI", r.sbi, 5000);
  approx("CNSS 5000×4,48%", r.cnss, 224);
  approx("AMO", r.amo, 113);
  approx("frais pro 35% (SBI<6500)", r.fraisPro, 1750);
  approx("SNI", r.sni, 2913);
  approx("IR net tranche 0%", r.irNet, 0);
  approx("net à payer", r.netAPayer, 5000 - 224 - 113 - 0);
}

console.log("\n=== T3 : cadre 30 000 DH, 12 ans (15%), 4 enfants + conjoint (max 6) ===");
{
  const emp = { id:"3", matricule:"E3", nom:"C", prenom:"D", salaireBase:30000, dateEmbauche:"2014-01-01", enfants:4, conjointCharge:true };
  const r = computePayslip(emp, "2026-01");
  approx("prime ancienneté 15%", r.primeAnc, 4500);
  approx("SBI", r.sbi, 34500);
  approx("CNSS plafonnée", r.cnss, 268.80);
  approx("AMO", r.amo, 779.70);
  approx("frais pro plafonné 2916,67", r.fraisPro, 2916.67);
  const sni = 34500 - 268.80 - 779.70 - 2916.67;
  approx("SNI", r.sni, sni);
  approx("IR 37% − 2283,33", r.irBrut, sni * 0.37 - 2283.33);
  approx("déduction famille 5×50 (cap 6, LF 2026)", r.dedFamille, 250);
  approx("IR net", r.irNet, round2(sni * 0.37 - 2283.33 - 250));
}

console.log("\n=== T4 : heures supplémentaires + avance + mensualité prêt ===");
{
  const emp = { id:"4", matricule:"E4", nom:"E", prenom:"F", salaireBase:8200, dateEmbauche:"2018-01-01", enfants:1 };
  const r = computePayslip(emp, "2026-01", { hs25: 4, hs50: 2, avance: 1500, mensualite: 2000 });
  const hourly = 8200 / 191;
  approx("heures supp", r.heuresSupp, 4*hourly*1.25 + 2*hourly*1.5);
  approx("SBI", r.sbi, 8200 + 8200*0.10 + 4*hourly*1.25 + 2*hourly*1.5);
  approx("net = brutTotal − cotisations − IR − avance − prêt", r.netAPayer,
    r.brutTotal - r.cnss - r.amo - r.irNet - 1500 - 2000);
}

console.log("\n=== T5 : transport urbain 800 → 500 exo + 300 réintégré (plafond 500) ===");
{
  const emp = { id:"5", matricule:"E5", nom:"G", prenom:"H", salaireBase:6000, dateEmbauche:"2024-01-01" };
  const r = computePayslip(emp, "2026-01", { indemnites: { transport: 800 } });
  const t = r.indemnitesDetail.transport;
  approx("transport exonéré capé", t.exoIr, 500);
  approx("transport réintégré", t.imposableIr, 300);
  approx("SBI = base + ancienneté 5% + réintégration", r.sbi, 6000 + 300 + 300);
  approx("brut total", r.brutTotal, 6600 + 500);
  approx("assiette CNSS = SBI (plafonds IR et CNSS identiques)", r.assietteCnss, r.sbi);
  // ancienne API (opts.transport) toujours supportée
  const rOld = computePayslip(emp, "2026-01", { transport: 800 });
  approx("compat : opts.transport → ventilation identique", rOld.indemnitesDetail.transport.exoIr, 500);
}

console.log("\n=== T6 : transport hors périmètre → plafond 750 ===");
{
  const emp = { id:"6", matricule:"E6", nom:"I", prenom:"J", salaireBase:6000, dateEmbauche:"2024-01-01", zoneTransport: "Hors périmètre (750 DH)" };
  const r7 = computePayslip(emp, "2026-01", { indemnites: { transport: 700 } });
  approx("700 hors périmètre : tout exonéré", r7.indemnitesDetail.transport.exoIr, 700);
  const r8 = computePayslip(emp, "2026-01", { indemnites: { transport: 900 } });
  approx("900 hors périmètre : 750 exo", r8.indemnitesDetail.transport.exoIr, 750);
  approx("900 hors périmètre : 150 réintégré", r8.indemnitesDetail.transport.imposableIr, 150);
}

console.log("\n=== T7 : représentation — éligibilité cadre dirigeant et plafond 10 % ===");
{
  const ouvrier = { id:"7", matricule:"E7", nom:"K", prenom:"L", salaireBase:6000, dateEmbauche:"2020-01-01" };
  const r1 = computePayslip(ouvrier, "2026-01", { indemnites: { representation: 1500 } });
  approx("non-cadre : tout imposable", r1.indemnitesDetail.representation.exoIr, 0);
  approx("non-cadre : 1500 réintégré", r1.indemnitesDetail.representation.imposableIr, 1500);

  const dg = { ...ouvrier, poste: "Directeur Général" };
  const r2 = computePayslip(dg, "2026-01", { indemnites: { representation: 700 } });
  approx("DG 700 < 600 (10%) : tout exo", r2.indemnitesDetail.representation.exoIr, 600);
  approx("DG 700 : 100 réintégré", r2.indemnitesDetail.representation.imposableIr, 100);

  const dgFlag = { ...ouvrier, poste: "Chef d'atelier", cadreDirigeant: true };
  const r3 = computePayslip(dgFlag, "2026-01", { indemnites: { representation: 400 } });
  approx("flag cadreDirigeant : exo", r3.indemnitesDetail.representation.exoIr, 400);
}

console.log("\n=== T8 : panier — plafond 2 × SMIG horaire × 22 jours ouvrés ===");
{
  const emp = { id:"8", matricule:"E8", nom:"M", prenom:"N", salaireBase:6000, dateEmbauche:"2026-01-01" };
  const plafondPanier = round2(2 * 17.92 * 22);
  const r1 = computePayslip(emp, "2026-06", { indemnites: { panier: 300 } });
  approx("panier 300 < plafond : tout exo", r1.indemnitesDetail.panier.exoIr, 300);
  const r2 = computePayslip(emp, "2026-06", { indemnites: { panier: 1000 } });
  approx(`panier 1 000 : exo ${plafondPanier} (2×SMIG×22j)`, r2.indemnitesDetail.panier.exoIr, plafondPanier);
  approx("panier 1 000 : réintégré", r2.indemnitesDetail.panier.imposableIr, round2(1000 - plafondPanier));
}

console.log("\n=== T9 : plafonds fixes — caisse 190, salissure 210, outillage 100, lait 150 ===");
{
  const emp = { id:"9", matricule:"E9", nom:"O", prenom:"P", salaireBase:6000, dateEmbauche:"2026-01-01" };
  const r1 = computePayslip(emp, "2026-06", { indemnites: { caisse: 190, salissure: 210, outillage: 100, lait: 150 } });
  approx("cumul sous plafonds : 650 exo", r1.totalExoIr, 650);
  approx("cumul sous plafonds : rien de réintégré", r1.totalReintegreIr, 0);
  approx("assiette CNSS = base seule (exo CNSS aussi)", r1.assietteCnss, 6000);
  const r2 = computePayslip(emp, "2026-06", { indemnites: { caisse: 300, salissure: 100 } });
  approx("caisse 300 → exo 190", r2.indemnitesDetail.caisse.exoIr, 190);
  approx("caisse 300 → réintégré 110", r2.indemnitesDetail.caisse.imposableIr, 110);
}

console.log("\n=== T10 : déplacement forfaitaire — 100 % base plafonné à 5 000 ===");
{
  const emp = { id:"10", matricule:"E10", nom:"Q", prenom:"R", salaireBase:20000, dateEmbauche:"2026-01-01" };
  const r = computePayslip(emp, "2026-06", { indemnites: { deplacement: 8000 } });
  approx("déplacement 8 000 → exo 5 000", r.indemnitesDetail.deplacement.exoIr, 5000);
  approx("déplacement 8 000 → réintégré 3 000", r.indemnitesDetail.deplacement.imposableIr, 3000);
  const r2 = computePayslip({ ...emp, salaireBase: 4000 }, "2026-06", { indemnites: { deplacement: 5000 } });
  approx("base 4 000 : plafond = 4 000 (100 %)", r2.indemnitesDetail.deplacement.exoIr, 4000);
}

console.log("\n=== T11 : indemnités récurrentes de la fiche salarié (emp.indemnites) ===");
{
  const emp = { id:"11", matricule:"E11", nom:"S", prenom:"T", salaireBase:9800, dateEmbauche:"2015-01-15", indemnites: { transport: 500, caisse: 190 } };
  const r = computePayslip(emp, "2026-01");
  approx("transport récurrent 500 exo", r.indemnitesDetail.transport.exoIr, 500);
  approx("caisse récurrente 190 exo", r.indemnitesDetail.caisse.exoIr, 190);
  approx("SBI sans réintégration", r.sbi, 9800 + 9800 * 0.10);
  // variable du mois remplace la récurrente
  const r2 = computePayslip(emp, "2026-01", { indemnites: { transport: 900 } });
  approx("variable 900 remplace récurrente 500", r2.indemnitesDetail.transport.montant, 900);
  approx("variable 900 → réintégré 400", r2.indemnitesDetail.transport.imposableIr, 400);
  // compat ancien champ unique
  const r3 = computePayslip({ ...emp, indemniteTransport: 650, indemnites: undefined }, "2026-01");
  approx("compat emp.indemniteTransport 650 → exo 500", r3.indemnitesDetail.transport.exoIr, 500);
}

console.log("\n=== T12 : ancienneté légale aux seuils ===");
approx("0 an", seniorityRate("2026-01-01", "2026-06-01"), 0);
approx("2 ans −1 j", seniorityRate("2024-06-02", "2026-06-01"), 0);
approx("2 ans", seniorityRate("2024-06-01", "2026-06-01"), 0.05);
approx("5 ans", seniorityRate("2021-06-01", "2026-06-01"), 0.10);
approx("12 ans", seniorityRate("2014-06-01", "2026-06-01"), 0.15);
approx("20 ans", seniorityRate("2006-06-01", "2026-06-01"), 0.20);
approx("25 ans", seniorityRate("2001-06-01", "2026-06-01"), 0.25);

console.log("\n=== T13 : auto-test embarqué ===");
const st = selfTestPayroll();
console.log(st.ok ? "✓ selfTestPayroll OK" : "✗ selfTestPayroll ÉCHEC " + JSON.stringify(st.checks));
st.ok ? pass++ : (fail++, process.exitCode = 1);

console.log(`\n════ RÉSULTAT : ${pass} réussis, ${fail} échecs ════`);
process.exit(fail ? 1 : 0);
