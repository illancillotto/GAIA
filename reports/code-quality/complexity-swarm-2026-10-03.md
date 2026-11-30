# GAIA complexity swarm — 2026-10-03

## Executive summary

Esito: **PARTIAL — SAFE SLICES COMPLETED, RESIDUAL BLOCKERS**.

Campagna isolata sul checkout remoto richiesto. Esaminati i 20 callable principali (19 file) e gli otto candidati storici; selezionate due responsabilità grandi libere, poi una slice piccola verificabile. Una responsabilità `IMPROVED`, due `NO_SAFE_CHANGE`; quattro callable dei primi venti `DEFERRED_CONCURRENT_WORK`. Capacitas ha ricevuto cinque test di caratterizzazione, senza modifiche runtime. Nessun commit, push, PR o merge.

La baseline storica non è riproducibile su origin/main; l’utente ha autorizzato la riconciliazione come change separata, ora preparata e riproducibile nel worktree `GAIA-complexity-baseline-reconcile` (76 test e baseline-verify PASS). La baseline dello swarm resta invariata. I massimi globali e tutte le violazioni error-level rimangono invariati: questa campagna non elimina il debito estremo.

## Git context

- Branch: `gaia/complexity-swarm-2026-10`.
- Worktree: `/home/cbo/CursorProjects/GAIA-complexity-swarm`.
- Base, HEAD finale e merge-base: `6b61fd27d325459866259c4b7cba133e661ea38f`; diff finale non committato.
- Fetch all’avvio e prima della chiusura: origin/main invariato, ultimo commit remoto del 2026-09-29.
- Principale all’avvio: main `1995a1fc`; durante audit è avanzato autonomamente a `e33d5c69` (32 commit oltre remoto). Nessuna modifica dell’orchestratore al checkout principale.

## Concurrent work

Lista conservativa `CONCURRENT / DO_NOT_TOUCH`: 657 percorsi. Comprende file dirty, delta committed dei worktree divergenti, snapshot detached/prunable e PR aperte; non equivale a 657 file attivamente sviluppati. Evidenze e lista completa: `/tmp/gaia-swarm-concurrency.json`. Snapshot rilevato prima delle assegnazioni, ricontrollo dei runtime prima delle modifiche e prima della chiusura.

PR #16: backend/requirements.txt; PR #17: frontend/package.json e package-lock.json. Dipendenze installate dal lock senza aggiornarlo. Worktree concorrenti principali: main, code-complexity-align, quality-services-drift e wiki-mcp-mainline. PROGRESS.md e HOTSPOTS.md risultano concorrenti: nessuna modifica per evitare collisioni; evidenze di questa campagna raccolte qui.

### Backlog corrente

Coverage e rischio non sono deducibili dalla sola presenza di test. Assessment dettagliato dei venti callable: `/tmp/gaia-swarm-backlog-assessment.json`; backlog misurato completo: `/tmp/gaia-swarm-backlog.json`. Tutti contengono metriche dello snapshot corrente, non dimensioni storiche.

