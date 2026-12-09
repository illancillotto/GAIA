# Report di collaudo iniziale — 2026-11-03

## Anteprima della coda e composizione in deroga

| Comportamento | Verifica |
| --- | --- |
| Monitor riservato agli amministratori, coda vuota, spedizione con avviso e destinatario, operazioni di casella senza messaggio, passaggio a processing | `backend/tests/communications/test_queue_monitor.py` |
| Totali completi oltre il limite di 50 righe e ordine deterministico per data e ID | `backend/tests/communications/test_queue_monitor.py` |
| Conteggi distinti, orario italiano, apertura del dettaglio, aggiornamento e coda svuotata | `frontend/tests/unit/communications/admin.test.tsx` |
| Apertura da tastiera del monitor a larghezza desktop e mobile, tipi di operazione, aggiornamento senza comandi sulla coda | `frontend/tests/e2e/communications-queue-preview.spec.ts` |
| Posizione del riquadro degli avvisi prima dell'account, conferma obbligatoria, blocco del destinatario discordante e creazione bozza con revisione | `frontend/tests/e2e/communications.spec.ts` |

## Ciclo avvisi 2021 del 30 novembre 2026

| Comportamento | Verifica |
| --- | --- |
| Ricerca con gestione STEP e più posizioni | `test_candidate_states.py` verifica filtri prima della paginazione, etichetta e revoca. `workspace.test.tsx` verifica vista iniziale, Tutti, Solo STEP e ritorno alla prima pagina su entrambi i canali. |
| Copie del PDF dopo la raccomandata | `test_source_validation.py` verifica sia la spedizione Poste sia il tentativo riconciliato, la protezione del PDF, l’invio sui due canali e il blocco di un nuovo invio sul medesimo canale. |
| Prenotazioni e migrazione | `test_postgres.py` esercita vincoli e trigger in PostgreSQL, concorrenza con Poste e fra PEC/email (senza precedente spedizione, con spedizione Poste o con tentativo registrato), rifiuto del downgrade incompatibile e ripristino dello schema precedente quando utilizzabile. |
| Lettura del messaggio e bozza | Le prove in Chromium su desktop (1440 px) e mobile (390 px) verificano l’anteprima aperta a tutta larghezza, la lettura di testo e link, la chiusura per consultare il PDF e la creazione della bozza con il digest del PDF visualizzato. Il flusso di revisione e approvazione è verificato anche a 1920 px. Le API di PEC ed email sono simulate. |
| Facsimili | I test in `deploy/communications/trial/tests/` verificano attribuzione dell’operatore, generazione, ripetizione della richiesta, rollback, vincoli su bozza e allegati, instradamento al job e controlli del worker email con trasporti simulati. |
| Consegna e ricevute | La suite Communications esercita SMTP/IMAP simulati, persistenza del MIME e correlazione delle ricevute. Gli esiti del test automatico riguardano il comportamento dell’applicativo. |

### Esito sul checkout finale

| Perimetro | Risultato | Coverage dei file runtime modificati |
| --- | --- | --- |
| Backend Communications, Registro, STEP e prenotazioni Poste | 435 test superati, inclusi i casi PostgreSQL su schemi temporanei | 100% in ciascuno dei dieci moduli Python e nella migrazione, 911 statement e 206 branch |
| Frontend ordinario | 114 test Communications, 18 smoke e 29 casi Chromium superati | 100% nei singoli otto componenti/hook modificati (223 statement, 163 branch, 103 funzioni e 154 righe) |
| API e worker dei facsimili | 42 test superati con configurazione PEC e 42 con configurazione email | 100% in ciascuno dei cinque moduli Python, 287 statement e 60 branch |
| Pagine dei facsimili | 6 test superati | 100% di statement, branch, funzioni e righe nei quattro file UI |

La prova di scrittura interrotta produce un PDF parziale nella directory temporanea e verifica la rimozione del file e il rollback. Le prove di prenotazione usano transazioni PostgreSQL distinte. L’interfaccia TypeScript dei candidati è verificata con il typecheck. La configurazione Nginx è stata validata sul CED, con HTTP 200 sulle quattro pagine e HTTP 401 sulle due API di collaudo senza sessione. Le verifiche di questo ciclo non hanno contattato i destinatari.

Build Next e typecheck superati con tipi rigenerati. Il ratchet GAIA usa la baseline del merge-base. Il controllo AST supplementare sui sorgenti del collaudo ha portato `make_trial` da 125 a 70 righe effettive. Restano avvisi di complessità su questa funzione, `production_identity` e `TrialIMAP.fetch`. Il lint frontend segnala anche avvisi in 25 file estranei al diff.

