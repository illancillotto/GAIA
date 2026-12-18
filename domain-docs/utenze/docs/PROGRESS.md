# Progress

## 2026-12-17 — Elenco contribuenti

`/utenze/subjects` mostra l'elenco dei contribuenti in una pagina propria, la seconda voce
del menu Utenze. Prima rimandava a una scheda di Import dati, che resta disponibile con
`/utenze/import#utenze-soggetti`. In entrambe ricerca ed elenco precedono il caricamento CSV;
il riepilogo dell'import sta in `utenze-csv-import-report.tsx`.
Anomalie visure e Config. ANPR stanno in Amministrazione, visibile agli amministratori.

## 2026-11-23 — Verifica della scheda soggetto

La pagina `/utenze/[id]` gestisce il form persona/azienda, la visura e
l’anteprima. La riga documento condivide le opzioni del tipo con il modulo di
caricamento. La classificazione di lettura è raccolta in
`frontend/src/lib/utenze-document-classification.ts`.

I test della pagina verificano il payload salvato, le priorità degli
identificativi, i comandi sui documenti e il download durante la conversione.
Resta un limite preesistente: se due anteprime si sovrappongono, una risposta
tardiva della prima può mostrare il suo contenuto sotto il nome della seconda.
I casi riproducibili sono nella suite `campaign-utenze-preview-r23`.

Le regole d’uso sono nella sezione 6 di `PRD_anagrafica.md`. Le metriche
prima e dopo il ciclo sono in `docs/code-quality/PROGRESS.md`.

## 2026-10-11 — caratterizzazione comandi documento R32

- 33 nuovi casi sul componente originale: tipo documento con transizioni
  reali fra valori diversi, classificazione contenuto e cancellazione con
  password. Payload/ordine GET/NAS, hydration, feedback, busy, fallimenti
  parziali e route catturata protetti; nessuna modifica funzionale.
- Unica consolidazione test esistente: assertion NAS507 attende Sola lettura
  dopo effetto React, mantenendo tutte le altre verifiche e NAScount3.
  Review statica indipendente e verifier/integration203PASS senza skip/failure.
- Coverage pagina:480/576statement480/610branch118/176funzioni469/536righe,
  incremento+43/+20/+9/+43 sul170 originale. Full-file100 resta FAIL; runtime
  read-only, nessun credito di complessita (DetailContent391/304/1908 invariato).
- Ratchet actualmain55a PASS0; baseline/soglie/esclusioni e main invariati.
  Audit metadata corretti separatamente con failure precedenti preservate,
  nessun test ripetuto per renderlo verde. API mock non certificano backend/
  DB/browser reali. Report INTEGRATION_R32_UTENZE_DOCUMENTS_2026-10-11.md.

## 2026-10-05 — validazione azienda con PIVA parziale

- Helper privato `_parse_partial_company` per PIVA a dieci cifre: ragione
  sociale null/presente, tipo soggetto/confidence e warning di anomalia
  preservati. Raw input, ordine CF/PIVA e rami restanti invariati.
- Target cog/cyc/LOC/nesting 15/12/37/1 -> 8/8/28/1, helper 4/5/13/0:
  `IMPROVED`, cognitive file 18 -> 15. **Zero violation nel file**, eliminati
  entrambi i warning senza trasferimento. Otto callable, branching aggregato
  invariato; cyclomatic 21 -> 22 per base del callable, LOC file 111 -> 113.
- Tre nuove caratterizzazioni sul runtime originale, 37 test prima/dopo;
  full-file 100% (59 statement, 14 branch), zero esclusioni e 8865 input
  identici al commit `9bc764e2`. Ratchet mirato/Ruff/formatter/lint PASS;
  dieci finding globali Wiki MCP esterni, nessuno nel parser. Baseline invariata.

## 2026-10-05 — validazione azienda con PIVA completa

- Helper privato `_parse_complete_company` per ragione sociale presente/mancante
  con PIVA a 11 cifre. Raw input, normalizzazione, payload, review/confidence
  e warning freschi invariati; precedenza CF e ramo PIVA parziale preservati.