| Path / symbol | Cog | Cyc | LOC | File LOC | Stato / slice |
| --- | ---: | ---: | ---: | ---: | --- |
| `frontend/src/app/presenze/giornaliere/page.tsx::PresenzeGiornalierePage` | 573 | 478 | 2284 | 3016 | DEFERRED_CONCURRENT_WORK |
| `frontend/src/features/organigramma/organigramma-workspace.tsx::OrganigrammaWorkspace` | 477 | 363 | 1779 | 4305 | DEFERRED_CONCURRENT_WORK |
| `frontend/src/components/elaborazioni/capacitas-workspace.tsx::ElaborazioniCapacitasWorkspace` | 472 | 416 | 2631 | 3109 | NO_SAFE_CHANGE — coverage UI insufficiente |
| `frontend/src/components/elaborazioni/settings-workspace.tsx::ElaborazioniSettingsWorkspace` | 402 | 334 | 1565 | 1887 | DEFERRED_CONCURRENT_WORK |
| `frontend/src/app/utenze/[id]/page.tsx::DetailContent` | 391 | 304 | 1908 | 2118 | CANDIDATE — caratterizzazione e seam da valutare |
| `frontend/src/app/catasto/anomalie/page.tsx::CatastoAnomaliePageContent` | 390 | 342 | 2109 | 2267 | CANDIDATE — caratterizzazione e seam da valutare |
| `backend/app/modules/operazioni/routes/analytics.py::fuel_analytics` | 366 | 208 | 402 | 1305 | NO_SAFE_CHANGE — coverage full-file insufficiente |
| `backend/app/modules/operazioni/routes/analytics.py::anomalies_analytics` | 365 | 160 | 388 | 1305 | NO_SAFE_CHANGE — coverage full-file insufficiente |
| `backend/app/modules/catasto/routes/anagrafica/execution.py::execute_bulk_search_payload` | 363 | 68 | 320 | 361 | CANDIDATE — caratterizzazione e seam da valutare |
| `frontend/src/app/catasto/gis/page.tsx::CatastoGisPage` | 334 | 298 | 1896 | 2167 | DEFERRED_CONCURRENT_WORK |
| `backend/app/modules/catasto/routes/anagrafica/exports.py::_build_bulk_export_rows` | 281 | 135 | 114 | 533 | CANDIDATE — caratterizzazione e seam da valutare |
| `frontend/src/app/me/me-page-content.tsx::MePageContent` | 271 | 256 | 1133 | 1448 | CANDIDATE — caratterizzazione e seam da valutare |
| `backend/app/services/elaborazioni_bonifica_sync.py::_run_bonifica_sync_background` | 269 | 47 | 232 | 739 | CANDIDATE — caratterizzazione e seam da valutare |
| `frontend/src/components/elaborazioni/bonifica-sync-workspace.tsx::ElaborazioniBonificaSyncWorkspace` | 259 | 202 | 835 | 1137 | CANDIDATE — caratterizzazione e seam da valutare |
| `frontend/src/components/catasto/gis/MapContainer.tsx::MapContainer` | 246 | 169 | 953 | 1411 | CANDIDATE — caratterizzazione e seam da valutare |
| `frontend/src/app/presenze/collaboratori/[id]/page.tsx::PresenzeCollaboratoreDetailPage` | 233 | 212 | 1600 | 1695 | CANDIDATE — caratterizzazione e seam da valutare |
| `frontend/src/components/elaborazioni/batch-detail-workspace.tsx::ElaborazioneBatchDetailWorkspace` | 216 | 177 | 751 | 798 | CANDIDATE — caratterizzazione e seam da valutare |
| `backend/app/modules/network/router/helpers/traffic.py::_build_network_statistics_summary` | 209 | 109 | 226 | 456 | CANDIDATE — caratterizzazione e seam da valutare |
| `frontend/src/app/presenze/export/page.tsx::PresenzeExportPage` | 209 | 172 | 1097 | 1334 | CANDIDATE — caratterizzazione e seam da valutare |
| `backend/app/modules/organigramma/services/whitecompany_sync.py::sync_from_whitecompany` | 205 | 77 | 290 | 452 | CANDIDATE — caratterizzazione e seam da valutare |

### Candidati storici rivalutati

| File | Max cog/cyc | Stato |
| --- | ---: | --- |
| `frontend/src/app/presenze/giornaliere/page.tsx` | 573/478 | DEFERRED_CONCURRENT_WORK |
| `frontend/src/features/organigramma/organigramma-workspace.tsx` | 477/363 | DEFERRED_CONCURRENT_WORK |
| `frontend/src/components/elaborazioni/capacitas-workspace.tsx` | 472/416 | NO_SAFE_CHANGE |
| `frontend/src/components/elaborazioni/settings-workspace.tsx` | 402/334 | DEFERRED_CONCURRENT_WORK |
| `frontend/src/app/ruolo/tributi/page.tsx` | 204/173 | CANDIDATE — non assegnato |
| `backend/app/modules/ruolo/tributi_repositories.py` | 59/39 | CANDIDATE — non assegnato |
| `backend/app/modules/gis/services.py` | 27/22 | DEFERRED_CONCURRENT_WORK |
| `modules/elaborazioni/worker/worker.py` | 41/18 | CANDIDATE — non assegnato |

## Swarm execution / ownership

### Agent 0 — coordinamento e slice Utenze

