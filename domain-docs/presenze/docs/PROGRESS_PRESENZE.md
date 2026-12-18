## Menu Presenze a sette voci · 2026-12-17

Da 16 voci a sette: Dashboard, Giornaliera individuale, Giornaliere, Anomalie, Collaboratori e squadre, Recuperi e banca ore, Export. Regole, Festività, Configurazione, Promemoria WhatsApp e Credenziali INAZ stanno in Amministrazione, chiusa all'apertura. Recuperi e banca ore compare solo a HR e amministratori; Festività, Configurazione e Promemoria WhatsApp solo agli amministratori, come già richiesto da pagine e API. Un capo settore vede sei voci. URL, permessi e API invariati.

## Stato corrente dopo le slice turnisti — 2026-10-05

## Buono impiegati allineato a GATE · 2026-12-14

Il buono automatico degli impiegati usa lo straordinario del cartellino INAZ e il rientro del lunedì (2:00 dopo la pausa pranzo, oppure 8:25 di ordinarie senza pausa timbrata), come GATE. Operai e turnisti invariati. [Contratto](GATE_MOBILE_INAZ_SYNC_CONTRACT.md).

## Pilota query HR · dicembre 2026

Il worker Presenze può acquisire i rapporti in forza e un campione di cartellini con le SELECT ComSql del progetto INAZ. Il vault GAIA gestisce una credenziale HR dedicata accessibile al super amministratore. Il pilota si avvia manualmente, salva ottobre e novembre separatamente e non pubblica dati su GATE. [Runbook](INAZ_HR_QUERY_WORKER.md).


Ciclo turnisti: ratchet0finding;1097backend,3829frontend e3Chromium PASS;
coverage100% sui runtime modificati. Gate globale ancoraFAIL per8finding Wiki
unrelated; nessun commit/deploy. [Report slice](TURNISTI_COMPLEXITY_SLICES_2026-10-05.md).

## Verifica coordinata turnisti — 2026-10-05

- DONE: fix scope globale GAIA, test API/UI/browser, parità builder→GATE,
  migration/retry PostgreSQL e build locale.
- PARTIAL: ciclo locale non consolidato; quality gate FAIL.
- RESIDUAL BLOCKING:19regressioni del ratchet nel ciclo;4finding Wiki unrelated
  preservati. Rerun:1083backend,3829frontend,coverage100% sui runtime modificati.
- OUT OF SCOPE nel gate locale: rilascio produttivo; sonde precedenti non
  certificano nuove route/campi live o ultimo run. Nessun deploy eseguito.
- Evidenze e comandi: [report corrente](TURNISTI_COORDINATED_VERIFICATION_2026-10-05.md).

# Progress Presenze

## Turnisti GAIA/GATE — verifica finale 2026-10-03

Implementazione locale completata: due tipologie, intervalli persistenti, 7 ore, buono per turno e precedenza GATE. Test/API e UI consolidati; rilascio non autorizzato. Stato dei gate e attività residue nel [report finale](TURNISTI_FINAL_REPORT.md).


## Riesame finale giornaliere - 2026-10-01

- [x] Su `65f69cd5`: ratchet pagina/editor contro `origin/main` passato,
  `findings: []`, senza modificare baseline o scanner nel riesame.
- [x] Coverage diretta 100%: 1187 statement, 1353 branch, 309 funzioni,
  978 righe; 191 test mirati. Nessuna esclusione file-wide.
- [x] 248 file / 3058 unit, 18 smoke, type-check, lint, build clean isolato,
  3 E2E Chromium e 83 test tooling passati.