- Target cog/cyc/LOC/nesting 17/13/54/2 -> 15/12/37/1; helper 1/2/21/1,
  nessuna violation. Cognitive file 19 -> 18 (`IMPROVED`), sette callable,
  branching aggregato invariato; cyclomatic 20 -> 21 per base del callable,
  LOC file 107 -> 111. Warning LOC eliminato: due warning residui, zero error.
- Nove nuove caratterizzazioni sul runtime originale, 34 test prima/dopo;
  full-file 100% (57 statement, 14 branch), zero esclusioni e 8865 input
  identici al commit `40851bbf`. Ratchet mirato/Ruff/lint PASS; dieci finding
  Wiki MCP esterni nel ratchet globale, nessuno nel parser. Baseline invariata.

## 2026-10-05 — validazione persona separata dal dispatch

- Il helper privato `_parse_person` gestisce nome completo/incompleto con CF;
  il dispatch conserva precedenza CF/PIVA, raw input e token normalizzati.
  Payload, review, confidence, warning e liste fresche invariati.
- `parse_folder_name` cog/cyc/LOC 19/14/74 -> 17/13/54; helper 1/2/22.
  Cognitive file 20 -> 19 (`IMPROVED`); sei callable, branching aggregato
  invariato, cyclomatic totale 19 -> 20 per base del nuovo callable.
  LOC file 105 -> 107; zero error e tre warning invariati.
- 25 test prima/dopo; coverage full-file 100% (55 statement, 14 branch),
  zero esclusioni e 8865 casi identici al runtime `a2a66269`. Ratchet mirato
  e Ruff PASS; baseline invariata. Lint globale bloccato dal formatter
  del test concorrente Capacitas, fuori perimetro e non modificato.

## 2026-10-05 — risultato persona senza stato derivato

- Il percorso persona completa valorizza direttamente review False,
  confidence 0.98 e warning vuoti, senza alias locali delle costanti.
  Lista fresca e mutabile per ciascun risultato; snapshot review preservato.
- LOC `parse_folder_name` 76 -> 74, file 107 -> 105; cognitive 19 e
  cyclomatic 14 invariati. `IMPROVED` limitato a LOC/stato, zero error
  e tre warning invariati, nessun helper o debito trasferito.
- 25 test prima/dopo, full-file 100% (53 statement, 14 branch), 8865 casi
  equivalenti; ratchet mirato/Ruff PASS, baseline e configurazioni invariati.

## 2026-10-05 — guardia input vuoto senza controllo duplicato

- Stringa normalizzata vuota implica token vuoti; il controllo `not tokens`
  conserva anche i casi di soli separatori. Rimossa la condizione duplicata,
  payload `empty_folder_name` e tutti gli altri rami invariati.
- `parse_folder_name`: cognitive 22 -> 19, cyclomatic 16 -> 14, LOC 76
  invariate; zero error-level e tre warning residui. Nessun nuovo callable.
- 24 test, coverage full-file 100% (55 statement, 14 branch), 8865 casi
  differenziali identici; ratchet mirato/Ruff PASS, baseline invariata.

## 2026-10-05 — nomi persona dai token normalizzati

- Cognome/nome usano direttamente i token trimmed, senza underscore e non
  vuoti; rimosse normalizzazioni duplicate e fallback null impossibili nel
  solo percorso persona completa. Rami incompleti/azienda/unknown invariati.
- `parse_folder_name`: cognitive 28 -> 22, cyclomatic 20 -> 16, LOC 76
  invariate. Un errore cognitivo diventa warning; resta un errore legacy.
- 24 test verdi prima/dopo, coverage full-file 100% (55 statement, 14 branch),
  8865 input differenziali identici. Contratti/warning/confidence preservati;
  ratchet mirato e Ruff PASS, nessuna esclusione o baseline update.

## 2026-10-05 — parser cartelle, guardia irraggiungibile

- Rimossa la guardia `missing_nome` nel percorso persona completa: i token
  normalizzati sono non vuoti e almeno tre, quindi il nome intermedio non
  puo essere vuoto. Gli input senza nome restano `person_name_incomplete`.