- OWNED RUNTIME: frontend/src/components/utenze/number-format.ts; TEST: frontend/tests/unit/utenze-number-format.test.ts. Adiacenti read-only: utenze-meter-readings-section.test.ts e consumatori Utenze.
- PRECHECK: file libero, identico a origin/main anche nel principale; baseline del merge-base, 7 test e coverage full-file 100% prima. Aggiunti 10 casi di separatori, segno, whitespace e input invalidi, verificati prima del refactoring.
- Invarianti: null/undefined/stringhe vuote, numeri non finiti, convenzione del separatore più a destra, primo comma sostituito e semantica Number invariati. Se manca il punto lastIndexOf restituisce -1: il ramo virgola può condividere la normalizzazione senza un secondo guard.
- Trasformazione: rimossi hasDot e il ramo duplicato comma-only, senza helper o spostamenti. Nesting 1 e parametri 1 invariati; un callable prima/dopo; import/hook invariati.
- Cognitive 15→11, cyclomatic 11→9, callable/file LOC 20→17; warning 2→0, error 0→0. Somme e massimi file coincidono con la funzione: nessun trasferimento di debito. **IMPROVED**.
- 17 test mirati; dopo: statement 15/15, branch 16/16, funzioni 1/1, linee 12/12. Prima: 18/18, 20/20, 1/1, 15/15. ESLint e ratchet PASS. Nessun commit.

### Agent Operazioni — analytics

- OWNED RUNTIME: backend/app/modules/operazioni/routes/analytics.py, unica ownership per fuel/anomalies. TEST read-only: backend/tests/test_operazioni_analytics.py. Nessuna modifica runtime o test.
- Confronto mirato con baseline originale PASS, 0 finding. 30 test endpoint reali PASS; coverage statement 494/688 (71,80%), branch 180/332 (54,22%). 35 errori Ruff già presenti nel file.
- Il 100% richiederebbe caratterizzare più handler e sistemare il file intero: supera la singola slice. **NO_SAFE_CHANGE**.
- Fuel cog/cyc/LOC 366/208/402 e anomalies 365/160/388 invariati. File: LOC 1305, 27 callable, cognitive sum 1034, cyclomatic sum 617, 19 error/14 warning invariati. Evidenze `/tmp/gaia-operazioni-coverage-before.json` e `/tmp/gaia-operazioni-*-before.log`.

### Agent Capacitas — caratterizzazione

- OWNED RUNTIME read-only: frontend/src/components/elaborazioni/capacitas-workspace.tsx. OWNED TEST nuovo: frontend/tests/unit/capacitas-workspace-characterization.test.tsx. Helper e test inCass adiacenti read-only.
- 5 test nuovi PASS; caricamento monitor indipendente dalla sezione, assenza token, soglia 100/101 dei job inCass, polling 20/45 secondi, cambio sezione senza reload. ESLint PASS.
- Coverage diagnostica statement 208/857 (24,27%), branch 115/929 (12,37%), funzioni 16/251 (6,37%), linee 202/748 (27%). Il gate 100% fallisce correttamente e blocca il refactoring runtime.
- Il confronto forzato del candidato invariato rileva cinque finding storici contro la baseline; il ratchet ordinario non esamina runtime invariato, quindi un suo PASS non prova conformità del candidato.
- Workspace cog/cyc/LOC 472/416/2631; file LOC 3109, 251 callable, cognitive sum 1099, cyclomatic sum 1174, useState 31, useEffect 2, 42 violation callable +2 file: tutto invariato. **NO_SAFE_CHANGE** runtime, caratterizzazione iniziale utile. Evidenze `/tmp/gaia-swarm-capacitas-result.json` e `/tmp/gaia-swarm-capacitas-coverage`.

### Agent regole / review

Lettura integrale delle regole e dei registri nei due checkout, verifica approval Checkpoint 1, assessment TOP20 e baseline-verify. Il tooling remoto precede recovery baseline, supporto untracked, matching duplicati e patch pruning presenti nel principale; non sono stati importati nello swarm. Review indipendente finale **PASS**: 37.460 input confrontati fra parser originale e finale con risultati identici; un solo callable runtime cambia, nessun helper/wrapper/duplicazione o trasferimento di debito. Verificati coverage, metriche e isolamento della riconciliazione dalla slice.