- [x] Report e piani riallineati; Graphify frontend verificato e docs aggiornati.
- Residui separati: complessita/warning legacy e verifiche live INAZ/GATE/DB,
  non gate della tranche frontend. Modifiche concorrenti preservate.
  Esito della tranche: PASS; dettagli e matrice nella
  [sezione 11 del report](PRESENZE_GIORNALIERE_FINAL_VALIDATION_2026-10-01.md#11-riesame-sul-checkout-corrente--2026-10-01).

## Chiusura coverage e mese vuoto autorizzata - 2026-10-01

- La richiesta successiva autorizza la risoluzione runtime dei due impedimenti.
  Consolidati i cambi gia presenti nel working tree, senza rimuovere controlli
  INAZ/buoni pasto o altri sviluppi concorrenti.
- Coverage full-file diretta della pagina e di `presenze-editor-state.ts`:
  100% su tutte le metriche, 1189 statement, 1353 branch, 310 funzioni,
  979 righe; 191 test mirati passati. Nessun ignore V8 o soglia ridotta.
- Mese vuoto ignorato conservando mese valido e dettaglio: regressione unitaria
  dedicata e due E2E Chromium passati. Smoke, lint, type-check e build clean
  isolato passati. Rimosso solo un describe vuoto in una suite concorrente,
  senza eliminare test o assertion; regressione globale ripetuta.
- Repeat globale: 248/248 file e 3058/3058 test passati. Graphify frontend e
  corpus docs completati; chunk semantici verificati, nessuna failure.
- I problemi 1 e 2 sono risolti, ma non viene dichiarato PASS del working tree:
  ratchet origin/main rosso sui callback del diff misto; confronto HEAD segnala
  anche il nuovo stato del refresh INAZ concorrente. Nessuna baseline modificata.
  Evidenze nel [report finale](PRESENZE_GIORNALIERE_FINAL_VALIDATION_2026-10-01.md#10-risoluzione-runtime-autorizzata).

## Riesame residui giornaliere test-only - 2026-10-01

- Aggiunti quattro casi: ricalcolo matrice dopo espansione completa e salvataggio
  KM, autorizzazione senza righe INAZ (entrata/uscita), risposta mensile
  concorrente con editor KM. 186/186 test pagina passati.
- Coverage reale: statement 1181/1185 (99,66%), branch 1379/1417 (97,31%),
  funzioni/linee 100%, denominatori invariati. Coperti la guardia a 1210 e i
  branch a 2797/2820. Restano 4 statement e 38 esiti branch scoperti.
- Regression: 2866/2866 unit su 244 file, 18/18 smoke; lint mirato e type-check
  passati. Runtime, complessita, configurazioni e soglie invariate.
- Rilevato `RangeError` in `formatMonthLabel` cancellando il mese: evidenza
  negativa e riproduttore conservati, nessuna correzione runtime autorizzata.
  Gate integrale ancora FAIL; dettagli nel
  [report](PRESENZE_GIORNALIERE_FINAL_VALIDATION_2026-10-01.md#8-riesame-residui-test-only).

## Follow-up gate frontend test-only - 2026-10-01

- Primo passo autorizzato completato: smoke riallineati ai moduli API,
  registro servizi/dashboard e pannelli GIS; test Ruolo aggiornato al registro
  solleciti read-only, senza runtime o configurazioni modificati.
- Regression frontend: 18/18 smoke e 2862/2862 unit su 244 file; 27/27 prove
  mirate import/solleciti. Lint mirato/globale, type-check e build clean isolato
  passati. Warning legacy preservati, nessuna failure soppressa.
- Le sei failure smoke iniziali erano quattro percorsi API obsoleti e due
  assertion obsolete, non sei ENOENT. Diagnosi dettagliata e risultati nel
  [report aggiornato](PRESENZE_GIORNALIERE_FINAL_VALIDATION_2026-10-01.md#7-follow-up-autorizzato--ripristino-gate-frontend).
- Il gate integrale resta FAIL per coverage Presenze full-file sotto il 100%;
  riesame residui e pulizia runtime non inclusi nel ripristino dei test globali.

## Verifica finale giornaliere test-only - 2026-10-01

- Caratterizzazione completata: 182 test pagina e 2 E2E gerarchici passati.
  E2E resi deterministici selezionando il mese della fixture. Nessun runtime,
  dipendenza, API o schema modificato; working tree concorrente preservato.
- Coverage reale senza ignore V8 dell'intera pagina: statement 1180/1185
  (99,57%), branch 1376/1417 (97,10%), funzioni 306/306 e linee 979/979.
  Obiettivo full-file 100% residuo: vincolo esplicito solo test mantenuto.
- Build pulito isolato, type-check, lint e ratchet mirato passati. Gate globale
  rosso: 1 unit Ruolo e 6 smoke su percorso API obsoleto, fuori scope.
- Matrice, linee scoperte, limiti e debito in
  [report finale](PRESENZE_GIORNALIERE_FINAL_VALIDATION_2026-10-01.md).
  Esito finale FAIL, nessun commit o rilascio.
- Graphify frontend senza cambi di topologia; corpus docs Presenze/piattaforma
  aggiornati con `gpt-reserve`, chunk 1/1 completato e nessuna failure semantica.

## Risposta WAHA NOWEB e riconciliazione identita - 2026-09-16

- Il sender gestisce anche la risposta Baileys `key` di WAHA NOWEB,
  normalizzando l'ID come i webhook. Il formato `id` esistente ha precedenza;
  risposte incomplete restano incerte senza retry. Gli UNKNOWN storici
  richiedono riconciliazione esplicita con evidenza provider, non reinvio.
- Suite WAHA/reliability/manual: 70 test; runtime sender full-file 100%
  (148 statement, 36 branch). Ruff e ratchet contro `13a24a8d` senza finding.
  Baseline globale invariata per debito preesistente fuori perimetro.
- Audit produzione: 12 collaboratori senza mapping, nessun duplicato o
  riferimento orfano. Approvate esplicitamente nove coppie canoniche;
  manifest nel registro privato, mai derivato automaticamente dai nomi.
  Tre casi restano REVIEW_REQUIRED, inclusa una omonimia e un candidato
  gia collegato. L'intervento parziale non risolve l'audit globale.
- Applicazione subordinata a backup NAS verificato, dry-run e audit
  post-intervento con idempotenza. Account, profili, telefoni, STOP e
  configurazione invii non vengono modificati. WAHA e gia operativo:
  nessuna attivazione massiva e nessun messaggio reale come test.
- Rilascio del solo backend con sorgenti e immagine precedenti conservati;
  evidenze operative in `/opt/gaia/releases/noweb-20260916/`.

## Numero WhatsApp inseribile dal dettaglio giornata - 2026-09-16

- Gli errori profilo assente, telefono mancante o invalido restituiscono
  metadata strutturati con ID GAIA canonico e nome del collaboratore.
- Il dettaglio offre **Aggiungi numero WhatsApp** e **Salva numero e prepara
  messaggio**; riusa l'API amministrativa di aggiornamento telefono, inclusa
  creazione del profilo mancante. Nessun fallback di identita, invio implicito
  o aggiramento STOP; il messaggio richiede una conferma separata.
- 37 test backend passati; runtime preview full-file 100%, statement `65/65`,
  branch `26/26`. 28 test frontend passati; due runtime full-file 100%,
  statement `81/81`, branch `56/56`, funzioni `16/16`, righe `71/71`.
- TypeScript, ESLint mirato, Ruff e whitespace verificati. Test per profilo
  assente, numeri mancanti/invalidi, salvataggio e riapertura anteprima,
  annullamento, errori e doppio clic. Nessun messaggio reale inviato.
- Modifica locale successiva al rilascio `ee4c60a8`; nessun nuovo commit o
  deploy eseguito nella prima implementazione di questa estensione.
- Rilascio successivamente autorizzato: ripetere la suite WhatsApp completa,
  coverage full-file, lint/TypeScript e ratchet contro `ee4c60a8`; distribuire
  backend e frontend insieme, con immagini precedenti conservate per rollback.
  Test nell'immagine Python 3.11 prima del riavvio e smoke HTTP/bundle dopo.
  Provider e numeri reali invariati; nessun invio reale come prova di rilascio.
  Manifest e log di rilascio in `/opt/gaia/releases/phone-recovery-*` sul CED.

## Promemoria manuale anomalie da Giornaliere - 2026-09-16

- Aggiunti anteprima e invio confermato per una sola giornata, anche fuori
  lookback; UI condivisa con Anomalie. Motivo modificabile e istruzioni per
  verificare/correggere la giornata su INAZ, senza modificare il job automatico.
- API protette admin/super_admin + modulo Presenze; destinatario risolto solo
  dal mapping canonico. STOP, inattivi, numero invalido, giornate non chiuse,
  validate/giustificate e tentativi gia notificati/incerti restano fail-closed.
- Lock comune con scheduler, pausa minima e fascia oraria; snapshot anteprima
  ricontrollato dopo preflight. Nessun retry automatico; `SENDING` persistito
  prima del canale, esiti e autore registrati nello storico esistente.
- Base: `b545845e`; working tree iniziale pulito. Nessun deploy, commit,
  cambio provider o invio reale eseguito nella prima implementazione locale.
- Backend: `coverage run --branch --source=app -m pytest` sui test manual,
  admin, session, waha e reliability: **71 passed**. Tre runtime full-file
  **100%**, statement `203/203`, branch `44/44`.
- Frontend: Vitest sui test manual e reminder-alert: **20 passed**; tre
  runtime full-file **100%**, statement `61/61`, branch `51/51`, funzioni
  `17/17`, righe `52/52`. TypeScript, ESLint mirato e Ruff passano.
- Ratchet autorevole contro `origin/main` (merge-base `b545845e`): nessun
  finding prima/dopo. Sei file runtime, 40 callable, zero violation error;
  warning visibili, nessuna esclusione nuova. Nuovi callable principali:
  `manual_candidate` cyc/cog `13/14`, `send_manual` `9/9`, `_deliver` `9/13`,
  `ManualMessageForm` `14/16`. Non e un refactoring hotspot.
- La raccolta pytest-cov con source dotted importava prematuramente il router
  durante discovery (errori SQLAlchemy/NumPy); la suite esistente senza quel
  comando passa. Usato coverage standard su `app`, con report full-file dei
  tre runtime: nessuna modifica alle dipendenze o alle esclusioni.
- Runbook aggiornato in `PRESENZE_PROMEMORIA_WHATSAPP_TIMBRATURE.md`; Graphify
  codice aggiornato nei corpus Presenze e frontend. Artefatti non versionati.
- Graphify docs completato con `chunk 1/1 done`, senza failure semantiche.
- Sincronizzazione globale `complexity-baseline` rifiutata per debito legacy
  fuori scope (fra gli altri `presenze/collaboratori/page.tsx`); baseline
  invariata. Il ratchet autorevole della change rimane verde.

### Verifica di rilascio autorizzata - 2026-09-16

- Ripetuti prima del commit: 71 test backend, 20 frontend; confermati i
  conteggi full-file 100% sopra riportati. Ruff, TypeScript ed ESLint verdi.
- Target: `serverCed`, `/opt/gaia`, dominio `gaia.lan`. Rilascio mirato ai
  servizi backend e frontend; nessuna migration introdotta, nessun riavvio
  WAHA/scheduler richiesto e nessuna modifica ai segreti.
- Provider verificato prima del rilascio: `dry_run`, sessione `default`.
  Il collegamento del telefono non attiva da solo gli invii reali.
- Preservare i file dei rilasci precedenti gia modificati sul server. Salvare
  sorgenti precedenti e tag delle immagini sotto la release prima della copia;
  eseguire i test nell'immagine backend costruita prima di avviare i servizi.
- Smoke post-deploy: health backend, pagina Giornaliere, protezione delle API
  manuali e presenza del controllo nei bundle frontend. Non usare l'endpoint
  di invio con dati reali come smoke test. Manifest operativo sotto
  `/opt/gaia/releases/`, escluso dal repository.

## Profilo contrattuale dedotto dai codici orario INAZ - 2026-09-04

- `resolve_contract_profile` deduce ora il profilo anche dai codici orario
  giornalieri, non piu solo dal codice template: `infer_contract_profile_from_schedule_codes`
  scorre i codici del collaboratore in ordine di frequenza e ne ricava il tipo;
- prefissi riconosciuti: `OPE`/`OP`/`OSAB`/`ADD`/`IRR` operai (`420` minuti,
  `456` per `OPE0736`), `IMP` e `RIENTRO IMP` impiegati (`385`), `TELEC`
  impiegati telecontrollo (`480`); un codice operaio prevale su uno impiegato
  perche i turnisti del telecontrollo portano `TELEC` solo sui giorni di turno;
- il profilo dichiarato in GAIA continua a vincere: la deduzione interviene solo
  quando `contract_kind` e vuoto, e i minuti standard gia valorizzati non vengono
  sovrascritti (prima il guard su `standard_daily_minutes` non nullo bloccava del
  tutto la deduzione, lasciando senza tipo `9` collaboratori);
- l'import giornaliere (`import_jobs`) raccoglie i codici orario del run e
  aggiorna il collaboratore; l'export XLSM (`xlsm_export_job`) passa i codici
  delle righe gia caricate, cosi il file mensile non dipende piu dall'ordine
  degli import;
- effetto misurato sui `197` collaboratori reali: `119` da vuoto a `operaio`,
  `9` da vuoto a `impiegato`, nessun profilo gia presente sovrascritto;
- `LEGACY_ABSENCE_CODE_BY_REQUEST_PREFIX` allineata alla legenda completa del
  file HR, cosi il codice assenza pubblicato coincide con quello che GATE mostra
  nelle giornaliere della console;
- attenzione operativa: alla prossima rigenerazione del file mensile le ore
  calcolate cambiano per i `119` collaboratori che prima erano senza profilo;
  va fatto un confronto prima/dopo su qualche nominativo reale.

## Runbook mapping canonico INAZ-GAIA - 2026-09-02

- aggiunta la skill di progetto `gaia-presenze-identity-mapping`, obbligatoria
  per audit, backfill e incidenti relativi all'identita Presenze;
- aggiunto `INAZ_GAIA_IDENTITY_MAPPING_RUNBOOK.md` con audit read-only,
  attestazione esplicita della coppia di ID, manifest minimale, dry-run,
  backup, applicazione auditata, verifica idempotenza e sync GATE;
- formalizzato il gate operativo: ogni collaboratore INAZ, attivo o storico,
  deve avere `application_user_id`; `unmapped_total` e `active_unmapped` devono
  essere zero dopo le nuove acquisizioni e nel controllo giornaliero;
- vietata ogni applicazione automatica o fallback runtime da nome, username,
  email, matricola, codice fiscale o uguaglianze numeriche fra namespace; tali
  dati possono solo alimentare una lista di revisione e le identita non
  approvate restano fail-closed.
- analisi read-only sul CED: su `102` collaboratori non mappati sono emersi
  `86` match nominali esatti univoci, `1` riordino di token e `3` corrispondenze
  con secondi nomi aggiuntivi; `3` omonimie, `1` candidato non idoneo e `8`
  righe senza candidato restano da gestire singolarmente in GAIA;
- creati fuori repository un CSV completo e un JSON con `90` righe
  `REVIEW_REQUIRED`, `auto_apply=false`; il dry-run canonico sul CED ha
  validato tutte le coppie (`entries=90`, `collaborator_mapping_changes=90`)
  senza conflitti o cambi di area;
- dopo approvazione esplicita, applicate sul CED tutte le `90` coppie in una
  sola transazione auditata; il secondo dry-run restituisce `unchanged=90`, i
  collaboratori mappati passano da `94` a `184` e i residui da `102` a `12`;
- sulle persone del batch risultano `7949` Giornaliere e `2294` riepiloghi con
  `0` mismatch; il primo ciclo GATE successivo e terminato `succeeded` con `7`
  task e `274` operatori pubblicati;
- report nominativo, manifest, casi residui e checksum sono salvati fuori dal
  repository in `~/Desktop/GAIA_INAZ_mapping_report_2026-09-03/`.

## Integrita mapping identita e audit trail - 2026-08-26

- Il mapping collaboratore -> `application_users` e unico: indice parziale
  `uq_presenze_collaborators_application_user_id` su PostgreSQL e SQLite.
- Ogni map/remap/unmap scrive su `presenze_collaborator_mapping_audit` con
  utente, motivo, azione e timestamp; i noop non generano audit.
- Endpoint dedicato
  `GET /presenze/collaborators/{id}/application-user-audit` per la storia
  operativa del mapping.
- Collisioni sul vincolo unique restano `409` e non lasciano stato parziale.
- Verifiche: suite Presenze completa con coverage `100%` sui runtime
  modificati (`models`, `router`, `schemas`, `collaborator_mapping`,
  `mapping_audit`); test PostgreSQL `make test-presenze-postgres`; browser e2e
  gerarchia read-only/approve verdi.
- Contratti e modello audit vivono in `mapping_audit.py` per non peggiorare il
  debito LOC legacy di `models.py`/`schemas.py`; l'indice unique e registrato
  li e applicato da Alembic `20260826_1100`.
- Migration `20260826_1100` + merge `20260826_1200` con i lease SISTER;
  Alembic head unica `20260826_1200` applicata sul database locale.
- Quality ratchet isolato sul perimetro Presenze vs `origin/main`: `PASS`,
  `findings: []` (models LOC invariata `525`, schemas `1126 -> 1124`, router
  LOC in calo). Il ratchet globale del branch include regressioni GIS
  preesistenti fuori da questa slice.

## Workflow mapping assistito e audit reparti - 2026-08-26

- Il batch di mapping applica esclusivamente suggerimenti ad alta confidenza,
  definiti da almeno due segnali identitari indipendenti;
  match medi o bassi richiedono il salvataggio manuale della singola riga.
- Parita tra candidati e collisioni in cui piu collaboratori convergono sulla
  stessa identita GAIA sono classificate come conflitti e bloccate.
- La UI espone una preview quantitativa `alta/revisione/conflitto/nessun match`
  prima di ogni applicazione; nessun mapping reale e stato applicato durante
  questa change.
- Preview read-only sui `116` collaboratori non mappati: `7` match ad alta
  confidenza, `96` da revisionare, `12` conflitti bloccati e `1` senza match.
- Audit read-only iniziale: `17` assegnazioni `capo_reparto`, `0` unita
  tipizzate `reparto` e `10` unita con nome `Reparto ...` ancora tipizzate
  `settore`.
- La migration `20260826_1000` riclassifica esclusivamente queste unita
  canoniche. Upgrade e downgrade sono stati verificati su una copia mirata del
  database locale; dopo l'upgrade risultano `10` reparti e `15` settori.
  Tredici capi reparto ricadono ora sui reparti; i restanti `4` sono assegnati
  a `Sezione impianti nord`, che resta `settore` perche semanticamente distinta.

## Identita anagrafiche GAIA inattive - 2026-08-26

- Lo stato attivo dell'account e separato dall'identita anagrafica: un utente
  GAIA inattivo o senza modulo Presenze puo essere associato a un collaboratore
  e usato dall'organigramma senza poter effettuare login o accedere al modulo.
- La UI di mapping mantiene queste identita selezionabili e le marca come
  `Inattivo (solo identita)`; il test API verifica mapping riuscito e login
  negato sulla stessa utenza.

## Verifica export straordinari self-service - 2026-08-25

- Il download Excel da `/me/straordinari` usa il percorso sincrono
  `POST /me/presenze/straordinari/export/xlsx/{mese}`, non il job asincrono
  amministrativo.
- La riproduzione locale con i dati di agosto dell'operatore e il template
  `Straordinari.xlsx` montato nel backend completa correttamente la generazione.
- Il test API copre ora il workbook reale, incluse le celle intestazione, la
  riga richiesta, la durata Excel e la pulizia dei valori preesistenti del
  template.

Data aggiornamento: 2026-08-21 (navigazione mensile self-service straordinari)

## Stato attuale

Implementato un MVP collaboratori/giornaliere coerente con il documento
`IMPLEMENTATION_PRESENZE_COLLABORATORI_GIORNALIERE.md`.

Formalizzato anche il blueprint di integrazione con GATE Console Mobile in
`GAIA_GATE_PRESENZE_INTEGRATION_BLUEPRINT.md`: GAIA resta source of truth per
giornaliere, anomalie, validazioni, audit e organigramma operativo; GATE diventa
workspace mobile con cache applicativa limitata a mese corrente e mese
precedente, scrittura diretta su GAIA e API dedicate `/gate/presenze/*`.

Avviata l'implementazione lato GAIA del perimetro GATE Presenze:

- introdotto modello operativo squadre con `organization_teams`,
  `organization_team_memberships` e
  `organization_team_supervisor_assignments`;
- esposti endpoint backend `/gate/presenze/teams` per creazione, modifica,
  visibilita, membership collaboratori e assegnazione capi settore/operatori;
- applicata la regola iniziale di integrita: un collaboratore non puo avere
  membership sovrapposte su squadre diverse o duplicazioni sovrapposte nella
  stessa squadra;
- aggiunti permessi bootstrap `presenze.gate.*` per la futura segmentazione
  fine di lettura, validazione, patch, anomalie, export e squadre.
- aggiunto secondo blocco API GATE Presenze:
  - `GET /gate/presenze/months/available`;
  - `GET /gate/presenze/giornaliere?month=YYYY-MM`;
  - `GET /gate/presenze/giornaliere/{record_id}`;
  - `POST /gate/presenze/giornaliere/{record_id}/validate`;
  - `POST /gate/presenze/giornaliere/{record_id}/patch`;
  - `GET /gate/presenze/anomalie?month=YYYY-MM`;
  - `POST /gate/presenze/anomalie/{record_id}/resolve`;
  - `GET /gate/presenze/export/preview?month=YYYY-MM`;
  - `POST /gate/presenze/export/generate`;
- le API giornaliere usano il perimetro squadre GATE per limitare la visibilita
  dei capi settore/operatori, espongono `rules_version` e registrano audit
  operativo `gate_mobile` su validazioni, patch e chiusure anomalie.
- aggiunta sezione regole condivisa GAIA/GATE:
  - backend `GET /gate/presenze/rules` con `rules_version`,
    `export_rules_version`, sezioni e regole operative;
  - frontend GAIA `/presenze/regole` con spiegazione user-friendly di anomalie,
    validazione/audit ed export;
  - voce `Regole` nella sidebar del modulo Presenze.
- aggiunta UI GAIA `/presenze/squadre` per gestire le squadre operative usate
  da GATE:
  - creazione squadra con nome/codice;
  - riepilogo e ricerca veloce su squadre, collaboratori e responsabili, con
    risultati cliccabili senza dropdown lunghi;
  - attivazione/disattivazione;
  - aggiunta collaboratori alla squadra;
  - assegnazione responsabili/capi settore con permesso `validate`, scegliendo
    dal personale importato nelle giornaliere e segnalando i profili non ancora
    collegati a utenti GAIA/GATE;
  - voce `Squadre` nella sidebar Presenze.
- predisposto il sync outbound GAIA LAN -> gateway GATE online per Presenze:
  - il piano sync esistente dichiara ora capability `presenze_teams`,
    `presenze_months`, `presenze_giornaliere`, `presenze_anomalie`,
    `presenze_rules` e `presenze_pending_actions`;
  - GAIA invia `POST /api/mobile/connector/presenze/teams/snapshot` quando
    GATE richiede il task `presenze_teams`;
  - GAIA invia anche snapshot rules, mesi disponibili, giornaliere e anomalie
    quando richiesti dal sync plan GATE;
  - GAIA legge `GET /api/mobile/connector/presenze/pending-actions`, valida
    permessi/perimetro squadre/regole/stato e risponde con ack/fail;
  - GAIA recepisce anche `propose_operator_update` prodotto dalla console admin
    GATE per creazione/modifica operatori e aggiornamento domini/permessi
    console: il payload `schema_version=1`, `source=gate_admin_console` viene
    applicato al record `WCOperator`/utente/profilo GAIA solo dopo validazione,
    senza attendersi password o hash;
  - lo snapshot squadre include squadre, membership, responsabili e
    `rules_version`;
  - la creazione/modifica da UI GAIA marca `created_from_channel` e
    `source_channel` come `gaia_web`, non `gate_mobile`.

Aggiornato il runtime della sync automatica Presenze da Inaz:

- i job automatici `running` non possono piu bloccare indefinitamente la coda:
  dopo `PRESENZE_SYNC_RUNNING_STALE_AFTER_HOURS` ore, default `12`, vengono
  marcati `failed` anche se il PID del worker risulta formalmente esistente;
- il worker Presenze riconcilia i job `running` orfani al bootstrap/ciclo
  supervisor usando `worker_mode` e `worker_instance_id`, evitando il falso
  positivo osservato quando un container riavviato riusa PID `1`;
- introdotta modalita autosync parallela: il backend divide le matricole attive
  in shard con `params_json.employee_codes`, `sync_group_id`, `shard_index` e
  `shard_count`, escludendo le matricole gia `pending/running` sullo stesso
  periodo;
- il container `gaia-presenze-worker` puo mantenere piu processi
  `sync_worker` contemporanei tramite `PRESENZE_WORKER_CONCURRENCY` (default
  `3`), mentre l'autosync limita i blocchi con
  `PRESENZE_AUTO_SYNC_PARALLEL_CHUNK_SIZE` (default `50`) e
  `PRESENZE_AUTO_SYNC_PARALLEL_MAX_JOBS` (default `4`);
- in modalita parallela un fallimento di shard non congela la sync automatica:
  i cicli successivi possono accodare nuovi shard per matricole non gia aperte;
- a completamento di uno shard, gli errori per singolo dipendente vengono
  recuperati automaticamente con micro-job `auto_failed_employee_retry` su sole
  matricole fallite, con batch configurabile e limite tentativi per evitare
  loop su casi strutturali;
- se l'ultimo job automatico fallisce, lo scheduler non crea duplicati
  immediati: attende `PRESENZE_AUTO_SYNC_RETRY_DELAY_HOURS` ore, default `12`,
  poi rimette in `pending` lo stesso job se non ha esaurito `max_attempts`;
- se il job automatico fallito ha gia raggiunto `max_attempts`, lo scheduler
  crea un nuovo job automatico alla finestra utile successiva;
- il retry automatico e limitato ai job con `params_json.trigger = "auto"`:
  i job manuali restano governati dal retry esplicito via API/UI;
- il retry mantiene una cronologia compatta in `params_json.auto_retry_history`
  e aggiorna il progress con `last_event = "auto_retry_queued"`;
- copertura mirata runtime verificata al `100%` sui file modificati:
  `app.core.config`, `app.modules.presenze.services.auto_sync` e
  `app.modules.presenze.services.queue_worker`,
  `app.modules.presenze.services.sync_runtime`,
  `app.modules.presenze.services.sync_worker`.

### Backend

- aggiunto `module_presenze` a `application_users`;
- aggiunte sezioni bootstrap `presenze.*` nel catalogo permessi;
- introdotto vault credenziali `presenze_credentials` con cifratura via `CREDENTIAL_MASTER_KEY`;
- introdotto data model collaboratori-centrico:
  - `presenze_collaborators`
  - `presenze_daily_records`
  - `presenze_daily_punches`
  - `presenze_event_summaries`
  - `presenze_import_jobs`
- esteso il profilo collaboratore con `operai_group`, attributo persistente e modificabile dagli admin insieme al profilo contrattuale;
- introdotta configurazione persistente `presenze_operai_rule_configs` per spostare le formule operai da logica hardcoded a regole amministrabili;
- le configurazioni operai default distinguono:
  - gruppo `agrario`: sabati 1 e 3 del mese, sabato previsto da `6h30`;
  - gruppo `catasto_magazzino`: due sabati mensili alternati/scambiabili, sabato lavorato o giustificato previsto da `6h`;
- i codici `OPE0714_1E3SAB`, `OPE0613`, `OP_5.3_12.3`, `OPESAB` e `OSAB5.3_12.3` condividono la stessa logica operaia, con orari nominali risolti dalla configurazione del gruppo;
- i sabati non previsti per il gruppo configurato vengono trattati con teorico `0`; per `catasto_magazzino`, se nel mese risultano gia due sabati lavorati o giustificati, gli altri sabati importati da INAZ non generano ore mancanti;
- ferie e permessi su un sabato previsto coprono il teorico configurato e possono chiudere la giornata in `ok` se non restano minuti mancanti nel mese/giorno valutato;
- mantenuto fallback legacy per collaboratori operai senza `operai_group`, cosi i codici storici continuano a essere analizzati fino al completamento anagrafico;
- l'endpoint admin `/presenze/configuration/operai-rules` inizializza i default se mancanti e consente la modifica delle regole attive senza deploy;
- la qualita operativa operaia blocca le giornate in cui una richiesta INAZ `ACC` risolve una timbratura ma genera MPE oltre la soglia giornaliera configurata.
- la soglia default di revisione MPE per le giornaliere operaie e stata riallineata a `3 ore`: le timbrature complete con solo extra/straordinario fino a `180` minuti non entrano piu nella coda anomalie, mentre i casi `> 3 ore` restano bloccanti e vengono segnalati agli operatori;
- per i profili non operai, una richiesta INAZ `ACC` con timbrature complete puo chiudere in `ok` anche quando INAZ lascia anomalie tecniche residue (`OREM`, timbratura mancante, assenza tecnica), se GAIA ricostruisce comunque una giornata coerente dai punch salvati e dal teorico del giorno;
- l'endpoint admin `PUT /presenze/collaborators/{collaborator_id}/contract-profile` aggiorna in modo esplicito `contract_kind`, `operai_group` e `standard_daily_minutes` del collaboratore;
- il conteggio anomalie della scheda `/me` usa il payload dettaglio Inaz normalizzato (`raw_payload_json`) oltre a `stato`, evitando falsi negativi quando i campi derivati non sono materializzati;
- introdotto modello calendari/template orari:
  - `presenze_holidays`
  - `presenze_schedule_templates`
  - `presenze_schedule_rules`
  - `presenze_collaborator_schedule_assignments`
- import JSON compatibile con l'output dello scraper `presenze-collaboratori`;
- import JSON che normalizza e persiste anche i campi ricchi del dettaglio giorno Inaz:
  - orario programmato/effettivo
  - fasce orarie
  - ore teoriche / ore assenza
  - riepilogo giornata
  - totali giornata
  - richieste / anomalie;
- normalizzazione dedicata delle richieste giornaliere Inaz su `presenze_daily_records`:
  - `request_type`
  - `request_description`
  - `request_status`
  - `request_authorized_by`
  - `resolved_absence_cause` (es. `ferie`, `permesso`, `malattia`);
- mapping collaboratore -> `application_users`;
- endpoint calendario collaboratore;
- endpoint riepilogo eventi collaboratore;
- endpoint elenco giornaliere;
- endpoint admin per bootstrap festivita locali/mobili e assegnazione template orari ai collaboratori;
- modello festivita esteso con tipizzazione esplicita:
  - `ordinary`
  - `suppressed`
  - `working_override`
- classificazione giornaliera coerente con il dominio HR:
  - festivita ordinaria = giorno festivo;
  - festivita soppressa = giorno lavorativo con maturazione recupero;
  - working override = eccezione lavorativa senza maturazione recupero;
- precedenza corretta delle festivita configurate a DB rispetto al calendario standard;
- tracciamento applicativo recuperi su ogni giornaliera:
  - `grants_recovery_day`
  - `recovery_day_credit`
  - `uses_recovery_day`
  - `recovery_day_debit`
  - `recovery_day_balance_delta`;
- dashboard aggregata recuperi con KPI:
  - maturati
  - fruiti
  - saldo;
- introdotta tabella `presenze_recovery_adjustments` per rettifiche HR persistite;
- workflow rettifiche HR:
  - `pending`
  - `approved`
  - `rejected`
  - audit su creatore / revisore / ultimo aggiornamento;
- le rettifiche manuali entrano nel saldo solo se `approved`;
- export `.xlsm` dal DB con preservazione macro via `openpyxl(..., keep_vba=True)`;
- export `.xlsm` che usa la causale assenza normalizzata / descrizione richiesta (`Ferie`, `Permesso ordinario`, ecc.) nel blocco `absence_code`, prima del fallback su `evidenze`.
- export `.xlsm` allineato meglio al tracciato HR di `Archivio2`:
  - metadata riga (`A/E/F/G`) ereditati dallo storico del dipendente nel template;
  - fallback metadati da foglio `Operai` del template se per il dipendente manca una riga storica in `Archivio2`;
  - `OPESAB` trattato come ordinario previsto nel caso base;
  - `KM AUTO` valorizzato dal campo operatore `km_value`;
  - `N. ORE TRASFERTA` valorizzato dal campo strutturato `trasferta_minutes`;
  - supporto applicativo `trasferta_montano`: in GAIA resta separato, mentre nel template legacy viene esportato come `X` nello stesso blocco della trasferta;
- template di default non piu hardcoded nel servizio: configurato via `PRESENZE_EXPORT_TEMPLATE_PATH`;
- export `.xlsm` esteso anche al foglio `Archivio` con riepilogo mensile:
  - `LO Fer./Fest./Nott./Fest.Nott.` popolati dal breakdown CCNL runtime;
  - `LS Fer./Fest./Nott./Fest.Nott.` popolati dalle quote extra/straordinario runtime;
  - `Tot Ord.`, `Tot. Str.`, `TOT. ORE`, `Km. AUTO`, `Trasf.` aggiornati in coerenza;
  - `GG.Lav.` = giorni con lavoro ordinario o extra;
  - `GG.Retr.` per gli operai include le giornate di sabato retribuite quando le `38` ore settimanali vengono coperte su `5` giorni, con riporto delle eccedenze tra settimane contigue del mese;
  - fuori dal caso operaio, `GG.Retr.` resta pari a `GG.Lav.` piu eventuali giornate con quota giustificata;
  - `REP. FERIALE/FESTIVA` = conteggio giornate con reperibilita in giorno feriale/festivo;
  - `MA`, `MB`, `IR`, `IB` sono centri di costo legacy non piu usati nel processo HR corrente; nei file storici il popolamento effettivo confluisce in pratica su `MA`;
  - `ASSENZE` = giornate con `absence_minutes > 0`;
  - `B.O. MM.PP`, `B.O. MATURATA`, `B.O. USATA MESE`, `B.O. RESIDUE` non sono gestiti nel file `Giornaliera` secondo il processo HR corrente;
  - nell'export GAIA del template `Giornaliera` questi campi restano quindi a `0` finche non verra modellato il foglio/contatore operativo separato usato dall'HR per la liquidazione.
- pagina `/presenze/export` aggiornata con preview operativa:
  - conteggio giorni con trasferta e ore esportabili;
  - conteggio dedicato dei giorni `comune montano`;
  - breakdown reperibilita `hours/days/shifts`;
  - evidenza esplicita del limite del template legacy, che degrada comunque la reperibilita a flag `X`.
- sezione self-service **Richiesta straordinari** aggiunta fuori dal modulo export amministrativo:
  - pagina operatore dedicata `/me/straordinari`, raggiungibile dalla sidebar "La mia attivita";
  - gli endpoint legacy `/me/presenze/straordinari/preview` e `/me/presenze/straordinari/export/{xlsx|pdf}` continuano a usare il mese precedente;
  - i nuovi endpoint `/me/presenze/straordinari/preview/{period_start}` e `/me/presenze/straordinari/export/{xlsx|pdf}/{period_start}` normalizzano il periodo al primo giorno del mese selezionato;
  - la pagina parte dal mese corrente e propone i mesi che contengono extra effettivi positivi per il collaboratore, ordinati dal piu recente;
  - preview, motivazioni ed export vengono ricaricati sul mese scelto senza cambiare auth, mapping collaboratore o template XLSX;
  - fix produzione `2026-08-24`: il client periodo usa il path relativo `/me/presenze/straordinari` invece di includere gia `/api`, evitando richieste duplicate `/api/api/me/...` e il conseguente `404 Not Found`;
  - build production frontend, test mirati backend/frontend e coverage al `100%` dei file runtime modificati risultano verdi;
  - preview dei giorni candidati da `straordinario` effettivo + `maggior presenza` effettiva, con orario ricavato dalle ultime timbrature disponibili;
  - compilazione motivazioni giornaliere da parte dell'operatore prima del download;
  - filtro e rettifica pausa sulla pagina `/me/straordinari`: se una giornata ha entrata al mattino, uscita pomeridiana/serale almeno alle `15:30`, durata continuativa di almeno `8h` e nessuna pausa singola di `30` minuti, GAIA detrae dagli straordinari solo la pausa mancante; se il residuo diventa `0`, la riga viene scartata dalla richiesta;
  - allineamento alla fascia post-pausa: la pausa pranzo resta minimo `30` minuti; se la pausa e valida e il dato importato include fino a `10` minuti della fascia ordinaria flessibile, GAIA non espone una detrazione flessibilita, ma ricondice la durata alla fascia effettiva dopo pausa;
  - per le righe rettificate la fascia stampata viene riallineata alla coda della giornata, quindi `07:00-16:00` con `01:00` residua diventa `15:00-16:00` nel modulo;
  - generazione del modulo `Straordinari.xlsx` con intestazione collaboratore, mese/anno, righe `13..41` e totale ore in `H42`;
  - download Excel sempre disponibile; download PDF disponibile se sul backend e installato `LibreOffice`/`soffice`, altrimenti errore `503` esplicito che invita a scaricare e stampare l'Excel.
- `/presenze/export` resta la sezione export giornaliere amministrativa e non rappresenta il workflow operatore di richiesta straordinari.
- classificazione export `.xlsm` non piu solo `sabato/domenica`: adesso usa festivita, sabati alternati, primo sabato del mese e rientri stagionali se presenti nei template.
- precedenza logica classificazione giornaliera:
  - `detail` Inaz se presente e strutturato;
  - fallback su valori importati dalla griglia/cartellino;
  - fallback finale su template orari GAIA.

### Frontend

- dashboard `/presenze`;
- dashboard `/presenze` rifinita come vista macro delle presenze del mese:
  - KPI completi su collaboratori attivi, giornaliere mese, ore ordinarie, extra effettivi;
  - statistiche su assenze, anomalie, KM carburante, giorni speciali;
  - distribuzione causali principali (`ferie`, `permesso`, `malattia`);
  - codici orario / turni prevalenti del mese;
  - sezione finale **`Casi da verificare`** con i casi prioritari del mese estratti dalle giornaliere, pensata come triage rapido per responsabili e operatori prima di entrare nel workspace completo `/presenze/anomalie`;
  - caricamento tramite il workspace aggregato `GET /presenze/dashboard`, senza trasferire al browser tutte le giornaliere del mese;
  - ricerca collaboratori on demand lato server, con debounce e massimo dieci risultati per richiesta;
- pagina `/presenze/settings` per gestione credenziali Inaz;
- lista `/presenze/collaboratori`;
- lista `/presenze/collaboratori` con suggerimento automatico di mapping verso utenti GAIA;
- lista `/presenze/collaboratori` con colonna e filtro **Gruppo operai** (`Agrario`, `Catasto / magazzino`, `Non impostato`);
- apertura dettaglio collaboratore in modale embedded dalla lista, con fallback alla pagina completa;
- la lista `/presenze/collaboratori` ricarica subito l'elenco quando il dettaglio embedded notifica modifiche a mapping, profilo contrattuale, assegnazioni template o rettifiche giornaliere, evitando dati stale nella tabella dopo il salvataggio in modale;
- dettaglio `/presenze/collaboratori/[id]` con:
  - cartellino periodo;
  - riepilogo eventi;
  - mapping verso utente GAIA per admin;
  - suggerimento mapping come prima opzione del select, con preselezione automatica se il collaboratore non e ancora collegato;
  - pannello admin **Modifica profilo contrattuale** per correggere `contract_kind`, gruppo operai e standard giornaliero senza passare da seed o migrazioni manuali;
  - prevenzione lato UI e API dell'assegnazione duplicata dello stesso template con identica validita;
  - tab `Cartellino` ottimizzato con sezioni collassabili per `Riepilogo giornata`, `Totali giornata`, `Richieste` e `Anomalie`, con indicatori sintetici nel titolo (`n voci`, preview richiesta singola, stato `errore`) per ridurre l'altezza verticale della modale e rendere piu veloce la lettura dell'elenco giornate;
- pagina `/presenze/giornaliere` rifatta come **cartellino mensile a matrice**:
  - collaboratori in verticale, giorni in orizzontale, con colonna collaboratore e header giorni "sticky";
  - caricamento mensile tramite payload compatto `GET /presenze/giornaliere/matrix`, con timbrature e copertura sabati Catasto/Magazzino lette in bulk; il calcolo della copertura usa al massimo due query per l'intero intervallo invece di due query per ogni coppia collaboratore/mese;
  - perimetro dati filtrato sul responsabile che ha eseguito la sync (`owner_user_id`);
  - celle colorate per stato (lavorato / assenza / giorno speciale / anomalia) con indicatori compatti `▲` extra, `🚗` KM, `✉` richieste; weekend ombreggiati e giorno corrente evidenziato;
  - dettaglio giornata in **modale** con navigazione `precedente/successivo`, supporto tastiera `Esc`, `←`, `→` e badge stato coerente con l'analisi;
  - il titolo della modale mostra anche il **giorno della settimana**;
  - nella modale il link **"Apri dettaglio collaboratore"** apre in un nuovo tab;
  - nella modale vengono mostrate anche le **timbrature dettaglio Inaz** (`entrata`, `uscita`, terminale se disponibile), usando le righe dettaglio solo quando aggiungono informazione rispetto alle coppie ricostruite o quando c'e una timbratura autorizzata;
  - le timbrature autorizzate da richiesta Inaz `ACC` evidenziano direzione (`ingresso`/`uscita`) e autorizzatore direttamente nella modale giornata;
  - riquadro dedicato **"Aggiungi KM carburante"** + modalita **"Inserisci KM"** che trasforma ogni cella in input rapido con salvataggio automatico al blur;
  - modifica diretta di `KM`, straordinario override, maggior presenza override e nota operativa;
  - evidenza esplicita della **causale Inaz rilevata** (es. ferie / permesso), stato richiesta e autorizzatore nel dettaglio giornata;
  - celle matrice rese piu leggibili per le assenze normalizzate (`ferie`, `permesso`, `malattia`) con etichette e tono distinti;
  - **filtri rapidi per tipo orario / contratto** derivati dal template orario prevalente (`schedule_code`) di ogni collaboratore;
  - selettore mese con **frecce `‹ ›`** per scorrere rapidamente; header riorganizzato su griglia a colonne (mese, ricerca, azioni, filtri, riepilogo mese, legenda);
  - **scroll orizzontale anche via drag** (tieni premuto il tasto sinistro e trascina), con soglia anti-click sulle celle;
  - **popup mese vuoto**: se per il mese non esistono giornaliere, una modal propone di caricare il mese precedente o avviare la sync;
  - **modal scheda collaboratore**: il nome del collaboratore apre una modal sintetica (totali mese + elenco giornate) invece di navigare, con link alla scheda completa;
  - la modal scheda collaboratore e stata estesa con riepilogo operativo mese allineato alla card laterale (`Extra`, `Sabati mese`, causali assenza con ore);
  - nella modal scheda collaboratore gli admin possono modificare il **profilo contrattuale** (`contract_kind`, `operai_group`, `standard_daily_minutes`) senza uscire dal cartellino mensile;
  - l'editor del profilo contrattuale nella modal collaboratore e ora **collassabile**, chiuso di default, con summary compatto e apertura esplicita tramite CTA dedicata per non rubare spazio verticale all'elenco giornate;
  - l'elenco giornate della modal collaboratore mostra data, giorno settimana e stato su colonne fisse, evitando sfalsamenti tra giorni con nomi di lunghezza diversa;
  - dalla modal collaboratore e possibile inserire rapidamente `KM` e reperibilita giornaliera sulle singole giornate, rispettando i permessi e il blocco operativo sulle ferie;
  - se una giornata viene aperta dalla modal collaboratore, la chiusura del dettaglio giornata torna alla modal del collaboratore invece che direttamente alla matrice mensile;
  - il campo **"Cerca collaboratore"** espone una `X` inline che compare solo quando il filtro contiene testo e permette di azzerare la ricerca con un click;
  - il cartellino espone un pannello inline **"Anomalie del mese"** pensato come coda di lavoro operativa, senza dover passare dalla pagina `/presenze/anomalie`;
  - il pannello anomalie mostra KPI sintetici del mese (`giornate nel pannello`, `correggere subito`, `da verificare`, `collaboratori coinvolti`) e una CTA **"Apri la prima giornata critica"** per portare subito l'operatore dentro la modale giorno;
  - il pannello anomalie distingue il linguaggio operativo tra **`Bloccante`** (da correggere subito) e **`Da verificare`** (giornata da confermare), con legenda inline dedicata e microcopy coerente sulle card;
  - il pannello anomalie e la modale giorno esplicitano ora anche la regola operativa sugli extra operai: fino a `3 ore` di extra/straordinario corretto la giornata non entra in anomalia, mentre oltre `3 ore` il caso resta nel flusso operativo;
  - il pannello anomalie supporta filtro rapido per stato (`Tutte`, `Correggere subito`, `Da verificare`) e doppio raggruppamento **per giorno** o **per collaboratore**, con default su **collaboratore** cosi l'operatore apre subito una coda persona-centrica ma puo ancora passare alla vista per data quando serve;
  - ogni card anomalia mantiene l'apertura diretta della modale giornata, ma ora espone anche contesto sintetico utile (`profilo`, `orario`, `minuti mancanti`, `richiesta presente`) per ridurre aperture inutili;
- pagina `/presenze/anomalie` dedicata all'analisi delle giornate da verificare (anomalie, richieste, giorni speciali):
  - nasce dal contenuto della vecchia giornaliere (tabella + pannello rettifiche);
  - resta il workspace principale per la lavorazione completa, mentre la dashboard espone solo il sottoinsieme dei casi piu importanti del mese;
  - scansione automatica degli ultimi mesi e fallback automatico al mese precedente se quello corrente non ha anomalie;
  - voce **"Anomalie"** aggiunta nella sidebar del modulo;
- route `/presenze/import` mantenuta solo come redirect tecnico verso `/elaborazioni/presenze-sync`, non piu esposta come flusso operativo utente;
- pagina `/presenze/festivita` dedicata a bootstrap, creazione, modifica e cancellazione festivita Inaz;
- pagina `/presenze/recuperi` per HR/super admin con:
  - saldi per collaboratore;
  - cronologia maturato / fruito / rettifiche;
  - filtri operativi (saldi negativi, pendenti, rettifiche manuali);
  - workflow approvazione / reiezione rettifiche;
  - audit visibile in timeline;
- pagina `/presenze/banca-ore` per HR/super admin con:
  - KPI aggregati su saldo importato, rettifiche approvate, saldo effettivo e liquidato;
  - elenco collaboratori con filtri operativi (ricerca, saldi negativi, pendenti, soli manuali);
  - dettaglio per collaboratore con snapshot Inaz, timeline rettifiche e disponibilita a scarico;
  - esposizione FE del profilo contrattuale risolto (`operaio` / `impiegato` / altro), orario standard giornaliero e giorni equivalenti disponibili;
  - tracciamento della provenienza del profilo (`manuale`, `derivato`, `mancante`) per evidenziare i casi che richiedono completamento HR;
  - summary CCNL del periodo direttamente nel dettaglio banca ore:
    - notturno totale;
    - straordinario diurno / notturno / festivo notturno;
    - conteggio notti del periodo e picco mensile;
    - evidenza soglia Art. 82 con rate `10%` / `15%` quando applicabile;
  - liquidazione guidata nel form HR:
    - proposta automatica dei minuti liquidabili come `min(saldo disponibile, straordinario classificato nel periodo)`;
    - conversione immediata in giorni standard;
    - guardrail espliciti se manca il profilo contrattuale o se il periodo non offre minuti candidabili;
    - scomposizione esplicita in:
      - quota `liquidabile`;
      - quota che `resta in banca ore`;
      - quota `da revisione HR`;
    - policy persistita a DB e gestibile da `/presenze/configurazione`, senza dover intervenire sugli env del backend;
    - storico revisioni della policy con audit su data e operatore che ha applicato la modifica;
  - workflow manuale per `carico`, `scarico`, `liquidazione`, `correzione`;
  - vincolo applicativo che blocca approvazioni o aggiornamenti a saldo negativo oltre la disponibilita maturata;
- pagina `/presenze/export` con download `.xlsm`;
- pagina `/presenze/export` con preview dataset del mese, perimetro collaboratori e KPI di righe/giorni speciali;
- console operativa primaria `/elaborazioni/presenze-sync` con avvio job live, polling stato, retry, autosync e storico run Presenze INAZ;
- pagina `/presenze/sync` mantenuta come wrapper legacy compatibile sulla stessa workspace, senza voce primaria nella sidebar Presenze;
- storico della console sync con dettaglio espandibile di avanzamento, collaboratore corrente, stato worker e ultimo errore;
- storico sync hardenizzato lato frontend contro payload `progress` non omogenei:
  - `last_event`, `state`, `error` e collaboratore corrente normalizzati prima del render;
  - evitati runtime error React in presenza di eventi strutturati come oggetti;
- navigazione modulo aggiornata in sidebar e module switcher.
- pagina `/presenze/giornaliere` aggiornata:
  - se la causale normalizzata e `ferie`, `KM carburante` e `Reperibilita giornaliera` sono disabilitati nella modale;
  - il messaggio in modale esplicita il blocco operativo sulle giornate in ferie.

### Sync live

- introdotta tabella `presenze_sync_jobs` per orchestrare le run live;
- aggiunto worker Python separato avviato fuori dal processo FastAPI;
- integrazione con lo scraper esterno `presenze-scraper` tramite worker dedicato;
- login automatico con credenziali cifrate selezionate dal vault `Inaz`;
- ogni run live produce ancora artefatti su filesystem (`json`, `log`, `summary`, `progress`, `events`) per diagnostica;
- il worker salva progressivamente a DB i collaboratori completati, senza aspettare piu l'import finale monolitico;
- collaboratori, giornaliere e summary persistiti portano anche `owner_user_id`, distinto dal mapping `application_user_id` del singolo dipendente;
- il job aggiorna un checkpoint persistito in `presenze_sync_jobs.params_json.checkpoint.completed_employee_codes`;
- il retry riparte dai collaboratori non ancora persistiti, invece di ricominciare da `1/N`;
- il worker espone fasi di avanzamento piu granulari (`opening_timesheet`, `daily_rows_loaded`, `opening_summary`, `summary_loaded`) per rendere piu leggibile lo stato del job;
- il payload `progress.last_event` puo contenere anche eventi strutturati (non solo stringhe) e la UI li gestisce correttamente;
- se il riepilogo eventi di un collaboratore fallisce, la sync non perde piu il collaboratore: prosegue persistendo almeno anagrafica e giornaliere, e registra il warning nel log/event stream;
- retry applicativo disponibile fino al limite configurato;
- schedulazione automatica attiva su cron `06:00 / 12:00 / 18:00`:
  - a ogni slot aggiorna il mese corrente;
  - al primo slot giornaliero aggiorna anche il mese precedente entro una finestra di chiusura iniziale del mese successivo, per recepire rettifiche tardive su Inaz senza triplicare il carico;
- retention automatica delle run `sync` terminali:
  - al momento della creazione di una nuova sync manuale o automatica il backend mantiene solo le ultime `5` run `sync` concluse (`completed`, `failed`, `cancelled`);
  - i job `running/pending` non vengono toccati;
  - gli export (`mode=export_xlsm` e affini) restano esclusi dalla retention;
  - il prune elimina sia la directory artefatti sotto `runtime-data/presenze/sync/<job_id>` sia la riga corrispondente in `presenze_sync_jobs`;
  - il limite e configurabile via env `PRESENZE_SYNC_RETENTION_COUNT` con default `5`;
- cancel e delete dei job falliti/storici disponibili da UI.

### Test e verifica

- aggiornati test backend `backend/tests/test_presenze_api.py` sul nuovo flusso collaboratori/sync/XLSM;
- aggiornati test backend su festivita tipizzate, recuperi maturati/fruiti e workflow rettifiche HR;
- aggiunti test unitari backend `backend/tests/test_presenze_schedule_engine.py` per:
  - Martedi della Sartiglia e Pasquetta;
  - sabato alternato/scambiato operai catasto, incluso il caso secondo/quarto sabato;
  - rientro del lunedi stagionale;
  - scrittura corretta delle colonne speciali in `Archivio2`;
- aggiunti test backend mirati sulla retention sync Presenze:
  - prune delle sole sync terminali piu vecchie, con esclusione di `running/pending` ed export;
  - invocazione retention sia da creazione sync manuale sia da auto-sync;
  - rami di guardia su `keep_count=0`, claim coda vuota e launcher export straordinari;
  - rami auto-sync su rollover di gennaio e validazione di credenziale mancante/inattiva gia configurata;
- verifica eseguita il `2026-07-20` nel container `gaia-backend`:
  - `pytest /app/tests/test_presenze_sync_runtime.py /app/tests/test_presenze_auto_sync.py /app/tests/test_config.py --cov=app.modules.presenze.services.sync_runtime --cov=app.modules.presenze.services.auto_sync --cov=app.core.config --cov-fail-under=100`: `42 passed`, coverage `100%`;
  - `pytest /app/tests/test_presenze_api.py::test_presenze_sync_job_can_be_created --cov=app.modules.presenze.router --cov-fail-under=0`: confermata esecuzione della riga router che applica la retention dopo la creazione job;
- aggiunta verifica backend dell'export `.xlsm` su:
  - causale assenza nel blocco corretto di `Archivio2`;
  - metadata riga ereditati dal template;
  - `KM AUTO` esportato dal valore manuale operatore;
- aggiunti test backend sul workflow banca ore:
  - aggregazione snapshot Inaz + rettifiche approvate;
  - blocco di una liquidazione/rettifica che supera il saldo disponibile;
  - esposizione di `contract_kind`, `standard_daily_minutes` e giorni equivalenti nel dashboard/dettaglio banca ore;
  - esposizione del summary CCNL notturno/straordinario nel dettaglio banca ore;
  - proposta di liquidazione guidata nel dettaglio banca ore;
  - instradamento automatico della quota candidata verso `liquidabile` o `revisione HR` in base alla qualita del profilo contrattuale;
- aggiunti test per la precedenza `detail Inaz > template fallback`;
- aggiunti test frontend iniziali `frontend/tests/unit/presenze-pages.test.tsx`;
- aggiunto test frontend sul refresh immediato della lista `/presenze/collaboratori` quando la modale embedded del dettaglio invia `gaia:presenze-collaborator-detail-updated`;
- aggiunti test frontend sul dettaglio collaboratore e preselezione del mapping suggerito in `frontend/tests/unit/presenze-collaboratore-detail.test.tsx`;
- aggiunti test frontend per modifica profilo contrattuale e badge gruppo operai nel dettaglio collaboratore;
- aggiunti test frontend sul `Cartellino` del dettaglio collaboratore per verificare:
  - sezioni compatte espandibili;
  - indicatori sintetici nel titolo dei blocchi;
  - apertura automatica del blocco `Anomalie` in presenza di `detail_error`;
- aggiornati test frontend sul cartellino a matrice in `frontend/tests/unit/presenze-giornaliere-page.test.tsx` (rendering matrice, apertura giornata + salvataggio rettifiche, apertura modal collaboratore, timbrature in modale);
- aggiornati test frontend sul filtro gruppo operai nella lista collaboratori e sulla resa delle timbrature autorizzate Inaz;
- i test frontend `Inaz` oggi coprono esplicitamente:
  - dashboard / pagine principali, inclusa la dashboard macro mese `/presenze`;
  - mapping suggerito collaboratori;
  - workspace giornaliere e modale operativa;
  - dettaglio collaboratore;
  - storico `/elaborazioni/presenze-sync` con payload `progress` strutturato e non solo stringhe;
- aggiunti test frontend per la pagina anomalie e gli helper mesi/anomalie in `frontend/tests/unit/presenze-anomalie-page.test.tsx` e `presenze-anomaly-months.test.ts`;
- aggiunto test frontend iniziale sulla pagina `/presenze/banca-ore` con creazione di una liquidazione pendente;
- aggiunto test backend sul filtro per `owner_user_id`, per garantire che un capo settore veda i dati da lui importati anche senza mapping del collaboratore verso `application_users`;
- `docker compose exec -T backend sh -lc 'cd /app && alembic upgrade heads && alembic current'`: ok;
- `pytest backend/tests/test_presenze_api.py tests/test_presenze_schedule_engine.py -q`: ok;
- `pytest --cov=app.modules.presenze --cov-report=term-missing tests/test_presenze_api.py tests/test_presenze_schedule_engine.py`: ok, coverage modulo `presenze` 74.15%;
- `frontend npm run typecheck`: ok;
- `frontend npm run test:unit -- tests/unit/presenze-pages.test.tsx tests/unit/presenze-collaboratore-detail.test.tsx tests/unit/presenze-giornaliere-page.test.tsx tests/unit/presenze-collaborator-mapping.test.ts`: ok (16 test);
- `frontend npm run test:unit -- tests/unit/presenze-collaboratore-detail.test.tsx tests/unit/presenze-giornaliere-page.test.tsx tests/unit/presenze-pages.test.tsx tests/unit/api-request.test.ts`: ok (46 test);
- `frontend VITEST_COVERAGE_INCLUDE='src/app/presenze/collaboratori/[id]/page.tsx,src/app/presenze/giornaliere/page.tsx,src/lib/api.ts' npx vitest run --coverage --coverage.thresholds.lines=0 --coverage.thresholds.functions=0 --coverage.thresholds.statements=0 --coverage.thresholds.branches=0 tests/unit/presenze-collaboratore-detail.test.tsx tests/unit/presenze-giornaliere-page.test.tsx tests/unit/api-request.test.ts`: ok come diagnostica senza gate (33 test); `src/app/presenze/collaboratori/[id]/page.tsx` misura `98.21%` statement / `81.19%` branch / `100%` functions / `98.26%` lines, mentre `src/lib/api.ts` resta basso perche file aggregatore;
- `pytest backend/tests/test_me_router_helpers.py backend/tests/test_presenze_contract_profile.py backend/tests/test_presenze_router_helpers.py -q`: ok (21 test);
- `backend pytest tests/test_me_router_helpers.py tests/test_presenze_contract_profile.py --cov=app.modules.me.router --cov=app.modules.presenze.services.contract_profile --cov-report=term-missing --cov-report=json:coverage.json --cov-fail-under=0 -q`: ok come diagnostica senza gate; `contract_profile.py` al `100%`, `me/router.py` al `31%` perche router aggregatore;
- `frontend npx vitest run`: ok (57 test);
- `frontend npx vitest run --coverage --coverage.include=src/app/presenze/**/*.tsx --coverage.include=src/lib/api.ts --coverage.include=src/types/api.ts tests/unit/presenze-collaboratore-detail.test.tsx tests/unit/presenze-giornaliere-page.test.tsx tests/unit/presenze-pages.test.tsx tests/unit/presenze-anomalie-page.test.tsx tests/unit/presenze-anomaly-months.test.ts`: ok, coverage frontend perimetro Presenze 29.64% statement / 30.15% line;
- `frontend npm run test:unit -- tests/unit/presenze-pages.test.tsx tests/unit/presenze-collaboratore-detail.test.tsx tests/unit/presenze-collaborator-mapping.test.ts`: ok (64 test);
- `frontend VITEST_COVERAGE_INCLUDE='src/app/presenze/collaboratori/page.tsx' npx vitest run --coverage tests/unit/presenze-pages.test.tsx`: ok (29 test), coverage file `src/app/presenze/collaboratori/page.tsx` al 100% statement / branch / functions / lines;
- `frontend npm run test:unit -- tests/unit/presenze-giornaliere-page.test.tsx`: ok (14 test), copre anche editor profilo contrattuale collassabile nella modal collaboratore, pulsante `X` per pulire la ricerca e pannello anomalie inline come coda di lavoro con raggruppamento `giorno/collaboratore` e apertura diretta della giornata;
- `frontend VITEST_COVERAGE_INCLUDE=src/app/presenze/giornaliere/page.tsx npm run test:coverage -- tests/unit/presenze-giornaliere-page.test.tsx`: ok; il file pagina e marcato `v8 ignore`, quindi il report V8 conferma il gate coverage ma misura `0/0` statement/branch/function/line sulla shell pagina;
- `.venv/bin/pytest backend/tests/test_presenze_api.py -q -k 'gate_presenze' --cov=app.modules.presenze.gate_router --cov-report=term-missing --cov-fail-under=100`: ok, 13 test e coverage `100%` sul router GATE Presenze;
- `.venv/bin/pytest backend/tests/test_presenze_api.py -q`: ok, suite backend Presenze completa;
- `.venv/bin/pytest backend/tests/test_section_permissions.py -q`: ok, 8 test sui permessi/sezioni;
- `frontend npm run test:unit -- tests/unit/presenze-pages.test.tsx`: ok, 44 test;
- `frontend VITEST_COVERAGE_INCLUDE='src/app/presenze/regole/page.tsx' npm run test:coverage -- tests/unit/presenze-pages.test.tsx -t 'presenze rules'`: ok, coverage `100%` statement/branch/functions/lines sulla pagina regole;
- `frontend VITEST_COVERAGE_INCLUDE='src/app/presenze/squadre/page.tsx' npm run test:coverage -- tests/unit/presenze-pages.test.tsx -t 'Gate Presenze'`: ok, coverage `100%` statement/branch/functions/lines sulla pagina squadre;
- `frontend npm run test:unit -- tests/unit/app-shell.test.tsx`: ok, 3 test incluse voci sidebar `Squadre` e `Regole`;
- `frontend npm run typecheck`: fallisce su debito TypeScript preesistente in `.next/types/app/presenze/*`, `src/app/presenze/collaboratori/[id]/page.tsx`, `src/app/presenze/giornaliere/page.tsx` e fixture test Presenze non allineate ai tipi correnti;
- verifica 2026-07-10: riallineate le fixture test frontend Presenze ai tipi correnti (`operai_group`, `gate_mobile_console`, campi operativi giornaliera) e rimosse cancellazioni opzionali non compatibili con il typecheck;
- `frontend npm run typecheck`: ok dopo il riallineamento fixture;
- `frontend npm run test:unit -- tests/unit/presenze-anomaly-months.test.ts tests/unit/presenze-collaborator-mapping.test.ts tests/unit/presenze-collaboratore-detail.test.tsx tests/unit/presenze-pages.test.tsx`: ok, 101 test;
- `frontend VITEST_COVERAGE_INCLUDE='src/lib/presenze-anomaly-months.ts,src/lib/presenze-collaborator-mapping.ts,src/lib/presenze-collaboratore-detail-helpers.ts,src/app/presenze/collaboratori/page.tsx,src/app/presenze/collaboratori/[id]/page.tsx,src/app/presenze/page.tsx,src/app/presenze/regole/page.tsx,src/app/presenze/squadre/page.tsx' npx vitest run --coverage --coverage.thresholds.lines=0 --coverage.thresholds.functions=0 --coverage.thresholds.statements=0 --coverage.thresholds.branches=0 tests/unit/presenze-anomaly-months.test.ts tests/unit/presenze-collaborator-mapping.test.ts tests/unit/presenze-collaboratore-detail.test.tsx tests/unit/presenze-pages.test.tsx`: ok come diagnostica senza gate; perimetro misurato `99.62%` statement / `97.56%` branch / `100%` functions / `99.67%` lines, con residui su runtime preesistente non modificato;
- aggiunti endpoint LAN autenticati `/api/mobile-sync/presenze/{teams,months,giornaliere,anomalie,rules}/snapshot` per permettere al connector GAIA in intranet di leggere gli stessi payload snapshot e ripubblicarli su GATE in outbound, senza chiamate GATE cloud -> GAIA LAN;
- deploy CED verificato 2026-07-10: `giornaliere/snapshot` e `anomalie/snapshot` pubblicati verso GATE con risposta `200`; aggiunta compatibilita con `sync/plan` legacy e alias payload `records/giornaliere` e `anomalies/anomalie`;
- verifica 2026-07-27: aggiunti alias canonici LAN `/api/mobile-sync/presenze/{teams,months,giornaliere,anomalie,rules}` senza suffisso `/snapshot`, endpoint idempotente `POST /api/mobile-sync/mobile-devices` e serializzazione batch degli snapshot mensili per evitare timeout; deploy CED verificato dal connector GATE con luglio 2026: `2325` giornaliere e `297` anomalie pushate, heartbeat `gaia-lan-1` online e ciclo `failed=false`;
- verifica 2026-07-16: aggiunta abilitazione controllata console GATE per operatori WhiteCompany collegati a operai/impiegati presenti nelle giornaliere; prova applicata con `limit=1` su `cadoni.marco` come `viewer`, con candidati residui pari a `0` nel DB locale;
- verifica 2026-07-13: `backend pytest tests/test_gate_mobile_sync.py tests/test_operazioni_mobile_sync_api.py -q`: ok, 41 test;
- `backend COVERAGE_FILE=/tmp/gaia-gate-mobile-sync.coverage pytest tests/test_gate_mobile_sync.py --cov=app.services.gate_mobile_sync --cov-report=term-missing --cov-fail-under=100 -q`: ok, coverage `100%` su `app.services.gate_mobile_sync`;
- `backend COVERAGE_FILE=/tmp/gaia-mobile-sync-combined.coverage pytest tests/test_operazioni_mobile_sync_api.py tests/test_gate_mobile_sync.py --cov=app.modules.operazioni.routes.mobile_sync --cov=app.services.gate_mobile_sync --cov-report=term-missing --cov-fail-under=0 -q`: ok, diagnostica combinata `90%` totale; `mobile_sync.py` resta router aggregatore all'`85%`;
- verifica 2026-08-19: il contratto snapshot GATE giornaliere espone `export_rules_version = presenze-xlsm-2026-08` e i valori canonici per ore ordinarie/extra, notturni/festivi, assenze legacy, giustificati, KM, trasferta e reperibilita; lo snapshot squadre associa al responsabile anche `collaborator_id`, matricola e nome quando disponibili, cosi il capo operaio puo includere sé stesso nel proprio export XLSM. GATE compila fisicamente il template macro-enabled e applica anche gli overlay KM/reperibilita pendenti;
- verifica 2026-08-20: il mapping del contratto snapshot e isolato in `app/modules/presenze/services/gate_mobile_payloads.py`; `gate_mobile_sync.py` conserva la sola orchestrazione e il quality ratchet passa senza aumento delle `4328` violation globali;
- verifica 2026-08-31: gli snapshot `months`, `giornaliere` e `anomalie` espongono l'oggetto globale additivo `inaz_sync`, risolto esclusivamente dai job live persistiti in `presenze_sync_jobs`; `last_success_at` e `data_updated_at` avanzano solo dopo una coorte completa senza errori, un fallimento successivo mantiene il successo precedente con stato `degraded`, e gli errori pubblici non includono il dettaglio grezzo del worker. Contratto e semantica sono documentati in `GATE_MOBILE_INAZ_SYNC_CONTRACT.md`;
- deploy CED 2026-08-31: ricostruita l'immagine condivisa da `backend` e `presenze-worker`, entrambi attivi dopo il restart; i tre endpoint autenticati hanno risposto `200` con `inaz_sync` completo e stato reale `degraded`; un ciclo connector end-to-end ha pubblicato con `200` gli snapshot `months`, `giornaliere` e `anomalie`, senza migrazioni o cambi configurativi. Evidenze in `reports/2026-08-31-gate-mobile-inaz-sync-status-deploy.md`;
- verifica smoke backend eseguita su parser JSON e compilazione XLSM.

### Verifica riepiloghi eventi INAZ ed export completo - 2026-08-19

- verificato in lettura il portale INAZ sul collaboratore `2110 - ACCALAI SANDRO`, periodo agosto 2026;
- la griglia `#TblRiepilogo` espone 8 righe principali e lo scraper corrente le acquisisce tutte:
  - `Ferie` (`10001`, giorni);
  - `Ex Festività` (`10003`, giorni);
  - `Ex festività / Ferie Ore` (`10010`, ore);
  - `Permesso ordinario` (`10011`, ore);
  - `Permesso straordinario` (`10012`, giorni);
  - `Malattia`;
  - `Banca ore CBO`;
  - `Ferie Congelate`;
- confermato sul DB di produzione che la sync di agosto contiene anche le voci non presenti nel precedente CSV filtrato: l'omissione non era nello scraper ma nell'estrazione a valle;
- aggiunto `backend/scripts/export_presenze_event_summaries.py`, che esporta tutte le descrizioni senza filtro implicito e include:
  - metadati collaboratore, periodo, evento e audit;
  - codice e descrizione esplicita dell'unita (`2 = ore`, `3 = giorni`);
  - valore grezzo INAZ per ogni contatore;
  - minuti soltanto per le voci orarie;
  - giorni decimali senza troncamento per le voci giornaliere;
  - payload JSON originale;
- corretto il parsing delle durate negative `-HH:MM`, applicando il segno all'intera durata e non soltanto alla componente ore;
- comando operativo completo:
  - `python backend/scripts/export_presenze_event_summaries.py --output /percorso/riepilogo.csv`;
- filtri opzionali disponibili: `--period-start`, `--period-end`, `--employee-code`, `--active-only`, `--db-url`;
- export produzione verificato: `6563` righe, `196` collaboratori, `13` descrizioni, `47` colonne;
- test e coverage mirati: `17 passed`, `100%` statement sui file runtime modificati `parser.py`, `event_summary_export.py` e sul nuovo entrypoint operativo;
- suite backend completa: `pytest -q` conclusa senza failure;
- Graphify aggiornato con `make graphify-presenze-code` e `make graphify-presenze-docs`.

### Versionamento hotfix GATE KM/reperibilita e pending action - 2026-08-20

- acquisito su `main` l'hotfix gia attivo sul CED, verificando la coincidenza byte per byte del file runtime (`SHA256 bb1aad87b1c05884d08afd5a33495a0887e1d081bde7ee2da9747127753ed30e`);
- gli snapshot `presenze_giornaliere` espongono ora `km_value`, `reperibilita_unit` e `reperibilita_quantity`;
- se una pending action contiene un `record_id` superato dalla rigenerazione mensile, GAIA ricerca la giornaliera corrente tramite `collaborator_id` e `work_date` prima di applicare i controlli di accesso;
- nessuna modifica a schema DB, route, autenticazione, ruoli o transazioni;
- test mirati: `28 passed`, coverage `100%` su `app.services.gate_mobile_sync`;
- modifica classificata come manutenzione funzionale GATE/Presenze, separata dal programma di refactoring Catasto in `gaia/code-complexity-refactor`.

### Identita canonica e area personale GATE Mobile - 2026-09-02

- il contratto operatori e squadre pubblica `personnel_area` esclusivamente come `AGRARIO` o `IMPIANTI`; `scope` non classifica piu le squadre e TETI non produce anagrafiche;
- membership, supervisor e Giornaliere correlano le persone esclusivamente tramite `gaia_user_id`; gli identificativi Presenze restano descrittivi e le relazioni mancanti o incoerenti falliscono chiuse;
- le pending action `propose_team_create`, `propose_team_change`, `propose_team_membership` e `propose_team_supervisor` risolvono autore e persone dal solo `gaia_user_id` e applicano replace idempotenti;
- aggiunto un manifest operativo esplicito e transazionale per valorizzare area operatore e relazione `presenze_collaborator_id -> gaia_user_id`, senza campi nome, username, email o matricola;
- migrazione isolata verificata su PostgreSQL/PostGIS reale con upgrade, backfill area squadra, check/unique constraint, rifiuto del valore `TETI` e downgrade;
- coverage backend `100%` statement/branch sui servizi sync, payload, pending action, manifest, mapping e script; `100%` anche su router, modelli e schema Presenze nelle suite aggregate;
- frontend squadra: `158` test passati, typecheck verde e coverage `100%` statement/branch/function/line; GATE gateway: typecheck, lint e `40` test repository passati;
- quality ratchet contro merge-base `729870fb` passato con `findings: []`; la rigenerazione baseline globale e `baseline-verify` restano bloccati da regressioni legacy non appartenenti alla change e non sono stati forzati;
- Graphify aggiornato per Presenze, backend, frontend, documentazione Presenze e code map GATE.

### Promemoria WhatsApp timbrature incomplete - 2026-09-15

- nuovo job `presenze_whatsapp_punch_reminders` nel `platform-scheduler`: il watcher e registrato ogni minuto e applica provider e cron letti dalla configurazione PostgreSQL; seleziona uscite/ingressi mancanti e doppi ingressi delle giornate chiuse, esclude validate e assenze giustificate, risolve la persona solo via `application_user_id` e il telefono da `operator_profile.phone`;
- invio tramite gateway WAHA self-hosted (canale non ufficiale, profilo compose `whatsapp`) con pause casuali, tetto per esecuzione, fascia oraria feriale, verifica numero e stop su sessione caduta; ack e opt-out STOP via webhook firmato HMAC `/presenze/whatsapp/webhook`;
- nuove tabelle `presenze_whatsapp_messages`, `presenze_whatsapp_notified_days`, `presenze_whatsapp_opt_outs` (migration `20260915_1200` verificata su PostgreSQL 16 usa e getta: upgrade, vincolo di unicita e downgrade); le giornate si registrano come notificate solo con esito definitivo, il resto viene ricalcolato sui dati live;
- coverage `100%` statement/branch sui file nuovi e modificati; style ratchet e complexity ratchet contro `HEAD` senza findings; suite `test_presenze_*`, `test_gate_mobile*` e platform scheduler verdi;
- documentazione: `PRESENZE_PROMEMORIA_WHATSAPP_TIMBRATURE.md`; resta da completare l'attivazione (numero dedicato, QR, periodo `dry_run`).
- dashboard amministrativa `/presenze/whatsapp` con stato provider/sessione,
  prossima esecuzione, anteprima read-only, storico paginato per utente con
  consegna/lettura/errori, gestione STOP, correzione di
  `operator_profile.phone` e riconciliazione documentata degli esiti incerti;
- pagina e nuove API riservate ad `admin` e `super_admin`, senza comando di
  invio immediato; provider ancora spento;
- test dedicati backend e frontend al 100% statement e branch sui nuovi
  runtime e sulla navigazione toccata.
- configurazione runtime persistita dalla modal `/presenze/whatsapp` e
  accessibile esclusivamente ai `super_admin`; API key e HMAC cifrate con
  `CREDENTIAL_MASTER_KEY`, mai restituite in chiaro. Migration
  `20260915_1400`; provider, cron e limiti diventano effettivi entro un minuto
  senza restart. Bootstrap del container e QR restano fuori dalla web app per
  non esporre accessi infrastrutturali.
- WAHA entra nello stack standard con `restart: unless-stopped`; il deploy genera
  automaticamente i tre segreti bootstrap mancanti e verifica che l'API anonima
  sia negata. Il container attivo non abilita il provider né produce invii.
- dal `2026-09-16`, nelle viste `/presenze/giornaliere` e
  `/presenze/anomalie`, il dettaglio di una giornata passata non validata con
  ingresso/uscita incompleta mostra un avviso contestuale e il collegamento alla
  gestione WhatsApp. L'avviso e informativo: l'invio avviene solo se la giornata
  rientra nella selezione backend, il provider e attivo, l'utente e collegato e
  il telefono e valido. Il nuovo componente condiviso e coperto al `100%`
  statement/branch/function/line; le suite delle due pagine restano verdi senza
  introdurre esclusioni per il debito di coverage legacy della pagina anomalie.
- gestione nativa della sessione WAHA nella dashboard GAIA, visibile solo ai
  `super_admin`: stato, creazione/avvio, QR con polling e logout sono disponibili
  in una modal senza esporre dashboard, password o API key WAHA al browser.
  L'associazione del telefono resta separata dall'abilitazione del provider.

### Recupero sessioni WhatsApp fallite - 2026-09-16

- corretto `Avvia e genera QR`: il backend usa il restart WAHA solo per
  `FAILED`, evitando il no-op "sessione gia in esecuzione" dopo
  `QR refs attempts ended`; creazione e avvio degli altri stati invariati;
- test di regressione per stati, normalizzazione, sessione non predefinita e
  propagazione degli errori senza retry; servizio `whatsapp_session.py` al
  100% su 77 statement e 14 branch, suite WhatsApp di 47 test verde;
- lint backend e ratchet contro `origin/main@16006b3a` verdi; `start` passa
  da cyc/cog `2/1` a `3/3`, LOC `9 -> 11`, senza nuove violation.
  La baseline globale resta invariata: sincronizzazione respinta per debito
  esterno al fix e verifica di riproducibilita negativa;
- rilascio mirato del backend sul CED con backup del sorgente e immagine
  `gaia-backend:before-whatsapp-session-recovery-20260916`; 13 test della
  sessione verdi anche nell'immagine Python 3.11, coverage 100%; verifica live
  `FAILED -> STARTING -> SCAN_QR_CODE`, QR disponibile, health OK e `dry_run`;
- runbook aggiornato in `PRESENZE_PROMEMORIA_WHATSAPP_TIMBRATURE.md`.

### Capi operai con sabati individuali alternati - 2026-09-16

- la ricorrenza individuale `alternating_weeks` ogni 14 giorni prevale sul
  calendario mensile del gruppo operaio in giornaliere, anomalie, export e
  snapshot GATE; il sabato assegnato usa il teorico previsto, quello fuori turno
  ha teorico zero e le timbrature complete diventano straordinario;
- i template produzione `OPE_CAPI_A_20260912` e `OPE_CAPI_B_20260919` risultano
  presenti su PostgreSQL con due assegnazioni e dodici regole ciascuno; nessuna
  migration o modifica del mapping identita e necessaria;
- suite mirata: 302 test, coverage per-file al 100% su 486 statement e 168 rami;
  regressione `test_presenze_*`/`test_gate_mobile*`, test PostgreSQL, Ruff,
  compilazione e complexity ratchet passano;
- documentazione operativa: `CAPI_OPERAI_SABATI_ALTERNATI.md`; l'overlay iniziale
  viene sostituito dal codice versionato e dal deploy standard.

### Ottimizzazione caricamento matrice giornaliere - 2026-09-21

- eliminato l'N+1 nel calcolo della copertura dei sabati per gli operai
  Catasto/Magazzino: giornaliere e timbrature dell'intervallo vengono caricate
  con due query bulk indipendentemente dal numero di collaboratori e mesi;
- invariati endpoint, payload, filtri di visibilita, classificazione giornaliera
  e regole per sabati lavorati, ferie e permessi giustificati;
- aggiunto un test di regressione con due collaboratori su mesi distinti che
  vincola il caricamento a due result set e verifica entrambi i conteggi;
- suite `backend/tests/test_presenze*.py` verde; coverage del file runtime
  `router/helpers/daily_records.py` al `100%` statement e branch;
- quality ratchet senza findings; `_build_catasto_saturday_coverage_counts`
  passa da complessita cognitiva `47` a `29` e ciclomatica `26` a `24`, con
  LOC del file invariata.

### Snapshot mensile dashboard Presenze - 2026-09-22

- introdotto `GET /presenze/dashboard`, che restituisce in un unico payload KPI,
  cinque casi prioritari, collaboratori recenti, storico sync e metadati cache;
- la dashboard `/presenze` richiede soltanto il mese corrente e non scarica piu
  fino a 5.000 giornaliere ne l'intera anagrafica collaboratori al primo render;
- la proiezione globale e persistita in `presenze_dashboard_snapshots` e viene
  pubblicata dal worker soltanto quando la sync INAZ termina senza errori e con
  `failed_collaborators = 0`; una sync fallita mantiene disponibile l'ultimo
  snapshot valido, marcato stale rispetto al job piu recente;
- mapping collaboratori e PATCH manuali delle giornaliere invalidano gli
  snapshot nella stessa transazione della modifica, evitando KPI non coerenti;
- gli utenti con visibilita limitata non leggono mai lo snapshot globale: il
  backend costruisce live la stessa proiezione applicando i filtri di accesso;
- `GET /presenze/dashboard/summary` resta compatibile per i client legacy;
- copertura backend e frontend del perimetro runtime modificato al `100%` su
  statement, branch, funzioni e righe; quality ratchet senza findings.

## Gap aperti

### Soglia MPE a cinque ore con avviso non bloccante - 2026-09-09

- la soglia standard MPE/straordinario per le giornaliere operaie passa da 180 a 300 minuti sui due profili standard, senza modificare regole custom;
- fino a 300 minuti il solo extra non genera anomalie; oltre 300 minuti GAIA usa `in_analysis` e GATE mostra `Da verificare` con severity `warning`;
- minuti mancanti e altre cause realmente bloccanti restano `blocking` e continuano a produrre `Correggere subito`;
- il payload verso GATE include l'MPE operativa calcolata dalle timbrature anche quando l'extra importato e assente, coprendo il caso 27/08/2026 con timbrature 05:30-17:00 e 270 minuti MPE.

### Dettaglio permessi nelle anomalie GATE - 2026-09-09

- il calcolo dei minuti mancanti resta invariato: il caso URRU ENRICO del 13/08/2026 mantiene i 30 minuti residui da verificare;
- lo snapshot giornaliere espone tipo, descrizione, stato e autorizzatore della richiesta, oltre ai minuti giustificati e di assenza;
- GATE puo quindi mostrare il permesso ordinario e la sua durata accanto all'anomalia, evitando il messaggio fuorviante `Nessuna richiesta registrata`.

- UI frontend ancora essenziale:
  - cartellino mensile a matrice disponibile su `/presenze/giornaliere`, ma manca ancora un calendario per singolo collaboratore nel dettaglio;
  - niente preview differenziale/import duplicati avanzata;
  - niente selector template assistito lato filesystem;
- il profilo contrattuale e dedotto dai codici orario Inaz quando non e dichiarato in GAIA (vedi la sezione del 2026-09-04); resta senza fonte per chi non ha nemmeno un codice orario riconosciuto, e i minuti standard per prefisso sono una tabella nel codice, non un dato HR;
- la banca ore e oggi modellata come workflow HR su snapshot/eventi importati `Banca ore*` + rettifiche manuali approvabili:
  - non e ancora stato implementato il contatore storico esterno usato da Carlo per la liquidazione;
  - restano da chiarire le eventuali regole CCNL aggiuntive su maturazione/decadenza oltre ai semplici vincoli di saldo e approvazione;
- la UI dedicata per festivita e recuperi HR e ora presente; restano ancora migliorabili export/report e viste operative avanzate;
- `Trasferte` sono ora esportate se presenti nel record GAIA (`trasferta_minutes`); resta ancora aperta l'estrazione affidabile automatica dal portale Inaz quando il dato non arriva gia strutturato nel payload;
- il tracciato HR legacy di export ha una sola cella giornaliera per `N. ORE TRASFERTA / COMUNE MONTANO (X)`: per questo in export `trasferta_montano` ha priorita sul numero ore, mentre in GAIA i due dati restano distinti;
- `Reperibilita` e oggi strutturata in GAIA (`hours/days/shifts`) e visibile nella preview export, ma il template HR legacy continua ad accettare solo il flag `X`;
- per i dipendenti assenti sia nello storico `Archivio2` sia nel foglio `Operai` del template HR, restano ancora non determinabili automaticamente i metadati anagrafici tecnici (`mansione`, `inquadramento`, testo periodo);
- questi metadati mancanti sono quindi **ancora da implementare** tramite una fonte esterna affidabile (altro archivio GAIA, estensione dello scraper Inaz, oppure tabella manuale di completamento gestita in GAIA);
- sync live ancora minimale:
  - nessuna policy di retry automatica schedulata;
  - nessuna orchestrazione multi-worker;
- la persistenza progressiva e stata introdotta, ma va ancora consolidata con:
  - piu test specifici di resume dopo crash/restart;
  - eventuale tabella dedicata `sync job items` se servira audit e retry per singolo collaboratore;
- resta solo un warning non bloccante nei test export `openpyxl/zipfile`;
- test end-to-end con credenziali reali e run live su mese completo ancora da consolidare come procedura operativa.

## Prossimi passi consigliati

1. consolidare il resume post-crash con test live e recovery automatica dei job parziali;
2. calendario mensile dedicato nel dettaglio collaboratore;
3. export/report HR recuperi;
4. preview differenziale e duplicate handling piu ricco lato giornaliere;
5. run end-to-end documentata su credenziale reale e validazione `.xlsm` su mese completo.


## Verifica finale refresh GATE del collaboratore — 2026-10-01

- [x] Controlli di import completo/checkpoint e identità canonica consolidati.
- [x] Backend: 100% righe e branch dei cinque file coinvolti, retry senza ack anticipato verificato.
- [x] Serializer mensile riusato; servizi di dominio mantenuti in `backend/app/modules/presenze/services/`.
- [x] Test console, API e rollback PostgreSQL GATE eseguiti.
- [x] Riesame GAIA: 136 test passati, sei runtime al 100% statement/branch,
  style ratchet e complexity ratchet contro `origin/main` passati.
- [ ] Quality gate cross-repository: residui del checkout GATE non inclusi
  nella verifica e nel commit GAIA.
- [ ] Collaudo produttivo e rilascio coordinato.

Stato implementato: [GATE_COLLABORATOR_REFRESH.md](GATE_COLLABORATOR_REFRESH.md).
Evidenze e limiti: `GaTe-mobile/docs/PRESENZE_COLLABORATOR_SYNC_FINAL_REPORT.md`.


## Buoni manuali e operazioni INAZ — 2026-10-01

Implementati buono per collaboratore/data con audit e conteggio unico,
conteggi individuali/XLSM GAIA e GATE, comando per la pipeline INAZ esistente,
lock condiviso con scheduler, invalidazione degli snapshot e normalizzazione
sindacale KEvento. Nessuna nuova infrastruttura o attributo turnista permanente.
Analisi preliminare, migration, inventario e report finale nel
[documento di implementazione](IMPLEMENTATION_PRESENZE_COLLABORATORI_GIORNALIERE.md#buoni-pasto-manuali-sync-operativa-e-permessi-sindacali--2026-10-01).

Intervento circoscritto sui blocchi autorizzato dopo il primo report: recupero
baseline da runtime committed pulito in commit separati, ratchet feature passato
in GAIA/GATE e baseline finali riproducibili, senza assorbire regressioni.
Copertura per-file backend (17 runtime) e frontend modificato al 100%.
Backend 985 casi verificati, compresi i 10 PostgreSQL rieseguiti con URL dedicati;
frontend 215 pertinenti, 18 smoke e 3 E2E passati. Typecheck, lint e build pulita
passati. Suite frontend completa: 2881 passati e una failure preesistente
Ruolo/Solleciti riprodotta anche sul checkout precedente, esclusa dall'intervento.
Esito dettagliato XLSM GATE nel report finale. Graphify codice e docs aggiornati,
con chunk semantici completati senza warning. Nessun push/deploy o sync INAZ live.

## Buono pasto dalla console GATE — 2026-10-01

- [x] Contratto, applicazione condivisa LAN/outbound, lock e audit idempotente.
- [x] 237 test; coverage statement/branch 100% sui runtime modificati; Ruff e ratchet.
- [ ] Deploy coordinato dopo backup/migration; collaudo reale.

Dettagli: [GATE_MEAL_VOUCHER_ENTRY.md](GATE_MEAL_VOUCHER_ENTRY.md).


### Rilascio buoni pasto GATE/GAIA — 2026-10-01

- [x] Gate CI completo contro `f687c213`, baseline riproducibile e stile passati.
- [x] Copertura statement/branch 100% dei runtime del contratto e della chiusura ratchet.
- [x] Backup mirato della tabella modificata verificato, migration `20261001_1400` applicata.
- [x] Backend e sync rilasciati con `meal-voucher-ffa557fe`, healthy; checkout/hotfix e altri servizi preservati.
- [x] GATE VPS `105d9a5`, pulsante presente, auth 401, snapshot/settembre e record rappresentativo coerenti.
- [x] Outbound post-deploy riuscito alle 14:55:30 UTC; Graphify codice e documenti aggiornati.
- [ ] Collaudo operativo su una persona/giornata reale.

Dettagli, backup, override operativo e matrice test: `GATE_MEAL_VOUCHER_ENTRY.md`.


## Correzione slice successiva

Il 2026-10-05 sono state rimosse le19regressioni del ciclo, senza cambiare
baseline/soglie. Risultati e stato corrente: [report slice](TURNISTI_COMPLEXITY_SLICES_2026-10-05.md).
Gli esiti precedenti restano storici; il gate globale include lavoro Wiki unrelated.


## Riconciliazione query INAZ ↔ scraper — 2026-12-09

- [x] Cataloghi `orari.sql` e `causali.sql`; comando `inaz_hr_reconciliation --month`.
- [x] Report privato: identità, giornate, stato, orario, causale → campo minuti.
- [x] Test SQLite e servizio ComSql simulato; coverage statement/branch 100% sui moduli toccati.
- [x] Policy con `pr_orari`, overlay `gaia-ricon-presenze-worker:d23ef506`, ottobre riconciliato il 2026-12-09.
- [ ] Verifica sul cartellino e tabella causale → campo approvata.

Dettagli: [INAZ_RICONCILIAZIONE_OTTOBRE_2026.md](INAZ_RICONCILIAZIONE_OTTOBRE_2026.md).
