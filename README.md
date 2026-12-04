# INTELELAB PAIE — Paie & RH pour cabinet multi-clients

**INTELELAB PAIE** est le logiciel de paie et RH du cabinet **INTELELAB CONSEIL** (Casablanca).
Conçu pour un cabinet qui gère la paie de **plusieurs clients**, il offre à chaque client du cabinet
exactement les mêmes fonctionnalités : salariés, absences, prêts, exécution de la paie, bulletins,
déclarations sociales — dans une portée strictement isolée.

![Logo INTELELAB](https://img.shields.io/badge/INTELELAB-PAIE-008080) — application 100 % locale (aucune donnée ne quitte le navigateur).

## Démarrage rapide

| Méthode | Commande / accès |
|---|---|
| **Ouvrir directement** | Double-cliquez sur `index.html` (fonctionne hors ligne) |
| **Docker** | `docker compose up -d --build` puis http://localhost:8080 |
| **Serveur statique** | `python3 -m http.server 8080` dans ce dossier |

**Compte de démonstration :** `admin` / `admin123` (à changer dans *Utilisateurs* dès la mise en production).

## Organisation multi-clients

1. **Clients du cabinet** (menu 🏢) : créez une fiche par client (raison sociale, ICE, RC, IF, n° CNSS, secteur, ville…).
2. **Barre de client** (en haut) : sélectionnez le client sur lequel travailler. « Tous les clients » donne la vue cabinet consolidée.
3. **Portée automatique** : salariés, absences, prêts, exécution de paie, bulletins et déclarations sont filtrés sur le client sélectionné.
4. **États par client** : chaque bulletin et bordereau CNSS est émis avec l'identité **du client** (ICE/CNSS) et le logo INTELELAB.
5. **Suppression sûre** : supprimer un client supprime son dossier complet (salariés, bulletins…) après confirmation.

Les données saisies dans l'ancienne version mono-cabinet (base « humantal-cabinet ») sont **migrées automatiquement**
au premier lancement vers un client « Client historique (import v1) ».

## Fonctionnalités

- **Salariés** : fiche complète (CIN, CNSS, RIB, contrat, enfants à charge…), recherche, fiches détaillées, indemnités exonérées récurrentes + zone transport + statut cadre dirigeant, **import/export Excel** (v3.0.0).
- **Absences & congés** : demandes, validation/rejet, soldes de congés payés (18 j/an, art. 231 code du travail).
- **Prêts & avances** : mensualités retenues automatiquement sur le net, amortissement mensuel.
- **Exécution de la paie** : calcul bulletins par période, un salarié ou tous, réinitialisation de période, indemnités variables du mois avec aperçu de ventilation en direct.
- **Simulateur de salaire (nouveau entrant)** (v3.1.0) : rubrique PAIE → estimation d'embauche en deux modes — **Brut → Net** (salaire de base proposé → net à payer) et **Net → Brut** (calcul à l'envers : le net souhaité → le salaire de base exact à proposer, plafond CNSS, paliers de frais professionnels et tranches IR gérés). Affiche le détail salarial (brut, retenues CNSS/AMO/IR), les **charges patronales** (CNSS 21,09 %, AMO 4,11 %, TFP 1,6 %, AMO solidarité 1,85 %) et le **coût total employeur** mensuel et annuel. Paramètres : ancienneté, personnes à charge, contrat, zone transport, heures supplémentaires et indemnités exonérées (plafonds art. 57 CGI appliqués). Comparateur de 4 scénarios, export Excel (5 feuilles), état imprimable et création directe de la fiche salarié à partir de la simulation.
- **Bulletins imprimables** : logo INTELELAB + identité du client, rubriques détaillées avec ventilation exonéré/imposable et tableau des plafonds appliqués.
- **Déclarations (2 volets)** : onglet **CNSS & organismes sociaux** (bordereau Damancom, AMO/CNOPS, IR mensuel DGI, taxe OFPPT) et onglet **Déclaration des traitements et salaires — état 9421 DGI** (annuel, volet dédié v2.4.0, voir ci-dessous).
- **Licenciement & sorties** : simulateur d'indemnités de fin de contrat (reproduction de la méthode indemnitélicenciement.ma) — barème art. 52 par tranches, préavis art. 43, congés art. 232, dommages-intérêts art. 41 ; préremplissage depuis la fiche salarié, calcul en direct, dossiers de sortie par client, état imprimable INTELELAB (voir ci-dessous).
- **Paramètres** : plafonds d'exonération des indemnités éditables (art. 57 CGI / arrêté CNSS 2025), SMIG horaire.
- **Utilisateurs & rôles** : `admin` (tout), `rhw` (RH), `compta` (paie & déclarations) — et depuis la v3.2, **profils d'habilitations sur mesure** affectables aux utilisateurs (voir ci-dessous).
- **États personnalisés** (v3.3.0) : page dédiée pour construire vos propres états à partir de 7 sources de données (salariés, bulletins, absences, prêts & avances, sorties, clients, utilisateurs) — colonnes réordonnables, filtres typés, tri, groupement avec sous-totaux — les **enregistrer comme modèles réutilisables** et les **exporter en Excel** (voir ci-dessous).
- **Journal d'audit** : traçabilité des actions avec le client concerné, y compris appels MCP, refus d'accès et exécutions d'états.
- **Sauvegarde / restauration** : export/import JSON complet (tous clients).