## Global metrics

| Metrica | Before | After | Delta |
| --- | ---: | ---: | ---: |
| File analizzati | 1478 | 1478 | +0 |
| Callable | 19134 | 19134 | +0 |
| Violazioni totali | 4684 | 4682 | -2 |
| Error-level | 2052 | 2052 | +0 |
| Warning-level | 2632 | 2630 | -2 |
| Max cognitive | 573 | 573 | +0 |
| Max cyclomatic | 478 | 478 | +0 |
| Callable con error violation | 993 | 993 | +0 |
| File con error LOC | 65 | 65 | +0 |
| Cognitive aggregata | 80717 | 80713 | -4 |
| Cyclomatic aggregata | 80899 | 80897 | -2 |
| LOC aggregate file | 318688 | 318685 | -3 |

Snapshot separati: `/tmp/gaia-complexity-swarm-before.{json,md}` e `/tmp/gaia-complexity-swarm-after.{json,md}`; report versionato ed eccezioni invariati. Zero parse/exception error nella scansione valida. Lo scope repository include anche i test worker, perciò gli aggregati sono quelli dello scanner corrente, non un conteggio esclusivo di codice produttivo.

## Validation

- make quality-test: 76 PASS prima e alla chiusura. Primo tentativo senza Babel: 4 failure/72 PASS, risolto installando lock con npm ci --ignore-scripts; nessuna modifica al tooling o lock.
- Frontend finale mirato: 22 PASS su tre file; coverage runtime modificato 100% statement/branch/functions/lines. Typecheck PASS; ESLint perimetro PASS. Build non eseguita: solo funzione pura, nessun cambiamento di bundling, route o hook.
- Operazioni: 30 PASS; coverage diagnostica non conforme, runtime non toccato. Test backend/worker più ampi non pertinenti alla slice runtime Utenze e non eseguiti.
- make complexity-report BEFORE e AFTER: PASS. Ratchet globale contro origin/main: PASS, findings []; tutte le nuove/modificate funzioni runtime sotto soglia, baseline originale del merge-base.
- Baseline-verify nello swarm: FAIL preesistente. Baseline source b1d4a988, 1004 file/15435 callable vs remoto corrente 1478/19134; non sincronizzata per assorbire feature precedenti. Riconciliazione isolata autorizzata, report nella change separata.
- Graphify frontend: PASS, 5649 nodi/12284 edge/222 communities, AST-only. HTML omesso automaticamente oltre limite 5000 nodi; graph.json e GRAPH_REPORT.md aggiornati.
- Graphify platform docs: PASS, chunk 8/8 done, nessun semantic chunk failed; 182 nodi/173 edge/50 communities, ~714364 input/29184 output token, costo stimato $0.3324. Artefatti ignorati, nessun graphify-out versionato.
- git diff --check: PASS; review diff e aggregati conferma eliminazione di condizioni duplicate senza wrapper, nuove dipendenze o modifica UI/API/DB/auth.

## Residual risks / next changes

- I massimi Presenze 573/478 e Organigramma 477/363 restano concorrenti; nessun tentativo di sostituire lavoro altrui.
- Operazioni richiede una change coverage-only su analytics; Capacitas una caratterizzazione progressiva del workspace, non test dei soli helper.
- Baseline riconciliata separatamente deve essere revisionata/integrata prima di fungere da merge-base autorevole; nessun rebase o commit implicito.
- PROGRESS.md/HOTSPOTS.md concorrenti: trasferire le evidenze dopo coordinamento, senza riscrivere sezioni sviluppate dagli altri team.
- Prompt sorgente salvato identico in docs/code-quality/SWARM_COMPLEXITY_WORKTREE_PROMPT.md; interpretazione dcs=docs. Il prompt non sostituisce AGENTS.md e non autorizza commit.

## Final verdict

**PARTIAL — SAFE SLICES COMPLETED, RESIDUAL BLOCKERS**: una riduzione piccola misurata e coperta, caratterizzazione Capacitas iniziale, due responsabilità grandi fermate sui gate reali; baseline storica e file concorrenti restano separati.