Il frontend ordinario è stato attivato sul CED alle 12:38 CET del 30 novembre. Gli otto casi browser su template e accessi archivio sono passati sia sull’immagine candidata sia su `gaia.lan` con API simulate. Le istanze separate dei facsimili usano ancora il generatore precedente alla correzione per la scrittura PDF interrotta.

## Verifica del 17 novembre 2026

La matrice dei comportamenti condizionali, le misure full-file e le prove
su PostgreSQL e immagini candidate sono nel
[rapporto ICATASTO](CONDITIONAL_TEMPLATES_2026-11-17.md). I risultati delle
sezioni seguenti restano le evidenze storiche dei rispettivi rilasci.

## Ciclo corrente — 12 novembre 2026

Il report seguente conserva le corse storiche. La matrice dei comportamenti
introdotti dai template grafici, i risultati finali e i problemi residui sono
in [Template grafici e verifica finale](RICH_TEMPLATES_2026-11-12.md). I test usano dati sintetici e trasporti simulati; le verifiche live
sono in sola lettura e non costituiscono collaudo dei provider reali.


Modelli ufficio, verifica locale del 7 novembre: **268 backend PASS** (dieci
PostgreSQL e regressione accessi portale), **67 unit frontend**, **18 smoke**,
**otto E2E con API mock** PASS. Cinque runtime backend 327 statement/86 branch
e due componenti frontend 48 statement/28 branch:100%, zero nuove esclusioni.
Build clean isolata, typecheck e lint mirato PASS. Audit PIN completo sui 1.195
PDF reali: 138 con accessi coincidenti con GAIA/snapshot, zero discordanti o
errori di lettura; 1.057 senza PIN nel testo. Nessun login reale al portale.
Stato, matrice e limiti in
[OFFICE_TEMPLATES_2026-11-07.md](OFFICE_TEMPLATES_2026-11-07.md).

Verifica aggiuntiva del 7 novembre: eliminazione template con conferma,
197 test backend (dieci PostgreSQL), 63 unit frontend, 18 smoke e sei E2E PASS;
coverage dei quattro runtime modificati 100% con branch. Build/typecheck/lint
del perimetro PASS; gate globale ancora FAIL per 17 finding Presenze estranei.
Matrice, comandi, tentativi iniziali e limiti nel rapporto
[TEMPLATE_DELETION_2026-11-07.md](TEMPLATE_DELETION_2026-11-07.md).

Rilascio successivamente autorizzato, 09:42:21 CET: immagine backend187PASS/
10PGskip già verificati localmente, candidata frontend63PASS/coverage100%,
sei E2E candidata e sei live PASS. Health, API autenticata, protezioni DELETE
senza cancellazioni reali e invarianti dati/configurazioni verificati.
Dettagli: [TEMPLATE_DELETION_RELEASE_2026-11-07.md](TEMPLATE_DELETION_RELEASE_2026-11-07.md).

Snapshot storico a6274cac. La verifica conclusiva, con due test ulteriori,
coverage della migrazione e baseline riparata, è in [FINAL_REVIEW](FINAL_REVIEW.md).
I test successivi sull'immagine candidata CED e le prove di ripristino sono
registrati separatamente in
[DEPLOYMENT_REPORT_2026-11-04](DEPLOYMENT_REPORT_2026-11-04.md).

Il 4 novembre il successivo hardening dei privilegi del worker ha superato
132 casi sull'immagine candidata: 1.641 statement e 336 branch tutti coperti,
zero esclusioni. Include la negazione reale della lettura di password e
recapiti nel database sintetico. I tentativi preparatori non superati e lo
stato della regressione generale sono distinti nel report del rilascio.
La successiva regressione backend completa in checkout isolato ha concluso
8.030 PASS e 472 SKIP, senza failure/error, in 1.584 secondi. Gli skip e i
blocchi PostgreSQL/GIS storici restano espliciti e non sono prove superate.

Il rilascio mirato CED del 4 novembre ha inoltre verificato migrazione/ruolo,
health dei tre servizi, nove GET autenticati HTTP 200 e tre GET HTTP 401,
sette URL tramite nginx e l'asset PDF.js HTTP 200. Controlli di produzione
in sola lettura, zero messaggi/job/account e trasporti disabilitati; dettaglio
e prove nel report operativo. Nessuna prova con casella o destinatario reale.