- Contratti `ParseResult`, warning, confidence e classificazione invariati
  per input stringa conformi; 22 test e 5655 casi differenziali identici.
- `parse_folder_name`: cognitive 30 -> 28, cyclomatic 21 -> 20,
  LOC 79 -> 76; nessun helper o debito trasferito. Coverage full-file 100%
  (55 statement, 14 branch), zero esclusioni; ratchet mirato e Ruff PASS.
- Esito `IMPROVED`, tre violation legacy residue. Nessuna modifica
  a import NAS, persistenza, API, schema o baseline; prossimo hotspot separato.

## Stato Modulo

- milestone corrente: `Milestone 8 — Search, Export e Correlazioni`
- stato: `completed`

## Completato

- aggiunto flag `module_anagrafica` al modello `ApplicationUser`
- aggiornati `enabled_modules`, schemi auth/users, repository e bootstrap admin
- aggiunte section key `anagrafica.*` al bootstrap sezioni
- registrato il router modulo in `backend/app/api/router.py`
- introdotta surface minima backend `GET /anagrafica`
- aggiunta pagina frontend `frontend/src/app/anagrafica/page.tsx`
- aggiornata la navigazione globale: home, platform sidebar, module sidebar
- aggiornata la UI di amministrazione utenti GAIA per assegnare il modulo
- aggiornati i test backend principali toccati dalla modifica
- introdotti i modelli ORM `ana_*` del dominio Anagrafica
- aggiunta la migration `20260327_0018_anagrafica_mvp_backend.py`
- registrati i modelli Anagrafica nel bootstrap metadata del backend
- implementati parser cartelle NAS e classificatore documenti pattern-based
- aggiunti test dedicati per modelli, migration, parser e classificazione
- aggiunto connettore preview import NAS riusando il canale SSH/config condiviso del backend
- introdotto endpoint `POST /anagrafica/import/preview` con payload e warning/errori strutturati
- gestita preview read-only per lettera con rilevamento sottocartelle e file non PDF
- aggiunti test service/API con fake connector NAS senza dipendenza da host reale
- introdotto `POST /anagrafica/import/run` con persistenza soggetti, documenti, job e audit log
- implementata idempotenza di import su `nas_folder_path` e `nas_path`
- aggiunti endpoint minimi `GET /anagrafica/import/jobs` e `GET /anagrafica/import/jobs/{id}`
- aggiunti test service/API su re-import senza duplicati e tracking job
- introdotti endpoint CRUD backend per soggetti e documenti
- introdotte lista soggetti con paginazione, filtri e ricerca testuale iniziale
- introdotti endpoint statistiche aggregate e ricerca unificata del dominio
- estesi i test API per create/read/update/deactivate, document patch/delete, search e stats
- frontend Anagrafica collegato alle API reali del backend tramite `frontend/src/lib/api.ts`
- introdotte dashboard modulo, lista soggetti, dettaglio soggetto e wizard import
- aggiornata la navigazione modulo con voci `Dashboard`, `Import dati` (registro Soggetti raggiungibile dalla pagina Import · tab o deeplink `#utenze-soggetti`, creazione utente dalla dashboard)
- pagina `/utenze/import`: layout a tre sezioni (`Anagrafica Excel` · `Archivio NAS` · `Soggetti`); la sezione Soggetti include registro ricercabile, import CSV fisiche, export e creazione utente tramite modal condivisa con la dashboard; la route storica `/utenze/subjects` reindirizza al centro import; dentro Archivio NAS sono inclusi preview/snapshot/aggiornamento massivo/reset, storico REGISTRY con azioni e pannello «Job e storico NAS» (dettaglio job + lista snapshot); hero KPI e pannelli `rounded-[28px]` come workspace elaborazioni
- modulo Ruolo / dettaglio avviso: link soggetto GAIA aggiornati a `/utenze/{subject_id}` (pagina dettaglio soggetto)
- creazione soggetto (`POST /utenze/subjects`): `nas_folder_path` calcolato automaticamente come `{UTENZE_NAS_ARCHIVE_ROOT|ANAGRAFICA_NAS_ARCHIVE_ROOT}/{lettera}/{source_name_raw}` (modulo validazione); campo inviato dal client ignorato; modal senza input manuale; logica condivisa in `backend/app/modules/utenze/services/nas_path_service.py`
- interrogazione ANPR in creazione PF: `POST /utenze/anpr/preview-lookup` (`{ codice_fiscale }`) esegue C030 (+ C004 se id acquisito) senza soggetto in DB; accesso solo `reviewer|admin|super_admin`; stessa gestione errori configurazione PDND della sync soggetto; la modale nuovo utente espone solo «Recupera dati» e non chiede `anpr_id` manuale
- modale dashboard «Nuovo utente»: dialog viewport-safe (`max-h`/`dvh`, overlay scrollabile, contenuto a griglia con area centrale `minmax(0,1fr)` e scroll interno così intestazione/azioni restano raggiungibili)
- `NavItem`: supporto `href` con hash `#...` per stato attivo e prop opzionale `inactiveWhenHash` (pathname match ma hash diverso ⇒ non evidenziata)
- `POST /utenze/import/run-from-subjects`: creazione job REGISTRY in stato `pending` e presa in carico dal worker esterno `modules/elaborazioni/worker/worker.py`; il job non dipende piu dalla sessione web di GAIA e, in caso di restart del worker, le righe `processing` vengono riportate a `pending` per il recupero automatico. `POST /utenze/import/jobs/{id}/resume-registry` rimette in coda i soggetti mancanti sul worker; progresso osservabile via `GET /utenze/import/jobs/{id}`. Il frontend mantiene banner/polling anche in stato `pending`; `_refresh_import_job_status` persiste `created_documents` / `updated_documents` aggregati in `log_json`; restano disponibili `POST /utenze/import/jobs/{id}/abort-registry` e `DELETE /utenze/import/jobs/{id}` (solo REGISTRY, owner o super_admin)
- `elaborazioni-worker-runtime` accoda automaticamente un solo sweep REGISTRY giornaliero dopo le `22:00 Europe/Rome` (configurabile con `UTENZE_NAS_AUTO_IMPORT_TIME` e `UTENZE_NAS_AUTO_IMPORT_TIMEZONE`) quando non esiste gia un job `pending`/`running`. Gli sweep automatici registrano solo i nuovi `nas_path`, senza riscrivere documenti gia noti o produrre audit vuoti; l'attore audit resta nullo e il trigger `worker_schedule` e tracciato nel job. Vista rapida e pagina dettaglio soggetto espongono inoltre l'azione immediata `Aggiorna documenti`, limitata alla cartella NAS del soggetto.
- aggiornati i tipi frontend per stats, soggetti, documenti, preview import e job
- verifica TypeScript frontend completata con `tsc --noEmit`
- introdotto export backend/frontend in formato CSV e XLSX con riuso dei filtri correnti
- rafforzata la ricerca server-side per token multipli e match anche sui documenti associati
- introdotta correlazione read-only con Catasto tramite `codice_fiscale` nella scheda soggetto
- estesi i test API backend per export e correlazioni Catasto
- eseguito hardening esteso della piattaforma sui moduli collegati
- corretto `network` per compatibilità schema/model su `hostname_source`
- riallineato il bridge `sync` per mantenere compatibile il punto di monkeypatch dei test
- introdotto staging Bonifica Oristanese `bonifica_user_staging` per i consorziati
- aggiunto sync backend `sync_white_consorziati()` con match su `tax` verso `ana_subjects`
- aggiunti endpoint backend `/utenze/bonifica-staging` per lista, dettaglio, approve, reject e bulk-approve
- preservato lo stato `rejected` sui re-sync Bonifica per evitare riaperture automatiche
- rinominata la UX staging da `approva` a `importa in anagrafica` per rendere esplicito il passaggio verso `ana_subjects`
- tracciata l'origine WhiteCompany sui soggetti importati con `ana_subjects.source_system=whitecompany` e `ana_subjects.source_external_id=<wc_id>`
- introdotta la tabella `ana_person_snapshots` per la storicizzazione interrogabile dei dati persona
- il dettaglio soggetto ora espone `person_snapshots` oltre ad audit log e documenti
- gli update manuali e gli import CSV/XLSX/NAS salvano uno snapshot del profilo persona precedente quando cambiano i dati
- introdotta la persistenza `ana_payment_notices` per gli avvisi di pagamento recuperati da Capacitas `inCASS`
- aggiunto endpoint soggetto `GET /utenze/subjects/{subject_id}/payment-notices` per mostrare avvisi, stati, dettaglio informativo e PDF associati
- aggiunto workflow `Elaborazioni > Capacitas > inCASS avvisi` con job backend `capacitas_incass_sync_jobs`, recovery worker e monitor frontend dedicato
- il dettaglio soggetto `/utenze/{id}` e la modale soggetto ora mostrano la sezione `inCASS` con residuo, stato avviso, link dettaglio e PDF disponibili
- esteso il workflow `inCASS avvisi` con rubrica recapiti e registro spedizioni: i job possono salvare email/PEC nell'anagrafica, allegare le spedizioni a `ana_payment_notices.raw_detail_json.mailing_list` e scaricare ricevute PEC ObjMan in `ana_documents`/NAS
- validazione live Capacitas inCASS del 2026-07-22 completata sui CF `MDDMGV77A51G113Q` e `FLCBTS63D10D665W`: 38 avvisi sincronizzati, 3 recapiti, 9 spedizioni, 2 ricevute PEC ObjMan scaricate come documenti locali. Il portale richiede paginazione Kendo esplicita (`take/skip/page/pageSize`) sulle griglie rubrica/spedizioni e apertura ObjMan con OTP prima di `get-metadata`; la logica ora gestisce questi vincoli, conserva la PEC come recapito principale persona quando presente e collega i documenti ricevuta solo all'avviso della spedizione corrispondente. Il salvataggio NAS resta condizionato a `ana_subjects.nas_folder_path` valorizzato.
- il dettaglio soggetto Utenze apre in anteprima inline anche i file `.eml` delle ricevute PEC ObjMan salvate in `ana_documents`, mantenendo il download dalla stessa modale.
- la sezione `Documenti associati` del dettaglio soggetto espone una classificazione di lettura derivata, senza modificare il `doc_type` salvato: i documenti vengono ordinati e raggruppati per priorita operativa (`Azioni legali`, `Notifiche e relate`, `Prove invio e PEC`, `Pagamenti e debito`, `Domande utenza irrigua`, `Visure e catasto`, `Pratiche interne`, `Altro da classificare`) usando tipo salvato, filename, estensione e note.
- predisposta la classificazione contenutistica separata dei documenti associati: `ana_documents` conserva campi `content_*` indipendenti dal `doc_type`, `POST /utenze/documents/{id}/content-classification` classifica testo fornito oppure PDF/EML/testo recuperato dal documento, il dettaglio soggetto mostra confronto tra classificazione smart da metadati e classificazione da contenuto. L'MVP resta rule-based e tracciabile; OCR e fallback LLM batch restano step successivi.
- corretta la priorita contenutistica per i documenti DUI: una semplice menzione PEC in intestazione, indirizzo email o clausola privacy non classifica piu il documento come `Prove invio e PEC`; servono indicatori espliciti di ricevuta/accettazione/consegna. Validato sul soggetto P.IVA `00042370957`, ricalcolando 6 PDF `VERIFICA_DUI`/`annull_DUI` da `delivery_proof` a `irrigation_application`.
- il sync documentale da archivio NAS soggetti opera in modalita `nas_link`: registra metadati e path NAS in `ana_documents` senza copiare preventivamente i file in `/data/anagrafica/documents`; il recupero locale resta on-demand al download/preview.
- dettaglio soggetto Utenze: la tab `Avvisi di pagamento` mostra ora lo stato pagamento derivato per ogni avviso (`Pagato`, `Parziale`, `Non pagato`) e il riepilogo in scheda soggetto espone una card `Stato pagamenti` accanto al percorso NAS. Corretto il parsing degli importi inCASS con punto decimale e code decimali lunghe, evitando residui totali gonfiati.
- dettaglio soggetto Utenze: la tab `Avvisi di pagamento` mostra anche i ruoli storicizzati del soggetto e, dentro la card del relativo ruolo, l'evidenza PEC/raccomandata (stato, data e tracking). La raccomandata non viene collegata direttamente all'anagrafica: deriva sempre dall'associazione canonica con `ruolo_avvisi`, evitando duplicazioni e fallback anagrafici.
- 2026-12-14 dettaglio soggetto Utenze: le card dei ruoli nella tab `Avvisi di pagamento` mostrano lo stato di pagamento (`Pagato`, `Pagato in parte`, `Non pagato`, `Pagato in eccedenza`, `Da verificare`) con totale, pagato, residuo e data dell'ultimo pagamento, letti da `GET /ruolo/tributi/avvisi?subject_id=`. Il riepilogo mostra il residuo da pagare e c'e un filtro `Tutti / Da pagare / Pagati`. Senza la sezione `ruolo.tributi.view` la tab resta visibile con lo stato `Pagamento non disponibile`.
- dettaglio soggetto Utenze: aggiunta la tab `Terreni e colture`, alimentata in sola lettura dal modulo Ruolo. Mostra particelle, colture, superfici, comuni/distretto e warning di mapping catastale; la vista GIS carica automaticamente le geometrie presenti nel ruolo all'apertura della tab e mantiene il pulsante solo come ricarica manuale. La sezione usa la dicitura `a ruolo`: non certifica proprieta civilistica aggiornata e non avvia nuove sincronizzazioni.
- dettaglio soggetto Utenze: la vista GIS `Terreni e colture` gestisce anche chiusura/cambio soggetto durante il caricamento GeoJSON, ignorando risposte tardive per evitare aggiornamenti su modal non piu attive.
- dettaglio soggetto Utenze: la card `Visura per soggetto` mostra l'ultima visura Catasto scaricata con data/ora e azione `Visualizza visura`. La richiesta non viene piu bloccata per visure recenti: se l'ultima visura ha meno di 7 giorni appare una conferma esplicita prima di accodare una nuova richiesta SISTER.