## Déclaration des traitements et salaires — état 9421 (v2.4.0)

La rubrique **Déclarations** compte désormais deux onglets : *CNSS & organismes sociaux (mensuel)* et
*Traitements & salaires — DGI 9421 (annuel)*. Le second volet produit la déclaration annuelle des
traitements et salaires prévue par l'**art. 79 CGI**, à télédéclarer sur **SIMPL-IR** avant le
**1er mars** de l'année suivante (retard : majoration 5 % ≤ 30 j, 15 %, puis 20 % — art. 200 CGI).

| Élément | Règle appliquée |
|---|---|
| Agrégation annuelle | Un salarié = une ligne : Σ SBI (revenu brut imposable), Σ déductions (CNSS + AMO + frais pro), Σ SNI (revenu net imposable), Σ IR retenu, nombre de mois rémunérés (entrées/sorties gérées) |
| Tableau (colonnes SIMPL) | Matricule, Nom, Prénom, N° CNI, Identifiant fiscal, Revenu brut imposable, Total des déductions, Revenu net imposable, I.R. prélevé, Période (mois) — comme l'écran « Personnel permanent » de SIMPL |
| Contrôles bloquants avant dépôt | IF employeur invalide, nom/prénom/CIN manquants ou mal formés, plus de 6 personnes à charge, revenu net > brut, aucun bulletin sur l'année — la génération du XML est alors refusée |
| Avertissements (non bloquants) | IR annuel éloigné du barème (tolérance 2 % / 100 DH, contrôle DGI), salarié actif sans bulletin (sortie à vérifier) |
| Fichier XML généré | `IR_<IF>_<année>.xml` — structure EDI officielle : racine `<TraitementEtSalaire>`, en-tête employeur (IF, exercice, commune, CNSS, RC, TP, effectifs, 16 totaux), collection `listPersonnelPermanent` (nom, prénom, adresse, numCNI, numCNSS, ifu, numMatricule, montants, nbrReductions, refSituationFamiliale), collections non renseignées émises vides |
| Conventions XML | UTF-8, dates AAAA-MM-JJ, décimales à point (2 chiffres), échappement des entités, balises vides explicites — vérifiées par tests contre le modèle officiel `IR_1600029_2016.xml` |
| Dépôt | Fichier accepté → déclaration chargée en **brouillon** sur SIMPL-IR ; validation finale obligatoire en mode EFI |

Sources : cahier des charges EDI Simpl-IR DTS de la DGI (structure XML, dix collections), portail
SIMPL-IR (parcours de dépôt), art. 79 et 200 CGI (obligation, échéance, sanctions).

## Excel : modèle d'import, exports et outils de recherche (v3.0.0)

### Modèle & import des salariés (page Salariés)

- **📄 Modèle Excel** : télécharge un fichier `.xlsx` à deux feuilles — « Salariés » (34 colonnes
  d'en-tête : identité, CIN/CNSS, contrat, RIB, zone transport, cadre dirigeant, les 8 indemnités
  exonérées…) et « Notice » (obligatoire ?, exemple et description de chaque colonne).