Le evidenze sono locali e sintetiche: nessun messaggio reale, credenziale
provider, dato tributario di produzione o deployment. Non equiparare i mock
alla verifica di una casella reale.

## Prove già eseguite

| Perimetro | Esito |
| --- | --- |
| Communications backend e registrazione API/ORM, incluse sette prove PostgreSQL | 123 PASS, statement/branch100%,1548statement/316branch |
| Frontend nuovo e workspace Solleciti, Vitest | 89 PASS, statement/branch/function/line100%, 548statement,355branch,204funzioni,378righe |
| Suite backend completa | 8015PASS,471SKIP,2736warning,1430.23s; nessuna failure |
| Suite frontend completa | 349file,5468test PASS, maxWorkers2 |
| Regressione worker Posta Online,12file in processi separati | 166PASS,0SKIP; incluse6 prove PG sul DB sintetico |
| Regressione backend Ruolo | 1090PASS,407SKIP; skip preesistenti richiedono servizi/fixture PostgreSQL specializzate |
| Chromium PDF.js reale, API sintetiche | 4PASS, PEC/email desktop1440/mobile390, tre pagine, zoom, checklist, approvazione e dispatch simulato, zero pageerror/overflow |
| Build Next produzione | PASS,169pagine; warning legacy separati, nessun errore nuovo |
| Docker Compose overlay config --quiet | PASS con valori sintetici, nessun avvio |
| Ratchet contro merge-base main | PASS, finding0 |
| Ruff/format e lint-backend contro main | PASS |
| ESLint frontend nel perimetro toccato | PASS, nessun warning/errore |
| Riproducibilità baseline globale | FAIL (exit1), baseline non aggiornata dopo il rifiuto |
| Sincronizzazione baseline complessità | RIFIUTATA:17 regressioni di metriche preesistenti nei due file worker Poste; baseline invariata |
| Graphify codice backend/frontend/Ruolo | Aggiornato con target dedicati |
| Graphify documentazione piattaforma/Ruolo | PASS; piattaforma chunk1/1done, Ruolo42cachehit/0miss, nessun semantic failed |

## Copertura e integrazioni

Test backend: snapshot/hash e MIME identici, sorgente rigenerata/pagamenti/
annualità/storico/Poste bloccanti, review/checklist/versione/RBAC, account e
template, TLS/password/OAuth2, CMS sintetico realmente firmato e verificato con
OpenSSL, PEC fuori ordine/duplicate/non correlate, DSN/bounce, errori sicuri,
timeout incerti, crash/recovery/lease, pause/rate/heartbeat. La verifica CMS con
certificato sintetico non verifica trust o formato effettivo di un gestore.

PostgreSQL usa esclusivamente DB communications_test e schemi usa-e-getta:
compare_metadata ORM/migration, roundtrip vuoto, trigger immutabili, mutex reale,
claim/fence, gara con Poste. SQLite non viene usato per dimostrare lock PG.

Frontend unit: renderer con contratti PDF.js mockati, lifecycle/cleanup, controlli,
errori e permessi. E2E: PDF.js reale dalla build, PDF sintetico tre pagine,
API intercettate. Non è un test CED o end-to-end SMTP/provider.

## Tentativi falliti e correzioni

I primi test avevano copertura incompleta (80–95%). Nuove prove hanno completato
statement e branch, senza esclusioni. Fixture di scheduling/flush corrette;
un test PG aveva account_id rinominato erroneamente durante il lint, poi
corretto; le sette prove PG della corsa finale sono passate. Tentativi di esecuzione con cwd
errata o dipendenza ReportLab assente non sono considerati PASS; il PDF fixture
è prodotto con pypdf già disponibile. Prime URL provider404, poi guide ufficiali
aggiornate HTTP200, riportate in OPERATIONS.

## Limiti

Suite globale backend completata con exit0:8015PASS/471SKIP. Gli skip
restano prove non eseguite; la corsa globale non è un collaudo di tutti i servizi
esterni. Le prove PG Communications e worker Poste sono eseguite separatamente
senza skip. Skip Ruolo non diventano PASS. Warning
JWT dei secret sintetici e runpy dei test CLI non indicano uso di credenziali
reali. Per la produzione: collaudo provider, restore, grants/NAS/firewall,
carico, CA/pin e decisioni dell'ufficio restano obbligatori.

## Riproduzione

Dalla directory backend: pytest tests/communications con
COMMUNICATIONS_TEST_POSTGRES_URL verso DB isolato denominato communications_test,
pytest-cov branch e soglia100, source app e report limitato ai file Communications,
app/api/router.py e app/db/base.py. SQLite temporaneo per API; PG reale per lock.