## Verifiche Eseguite

- `npx --prefix /home/cbo/CursorProjects/GAIA/frontend tsc --noEmit -p /home/cbo/CursorProjects/GAIA/frontend/tsconfig.json` ✅
- `python -m compileall /home/cbo/CursorProjects/GAIA/backend/app/modules/anagrafica ...` ✅
- `PYTHONPATH=/home/cbo/CursorProjects/GAIA/backend /home/cbo/CursorProjects/GAIA/.venv/bin/pytest /home/cbo/CursorProjects/GAIA/backend/tests/test_anagrafica_*.py -q` ✅ (`28 passed`)
- `PYTHONPATH=/home/cbo/CursorProjects/GAIA/backend /home/cbo/CursorProjects/GAIA/.venv/bin/pytest ... test_auth.py test_permissions_api.py test_user_management.py test_section_permissions.py test_catasto_api.py test_network_api.py test_sync_api.py test_anagrafica_*.py -q` ✅ (`67 passed`, `1 warning`)
- `VITEST_COVERAGE_INCLUDE=src/components/utenze/utenze-payment-notices-section.tsx npm run test:coverage -- --run tests/unit/utenze-payment-notices-section.test.tsx` ✅ (`100%` statements/branches/functions/lines)
- `VITEST_COVERAGE_INCLUDE=src/components/utenze/utenze-terreni-colture-section.tsx npm run test:coverage -- tests/unit/utenze-terreni-colture-section.test.tsx` ✅ (`100%` statements/branches/functions/lines, `8 passed`)
- `VITEST_COVERAGE_INCLUDE=src/lib/utenze-payment-notice-detail.ts npm run test:coverage -- --run tests/unit/utenze-payment-notice-detail.test.ts` ✅ (`100%` statements/branches/functions/lines)
- `VITEST_COVERAGE_INCLUDE=src/lib/utenze-payment-notices-summary.ts npm run test:coverage -- --run tests/unit/utenze-payment-notices-summary.test.ts` ✅ (`100%` statements/branches/functions/lines)
- `npm run test:unit -- tests/unit/utenze-payment-notices-summary.test.ts tests/unit/utenze-payment-notice-detail.test.ts tests/unit/utenze-payment-notices-section.test.tsx tests/unit/ruolo-tributi-page.test.tsx tests/unit/ruolo-tributi-detail-page.test.tsx` ✅ (`31 passed`)
- `npm run test:unit -- tests/unit/document-preview.test.ts` ✅ (`3 passed`)
- `VITEST_COVERAGE_INCLUDE=src/lib/document-preview.ts npm run test:coverage -- --run tests/unit/document-preview.test.ts` ✅ (`100%` statements/branches/functions/lines)
- `cd backend && PYTHONPATH=/home/cbo/CursorProjects/GAIA/backend ../.venv/bin/pytest tests/test_anagrafica_*.py tests/test_utenze_content_classification_service.py -q` ✅ (`76 passed`)
- `cd backend && PYTHONPATH=/home/cbo/CursorProjects/GAIA/backend ../.venv/bin/coverage run --source=app.modules.utenze.services.content_classification_service -m pytest tests/test_utenze_content_classification_service.py -q && ../.venv/bin/coverage report -m --fail-under=100` ✅ (`100%`)
- `npm --prefix /home/cbo/CursorProjects/GAIA/frontend run test:unit -- tests/unit/api-request.test.ts` ✅ (`2 passed`)
- `npm --prefix /home/cbo/CursorProjects/GAIA/frontend test` ✅ (`18 passed`)
- `npm run typecheck` ✅
- `backend/.venv/bin/python -m pytest backend/tests/ruolo/test_api.py -q` ✅ (`23 passed`)
- `backend/.venv/bin/coverage run --source=app.modules.ruolo.services.subject_land_crops -m pytest backend/tests/ruolo/test_api.py -q && backend/.venv/bin/coverage report -m --fail-under=100` ✅ (`100%`)
- `cd frontend && npm run test:unit -- tests/unit/utenze-terreni-colture-section.test.tsx tests/unit/ruolo-api-client.test.ts` ✅ (`13 passed`)
- `cd frontend && VITEST_COVERAGE_INCLUDE=src/components/utenze/utenze-terreni-colture-section.tsx,src/lib/ruolo-api.ts npm run test:coverage -- --run tests/unit/utenze-terreni-colture-section.test.tsx tests/unit/ruolo-api-client.test.ts` ✅ (`100% statements/branches/functions/lines`)
- `cd frontend && npm run test:unit -- tests/unit/utenze-subject-visura-card.test.tsx` ✅ (`7 passed`)
- `cd frontend && VITEST_COVERAGE_INCLUDE=src/components/utenze/utenze-subject-visura-card.tsx npm run test:coverage -- --run tests/unit/utenze-subject-visura-card.test.tsx` ✅ (`100% statements/branches/functions/lines`)
- `cd frontend && npm run typecheck` ✅
- `make graphify-frontend`, `make graphify-utenze-code`, `make graphify-utenze-docs` ✅
- visibilita raccomandate su dettaglio soggetto: backend route coverage `100%` (`129/129` statement, `14/14` branch); frontend coverage `100%` (`389/389` statement, `402/402` branch, `85/85` funzioni, `305/305` linee); suite frontend mirata `33 passed`; TypeScript ✅
- creato virtualenv locale `.venv` per eseguire test backend senza toccare il Python di sistema
- corretto il service di import NAS:
  - quoting stabile dei path nei comandi `find`
  - separazione tra warning tecnici e casi che richiedono davvero `requires_review`
- `next build` non eseguibile in modo affidabile nel workspace corrente: `.next/` posseduta da `root`

## Prossimo Step

- backend MVP e frontend operativo del modulo Anagrafica completati fino alla milestone 8
- hardening backend del dominio completato sui test dedicati
- prossimo passo utile: test integrati più ampi, prova NAS reale e rifinitura UX sui flussi operativi