- **⬆ Importer Excel** : relit le fichier complété (Excel, LibreOffice, Google Sheets), **valide chaque
  ligne** (champs obligatoires, montants, dates au calendrier réel JJ/MM/AAAA ou série Excel, listes
  fermées CDI/CDD/…, OUI/NON, doublons dans le fichier et emails) puis affiche un **aperçu de contrôle**
  : nouveaux salariés, fiches mises à jour, lignes en erreur détaillées par ligne et par anomalie.
  Un matricule existant chez le client **met la fiche à jour** (aucun doublon créé ; les indemnités non
  reprises dans le fichier sont conservées). Les lignes en erreur ne sont jamais importées.
  Formats acceptés : `.xlsx` uniquement (les anciens `.xls` doivent être réenregistrés).

### Export Excel de chaque page

Chaque rubrique propose un bouton **« ⬇ Exporter Excel »** qui reprend **exactement les lignes
affichées** (recherche et filtres actifs) : Salariés, Clients (avec stats), Tableau de bord (4 feuilles),
Absences & congés (demandes + soldes), Prêts & avances (prêts + avances + totaux), Licenciement & sorties
(détail des indemnités), Exécution paie (tableau de période + totaux), Bulletin individuel (4 feuilles),
Historique de paie, Bordereau CNSS (détail + synthèse organismes), DTS 9421 (salariés + synthèse +
contrôles), Paramètres (cabinet, référentiel 2026, barème IR, plafonds), Utilisateurs, Journal d'audit.
Fichiers nommés `INTELELAB-<page>-<date>.xlsx`, en-têtes stylés, première ligne figée, montants au
format `#,##0.00`, totaux en gras — relisibles par Excel, LibreOffice et Google Sheets.

### Recherche, tri et filtres

- Barre de recherche instantanée sur toutes les listes (salariés, clients, absences, prêts, dossiers de
  sortie, historique de paie, journal d'audit, tableau de paie).
- **Tri** : matricule (numérique), nom A→Z, salaire ↓, ancienneté ↓ (salariés) ; raison sociale, ville,
  effectif, masse (clients) ; période, net à payer (historique) ; date, salarié, jours (absences).
- **Filtres** : statut actif/inactif, département, type de contrat (salariés) ; secteur (clients) ;
  statut de demande, type, période du→au avec chevauchement (absences) ; période et client
  (historique) ; volume d'entrées (audit). Chaque export reflète ces filtres.

## Simulateur de salaire — embauche & coût employeur (v3.1.0)

La rubrique **PAIE** compte une nouvelle page **« 🧮 Simulateur de salaire »** (rôles admin et compta)
pour préparer une proposition d'embauche :

- **Brut → Net** : saisissez le salaire de base envisagé ; le simulateur produit le bulletin simulé
  complet — brut imposable, indemnités exonérées ventilées, retenues CNSS 4,48 % / AMO 2,26 % / IR
  (barème 2026, charges de famille déduites) — et le **net à payer**.
- **Net → Brut (calcul à l'envers)** : saisissez le **net à garantir** ; le simulateur recherche par
  dichotomie sur le moteur de paie officiel le **salaire de base exact** qui produit ce net
  (précision 0,01 DH, jamais inférieur au cible) — les ruptures de pente (plafond CNSS 6 000 DH,
  frais pro 35 %/25 %, tranches IR) sont gérées automatiquement. **Aucun plafond de saisie** (v3.1.1) :
  l'intervalle de recherche s'élargit dynamiquement, tout salaire jusqu'à plusieurs milliards de DH
  est simulable ; seules les saisies aberrantes (> 9×10¹³ DH, non représentables au centime) sont refusées.
- **Coût complet pour l'employeur** : total des retenues salariales (coût salarial), charges
  patronales détaillées (CNSS 21,09 %, AMO 4,11 %, TFP 1,6 %, AMO solidarité 1,85 %) et
  **coût total employeur** mensuel et annuel, avec taux de charges affichés.
- **Paramètres d'embauche** : ancienneté reportée (prime légale 5/10/15/20/25 %), personnes à charge,
  conjoint, type de contrat, zone transport (plafond 500/750 DH), cadre dirigeant, heures
  supplémentaires 25 %/50 % et les 8 indemnités exonérées avec plafonds automatiques.
- **Comparateur** : mémorisez jusqu'à 4 scénarios côte à côte (base, brut, retenues, net, charges
  patronales, coût employeur) pour arbitrer plusieurs propositions.
- **Export Excel** (Synthèse, Paramètres, Bulletin simulé, Charges patronales, Scénarios) et
  **état imprimable** ; le bouton **« 👤 Créer la fiche salarié »** pré-remplit le formulaire salarié
  du client actif avec tous les paramètres de la simulation.
- La simulation n'écrit **aucune donnée** : la paie réelle n'est impactée qu'après création de la
  fiche salarié et exécution de la paie.

## Habilitations, Profils & Intégrations — MCP et webhooks (v3.2.0)

La rubrique **CABINET** compte une nouvelle page dédiée **« 🛡 Habilitations & Intégrations »**
(3 onglets) qui couvre le contrôle d'accès fin et les connexions vers les applications externes.

### 1. Profils d'habilitations (53 habilitations, 7 modules)

- **Catalogue exhaustif** : chaque fonctionnalité de l'application est couverte par une habilitation
  documentée (libellé + description précise) — Pilotage (4), Clients (3), RH (10), Paie (13),
  Cabinet & administration (12), États personnalisés (4), Intégrations MCP & webhooks (7).
  Rien n'est laissé de côté :
  consultation, création/modification/suppression, imports, exports Excel, XML SIMPL-IR,
  sauvegarde/restauration, réinitialisation, audit…
- **Profils** : ensembles nommés d'habilitations (bascule « tout le module », tout cocher/décocher,
  duplication). Affectables **aux utilisateurs** (en remplacement ou à côté des rôles historiques)
  **et aux connexions MCP**.