Dalla directory frontend: VITEST_COVERAGE_INCLUDE con tutti i runtime
components/communications, lib/communications-api.ts, tre pagine nuove e
components/ruolo/solleciti/workspace.tsx; vitest tests/unit/communications
tests/unit/notice-solleciti-page.test.tsx --maxWorkers=2 --coverage.
Nessuna esclusione aggiunta alla configurazione versionata.

Regressione generale backend, dalla directory backend:

```bash
SMTP_ENABLED=false SMTP_USERNAME=synthetic SMTP_PASSWORD=synthetic \
SMTP_HOST=smtp.example.org COMMUNICATIONS_TRANSPORT_ENABLED=false \
.venv/bin/python -m pytest tests
```

Regressione worker Posta Online: i dodici test_posta_online*.py sono eseguiti
uno per processo pytest, come nel target make test-worker, con PYTHONPATH del
backend/worker, DATABASE_URL SQLite temporaneo e POSTE_TEST_DATABASE_URL sul
solo communications_test sintetico. Sei prove PostgreSQL non saltate. Nessun
browser si collega al portale Poste: client e trasporti sono stub sintetici.

Playwright: communications.spec.ts contro Next build su127.0.0.1:3407, tutte
le API intercettate; fixture communications-multipage.pdf contiene solo testo
sintetico. Build finale ripetuta dopo gli ultimi filtri UI e verificata in Chromium.

Evidenze temporanee: /tmp/gaia-comm-backend-frozen.log,
/tmp/gaia-communications-coverage-frozen.json,
/tmp/gaia-comm-ui-frozen.log, /tmp/gaia-comm-ui-coverage-frozen,
/tmp/gaia-comm-e2e-frozen.log, /tmp/gaia-comm-build-frozen.log,
/tmp/gaia-comm-ui-regression.log, /tmp/gaia-comm-ruolo-regression.log,
/tmp/gaia-comm-poste-worker-regression.log,
/tmp/gaia-comm-backend-regression-all.log.
Questi log non sono artefatti da committare e non sono un archivio permanente.

Ultima revisione: fingerprint completo della riga sorgente, errore NAS
sanitizzato, annullamento dei soli failed sicuri per nuova revisione,
blocco di annullamento con evidenze sending/submitted/uncertain.

## Baseline di complessità

Il ratchet autorevole contro il merge-base main passa senza finding. Il comando
make complexity-baseline è stato eseguito dopo il gate e ha rifiutato
17 peggioramenti di metriche rispetto alla baseline corrente in
modules/elaborazioni/worker/posta_online_dispatch.py e
modules/elaborazioni/worker/tests/test_posta_online_dispatch.py. Entrambi
appartengono al precedente commit a2bd56fe e non sono modificati dai commit
Communications. Nessuna baseline/soglia/esclusione è stata alterata per assorbirli.
Il PASS del ratchet non implica riproducibilità della baseline globale.
make complexity-baseline-verify ha restituito false (exit1), come atteso dopo
il rifiuto; non viene presentato come gate passato.

Evidenze: /tmp/gaia-comm-ratchet-final.json,
/tmp/gaia-comm-baseline-final.log, /tmp/gaia-comm-baseline-verify-final.log,
/tmp/gaia-comm-ui-lint-final.log, /tmp/gaia-communications-after-final.json.

## Chiusura successiva

Il precedente FAIL di riproducibilità non è lo stato corrente: la procedura
prevista per runtime già committato è stata applicata e verificata nel commit
d826c904. Scope/esclusioni/engine invariati; nessun codice Poste modificato.
Vedi BASELINE_REPAIR.md e FINAL_REVIEW.md per evidenze e gate conclusivo.

## Revisione sidebar del 4 novembre

Verifica frontend isolata successiva al rilascio, senza invii reali: 34 test
mirati e coverage dei cinque runtime modificati 100% statement/branch/function/line;
5.470 unit test, 18 smoke, quattro flussi Chromium e build:clean PASS.
Type-check e lint nel perimetro PASS. Matrice, metriche e limiti in
[SIDEBAR_REVIEW_2026-11-04](SIDEBAR_REVIEW_2026-11-04.md).
Il gate generale storico e i suoi residui restano quelli di FINAL_REVIEW.md.
Il gate completo della nuova sidebar è inoltre FAIL: la sincronizzazione della
baseline corrente rifiuta otto incrementi documentati, benché ratchet merge-base
e controlli frontend siano PASS. Nessuna baseline o soglia modificata.

## Risoluzione gate sidebar

Gli otto incrementi del commit `86fa982d` sono eliminati senza deroghe.
Ratchet completo, sincronizzazione ordinaria e verifica baseline PASS;
35 test mirati e coverage 100%, regressione frontend, build/lint/types e
quattro E2E locali più quattro sull’immagine candidata CED PASS.
Dettagli e stato di pubblicazione corrente in
[SIDEBAR_RELEASE_2026-11-04](SIDEBAR_RELEASE_2026-11-04.md).

La sidebar è ora pubblicata: frontend healthy, configurazione preservata, sei
URL HTTP200, tre API anonime HTTP401, quattro flussi Chromium attraverso nginx
di produzione con API simulate PASS. Stato dati Communications invariato:
zero account/messaggi/job, pausa globale true e trasporti false. Nessun invio reale.

## Default presenza recapiti per canale

37 test Communications PASS; runtime use-workspace.ts 65 statement/33 branch/
14 funzioni/46 linee tutti coperti. Suite frontend 5.473 PASS, smoke18,
build:clean/type-check/lint, ratchet e baseline riproducibile PASS.
Quattro E2E candidati verificano filtro iniziale e query server corretti.
Tentativo E2E iniziale non superato per selettore e stato del rilascio in
[CONTACT_FILTERS_2026-11-04](CONTACT_FILTERS_2026-11-04.md).

Default recapiti pubblicati alle 12:13 CET: quattro flussi Chromium su nginx
di produzione PASS con API simulate, sei URL200, tre API401, frontend healthy
e 50 container preservati. Primo tentativo annullato per rilascio concorrente,
ripetuto dopo DEPLOYED e nuova fotografia: nessun controllo indebolito.

## Classificazione contatti 04/11/2026 — backend non rilasciato

169 PASS, zero skip nella suite Communications, nove test PG realmente eseguiti
su database locale isolato. Nove runtime/migrazione: 407 statement e 72 branch,
100%. Regressione anagrafica/parser/revisione: 193 PASS distinti. Prima corsa
69 PASS/124 SKIP; successivamente eseguiti tutti i 125 test revisione, zero skip,
sul PostgreSQL locale isolato (uno già passato nella prima corsa). Ruff/formato PASS. Nessun cambio frontend, E2E/build non rieseguiti.
Il ratchet corrente riproduce sette finding già presenti su `2115dd7b`, senza
nuovi incrementi sui callable toccati; nessun PASS globale o deploy dichiarato.
Matrice, rischi, evidenze e audit 2021: CONTACT_CLASSIFICATION_2026-11-04.md.

## Anteprima immediata — 4 novembre 2026

Matrice completa, tentativi iniziali, verifiche finali e stato operativo in SOURCE_PREVIEW_2026-11-04.md. Coverage richiesta sull’intero runtime modificato, incluse le branch; nessuna esclusione aggiunta.

Dettagli: [SOURCE_PREVIEW_2026-11-04](SOURCE_PREVIEW_2026-11-04.md).

Pubblicazione preview completata alle 16:32:01 CET: PDF reale 2021 verificato, quattro E2E live con API simulate PASS. Registro recapiti/migrazione ancora non pubblicati; elenco PEC legacy ancora 17. Vedere SOURCE_PREVIEW_2026-11-04.md per rollback, matrice e limiti del gate.

## Verifiche rilascio registro recapiti — 05/11/2026

177 test Communications con nove PG reali, zero skip nel checkout. Coverage
registro 407 statement / 72 branch al 100%, zero esclusioni. Immagine candidata:
168 PASS / nove PG skip già eseguiti localmente. Suite recapiti estesa: 38 PASS,
due casi nuovi di quarantena (179 casi distinti complessivi, non nuova corsa
integrale). Ripristino mirato, migrazione e privilegi sul clone PASS; runtime
worker ristretto, otto GET autenticati, persone/aziende e PDF reale PASS.
Frontend invariato; suite generale storica non ricertificata. Limiti e prove: [CONTACT_RELEASE_2026-11-05](CONTACT_RELEASE_2026-11-05.md).

Le prove della conferma degli avvisi in `test_eligibility_override.py` attraversano API, approvazione, coda e worker con SMTP simulato per entrambi i canali. Coprono la conferma da parte di un admin non super admin, il rifiuto senza permesso di gestione, la revoca del modulo dopo l'accodamento, gli avvisi cambiati e la protezione dal doppio invio. Il vincolo tra deroga e prenotazione Poste è verificato su PostgreSQL in `test_postgres.py`.