- **Profil « Accès total »** : porte les 49 habilitations — son porteur (humain ou agent IA connecté)
  peut réaliser **toutes les fonctionnalités de l'application, exactement comme un utilisateur
  administrateur humain** : même menu, mêmes pages, mêmes actions, même exécution de la paie.
- **Rétrocompatibilité stricte** : les rôles `admin` / `rhw` / `compta` sont mappés sur les
  habilitations et conservent exactement leurs droits v3.1 (vérifié par tests : accès identique aux
  16 pages pour chaque rôle). Les profils démo « Gestionnaire paie » et « Lecture seule paie »
  illustrent les niveaux intermédiaires.
- **Garde-fous partout** : la navigation (`go()`), le menu et **chaque action sensible**
  (formulaires, suppressions, calcul de paie, imports/exports, paramètres, sauvegarde,
  réinitialisation) vérifient l'habilitation ; tout refus est journalisé (`security.denied`).

### 2. Connexions MCP (Model Context Protocol)

- **Une connexion = un nom + un profil + un token secret** (32 octets aléatoires, affiché une seule
  fois, stocké uniquement sous forme d'empreinte). Activation/désactivation instantanée,
  régénération du token (invalide l'ancien), suppression.
- **10 outils JSON-RPC 2.0** (protocole MCP `initialize` / `tools/list` / `tools/call` / `ping`) :
  `rh_lister_salaries`, `rh_detail_salarie`, `rh_enregistrer_salarie`, `paie_lister_bulletins`,
  `paie_calculer_bulletin`, `paie_executer_periode`, `paie_simuler_salaire` (brut→net et net→brut,
  sans plafond), `rh_calculer_licenciement`, `declarations_generer_dts` (XML SIMPL-IR),
  `audit_rechercher`.
- **Le profil fait la loi** : chaque outil exige son habilitation (ex. `mcp.tools.payslip` pour
  calculer un bulletin) ; sans l'habilitation `mcp.use`, la connexion n'a accès à rien. Un profil
  complet ouvre les 10 outils — l'agent externe travaille alors **comme un utilisateur humain**.
- **Traçabilité** : chaque appel réussi (`mcp.call`), refus (`mcp.denied`) et cycle de vie des
  connexions sont journalisés dans l'audit avec l'origine `mcp:<connexion>`.

### 3. Webhooks sortants (workflows externes)

- **Paramétrage complet** : nom, URL de réception (POST), **secret partagé** (signature
  HMAC-SHA256), sélection des **10 événements déclencheurs** (salarié créé/modifié/supprimé,
  bulletin calculé, paie de période exécutée, absence validée/rejetée, prêt, avance, dossier de
  sortie, client créé, paramètres modifiés), **en-têtes HTTP personnalisés** (ex.
  `Authorization: Bearer …` pour vos API), activation/désactivation.
- **Livraison** : payload JSON horodaté (`event`, `emittedAt`, `app`, `data`) signé — en-tête
  `X-ILP-Signature` = HMAC-SHA256(secret, corps) à vérifier côté récepteur (n8n, Make, Zapier,
  SI RH, ERP), en-tête `X-ILP-Event` pour le routage. Un événement de test est envoyable depuis
  la page.
- **Robustesse** : l'émission n'échoue jamais silencieusement — chaque livraison (succès HTTP 2xx
  ou erreur réseau) est consignée dans le **journal des livraisons** (25 dernières affichées,
  purgables), sans jamais bloquer l'action métier d'origine.

### Exports Excel du volet

6 feuilles : catalogue des habilitations, profils (avec affectations), utilisateurs (avec
habilitations), connexions MCP (outils ouverts), webhooks (événements, signature), événements
disponibles.

## États personnalisés (v3.3.0)

La rubrique **PILOTAGE** compte une page dédiée **« 📊 États personnalisés »** : construisez vos
propres états à partir des données de l'application, enregistrez-les comme **modèles réutilisables**
et exportez-les en **Excel (.xlsx)**.

### Constructeur (7 étapes)

1. **Source de données** (7 sources) : salariés, bulletins de paie, absences & congés, prêts &
   avances, dossiers de sortie, clients du cabinet, utilisateurs. Les sources métier suivent le
   **client sélectionné** dans la barre du haut (ou tous les clients) ; les sources cabinet
   couvrent toujours tout le cabinet.
2. **Colonnes** : chaque source expose ses champs (24 pour les salariés, 25 pour les bulletins…)
   avec types (texte, nombre, date, oui/non) — sélection, réordonnancement ↑↓, retrait, jusqu'à
   30 colonnes par état.
3. **Filtres** (jusqu'à 10) : opérateurs selon le type — égal, différent, contient, commence par,
   supérieur/inférieur, **compris entre** (bornes) ; comparaisons insensibles à la casse.
4. **Tri** : jusqu'à 3 critères combinés, croissant/décroissant.
5. **Groupement** : une colonne au choix (département, type de contrat, période, statut…) avec
   **sous-totaux par groupe** et **ligne de totaux** (somme, moyenne, min, max, nombre) sur
   toutes les colonnes numériques.
6. **Aperçu** : exécution immédiate (bouton ▶), groupement et totaux affichés, aperçu borné à
   100 lignes (50 par groupe) — l'export contient tout.
7. **Export Excel** : feuille **Résultat** (groupes, sous-totaux, totaux, montants formatés DH)
   + feuille **Définition** (état, source, portée, filtres, tri, groupement — documentée pour
   re-création manuelle).

### Modèles réutilisables

Un état peut être **enregistré comme modèle** (nom + note) dans le navigateur (IndexedDB, base
v5 — migration automatique et sans perte). Depuis la liste des modèles : **▶ exécuter** (charge
la définition et lance l'état), **⬇ export Excel direct**, **✎ modifier**, **⧉ dupliquer**,
**🗑 supprimer**. Les modèles suivent la portée de leur source (client / cabinet), sont tracés
dans le journal d'audit (`report.execute`, `report.template.save`…) et inclus dans la
sauvegarde JSON complète.

### Habilitations (4)

Module « États personnalisés » du catalogue : `reports.view` (consulter/exécuter les modèles),
`reports.build` (construire un état), `reports.templates` (gérer les modèles),
`reports.export` (export Excel). Le catalogue passe à **53 habilitations sur 7 modules**.
Les rôles historiques (`rhw`, `compta`) n'y ont pas accès — la page n'apparaît pas dans leur
menu (stricte rétrocompatibilité v3.1/v3.2) ; créez un profil dédié (ex. « Analyste états »)
pour l'attribuer au cas par cas.

## Barème IR annuel paramétrable (v2.3.0)

La page **Paramètres** comporte un bloc « Barème IR annuel » : le barème légal en vigueur y est pré-saisi
et reste **modifiable tranche par tranche** (borne annuelle, taux, somme à déduire), avec ajout de tranches,
restauration du barème légal et aperçu en direct du **barème mensuel dérivé**. Toute modification
enregistrée est **immédiatement synchronisée** avec l'exécution de la paie, les bulletins et la déclaration
IR (DGI 9421), et persiste entre les sessions (sauvegarde JSON incluse).

| Élément | Règle appliquée |
|---|---|
| Barème légal en vigueur | LF 2025 (loi n° 60-24), tranches et taux **maintenus par la LF 2026** (loi n° 50-25) : 0–40 000 DH (0 %) · 40 001–60 000 (10 %, − 4 000) · 60 001–80 000 (20 %, − 10 000) · 80 001–100 000 (30 %, − 18 000) · 100 001–180 000 (34 %, − 22 000) · > 180 000 (37 %, − 27 400) |
| Méthode de calcul (CGI art. 73) | Retenue à la source mensuelle : chaque borne et chaque somme à déduire sont divisées par 12, puis appliquées au salaire net imposable mensuel (SNI = SBI − CNSS − AMO − frais professionnels 35 %/25 %) |
| Charges de famille (LF 2026, art. 74-I CGI) | 600 DH/an par personne à charge, soit **50 DH/mois** (plafond 3 600 DH/an = 6 personnes) — anciennement 30 DH/mois |
| Cohérence annuel/mensuel | Garantie par conception (÷ 12 exacte) et vérifiée par tests : 12 × IR mensuel = IR annuel à l'arrondi près |

## Licenciement & sorties — indemnités de fin de contrat (v2.2.0)

Module dédié à la rupture du contrat de travail, **par client et par salarié** comme les autres modules.
Le simulateur reproduit la méthode du calculateur public [indemnitelicenciement.ma](https://indemnitelicenciement.ma/fr/)
et l'intègre au dossier du client : sélection d'un salarié (préremplissage du salaire, des dates, du contrat,
de la catégorie et du solde de congés) ou **saisie libre** hors effectif, calcul en direct, enregistrement
du dossier, état imprimable avec logo INTELELAB et identité du client, sortie effective optionnelle
(salarié marqué inactif).

| Élément | Règle appliquée |
|---|---|
| Indemnité de licenciement (art. 52) | Barème progressif cumulatif : 96 h/an (années 1-5), 144 h/an (6-10), 192 h/an (11-15), 240 h/an (au-delà) × taux horaire (brut ÷ 191 h). Fractions d'année proratisées, jours non payés déduits |
| Condition d'ouverture | 6 mois d'ancienneté continue en CDI (art. 52) ; ni CDD ni faute grave |
| Préavis (art. 43, décret 2-04-469) | Employé : 8 j (< 1 an), 1 mois (1-5 ans), 2 mois (> 5 ans) · Cadre : 1, 2 puis 3 mois. Indemnité compensatrice = salaire de la période (8 j = salaire × 8/30) si non effectué |
| Congés non pris (art. 232) | Salaire mensuel × jours non pris ÷ 26 jours ouvrables |
| Licenciement abusif (art. 41) | Dommages-intérêts = 1,5 mois de salaire par année d'ancienneté, plafonnés à 36 mois |
| Faute grave (art. 39) | Perte de l'indemnité et du préavis ; restent dus le salaire du mois et les congés |
| Fiscalité | Indemnités légales de rupture exonérées d'IR, hors champ CNSS |

Exemples vérifiés (identiques au site de référence) : 3 ans × 5 000 DH → **7 539,84 DH** ;
8 ans cadre × 12 000 DH → **57 300,96 DH** + préavis 36 000 DH ; abusif 30 ans × 10 000 DH →
D&I plafonnés à **360 000 DH**.

## Moteur de paie — référentiel Maroc 2026

| Élément | Valeur |
|---|---|
| CNSS salariale | 4,48 % (plafond 6 000 DH/mois) |
| AMO salariale | 2,26 % (sans plafond) |
| CNSS patronale | 21,09 % (plafonnée) |
| AMO patronale | 4,11 % · Solidarité AMO 1,85 % (base 10 000 DH) |
| Taxe formation prof. | 1,6 % du brut |
| Frais professionnels | 35 % si SBI < 6 500 DH, sinon 25 % (plafond 2 916,67 DH/mois) |
| IR (art. 73 CGI) | Barème annuel LF 2025 ÷ 12 : 0 / 10 / 20 / 30 / 34 / 37 % avec sommes à déduire (paramétrable en Paramètres) |
| Charges de famille (LF 2026) | 50 DH/mois/personne (600 DH/an, max 6) |
| Prime d'ancienneté (art. 268) | 5 % (2 ans), 10 % (5 ans), 15 % (12 ans), 20 % (20 ans), 25 % (25 ans) |
| Heures supplémentaires | +25 % (8 premières), +50 % au-delà (base 191 h/mois) |

## Indemnités exonérées & plafonds de déductibilité

Saisissez les indemnités **récurrentes** dans la fiche salarié et les montants **variables du mois**
dans *Exécution de la paie* (ils remplacent alors les récurrentes). La ventilation exonéré/imposable
est automatique et affichée en direct, conformément à l'art. 57-1° du CGI (note DGI mars 2017) et à
l'arrêté CNSS du 29/09/2025 (BO n°7443) : l'excédent au-delà du plafond IR est **réintégré au brut
imposable**, celui au-delà du plafond CNSS reste **soumis aux cotisations**.

| Rubrique | Plafond d'exonération IR | Plafond exonération CNSS | Condition |
|---|---|---|---|
| Transport domicile-travail | 500 DH/mois (urbain) · 750 DH hors périmètre | identique | Exclue si l'employeur fournit transport/véhicule |
| Représentation | 10 % du salaire de base | identique | Cadres dirigeants uniquement (PDG, DG, directeurs, gérant salarié) |
| Prime de panier | 2 × SMIG horaire/jour travaillé (≈ 788 DH/mois en 2026) | identique | Pas de cumul avec bons de nourriture |
| Caisse | 190 DH/mois | identique | Manipulation de fonds (responsabilité pécuniaire) |
| Salissure | 210 DH/mois | identique | Travaux particulièrement salissants |
| Outillage | 100 DH/mois | identique | Ouvriers propriétaires de leurs outils |
| Lait | 150 DH/mois | identique | Manipulation de produits toxiques |
| Déplacement forfaitaire | 100 % du salaire de base, max 5 000 DH/mois | identique | Déplacements professionnels réguliers |

Les plafonds en montants fixes (transport, caisse, salissure, outillage, lait, déplacement) sont
**ajustables** dans *Paramètres → Plafonds d'exonération* ; le SMIG horaire (panier) y est aussi
paramétrable (17,92 DH — décret n° 2.25.983 du 01/01/2026).

## Sécurité des données

Toutes les données résident dans **IndexedDB du navigateur** (base `intelelab-paie`) : aucun serveur,
aucun cloud, aucun envoi réseau. Le navigateur utilisé sur le poste du cabinet est donc le coffre :
exportez régulièrement une sauvegarde JSON depuis *Données & sauvegarde*.

## Tests

```
tests/
├── test-payroll.cjs        # moteur de paie (Node, cas de référence calculés à la main)
├── test-termination.cjs    # indemnités de licenciement (Node)
├── test-e2e.mjs            # parcours complet navigateur (CDP) : multi-clients, paie, rôles, responsive
├── test-bareme-ir-e2e.mjs  # barème IR annuel paramétrable (CDP)
├── test-termination-e2e.mjs# licenciement navigateur (CDP)
├── test-dts-e2e.mjs        # volet DTS : onglets, tableau 9421, contrôles, téléchargement XML (CDP)
├── ../../scripts/test-excel.cjs         # moteur Excel : écriture validée par openpyxl (Node)
├── ../../scripts/test-excel-e2e.mjs     # Excel navigateur : modèle, import réel, exports de 14 pages, filtres
├── ../../scripts/test-sim.cjs           # simulateur : solveur Net→Brut, coûts employeur (Node)
├── ../../scripts/test-sim-e2e.mjs       # simulateur navigateur : modes, scénarios, export, rôles, mobile
├── ../../scripts/test-security.cjs      # habilitations/profils/MCP/webhooks : catalogue, zéro régression rôles, HMAC (Node)
├── ../../scripts/test-security-e2e.mjs  # sécurité navigateur : page, profils, token MCP, webhook signé, refus, mobile
├── ../../scripts/test-customreports.cjs # états personnalisés : sources, moteur (filtres/tri/groupes), modèles, export (Node)
└── ../../scripts/test-customreports-e2e.mjs # états personnalisés navigateur : constructeur, modèles, export xlsx relu, habilitations
```

## Structure technique

Application **mono-fichier** (`index.html`, HTML + CSS + JS inline, zéro dépendance, zéro build).
Sources modulaires et scripts de génération conservés côté atelier.
