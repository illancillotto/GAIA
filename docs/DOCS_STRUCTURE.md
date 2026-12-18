# GAIA Docs e Struttura File

> Audit documentale: 2026-07-10.
> Questo file e un indice curato delle fonti principali, non la lista completa di
> tutti i Markdown del repository. Al 2026-07-10 i Markdown operativi censiti in
> `docs/`, `domain-docs/` e `modules/` sono circa 200 escludendo `node_modules`,
> `graphify-out` e output generati. Per discovery completa usare `find`/`rg` con
> le esclusioni standard.

## Dove si trovano le docs

La documentazione del progetto e distribuita principalmente in due aree:

1. `docs/`: documentazione generale di piattaforma, architettura e piani.
2. `domain-docs/`: documentazione funzionale per dominio/modulo.

Nella root del repository resta solo `README.md` (entry point del progetto).
Le procedure operative piu usate lato DevOps e dati vivono inoltre nei file `scripts/*.sh`, richiamati dal `README.md`.
Gli installer della CA GAIA vivono in `installer/windows/` e `scripts/tls/`;
build, verifica e limiti sono documentati in
`domain-docs/mcps/CLIENT_CA_INSTALLERS.md`.
Stato operativo corrente: `domain-docs/mcps/CURRENT_STATUS_2026-10-06.md`;
cerimonia CA/certificato server: `domain-docs/mcps/GAIA_CA_CREATION_2026-10-06.md`.
Configurazione PKI pubblica: `config/mcps/pki/gaia-ca.cnf`; guida bundle:
`config/mcps/CA_CLIENT_GUIDE.txt`. Download nella login:
`frontend/src/components/auth/login-help-links.tsx`, pin in
`frontend/src/lib/gaia-ca.ts`. Bundle in `runtime-data/mcps/` e asset in
`frontend/public/gaia-ca/` sono generati, ignorati da Git e privi di chiavi.
Release MCP isolata: `config/mcps/lan-release/` (Dockerfile, Compose e
default disattivato); procedura e stato server in
`domain-docs/mcps/LAN_ISOLATED_RELEASE_2026-10-06.md`. Test config reale:
`tests/infrastructure/test_mcp_lan_release.py`, target `test-mcp-lan-release`.
`scripts/patch_graphify_force_pruning.py` corregge il pruning forzato dei simboli
nelle installazioni Graphify compatibili; target e regole sono in `AGENTS.md`.
In root e presente anche `AGENTS.md` per le regole operative repository-level usate dagli agenti.

## Documentazione generale in docs/

- `docs/ARCHITECTURE.md`: architettura generale.
- `docs/PRD.md`: product requirements di livello progetto.
- `docs/IMPLEMENTATION_PLAN.md`: piano di implementazione generale.
- `docs/WORKER_ARCHITECTURE_PLAN.md`: architettura obiettivo, milestone e rollout per scheduler e worker GAIA.
- `docs/WORKER_ARCHITECTURE_PROGRESS.md`: stato persistente ed evidenze dell'implementazione worker.
- `docs/API_ROUTER_MODULARIZATION_PLAN.md`: piano, invarianti e stato della suddivisione progressiva dei barrel API frontend e dei router FastAPI estesi.
- `docs/GIS_PLATFORM_ARCHITECTURE.md`: confini e roadmap della piattaforma GIS trasversale GAIA.
- `docs/GIS_PLATFORM_IMPLEMENTATION_PLAN.md`: piano tecnico incrementale per completare la piattaforma GIS.
- `docs/GIS_PLATFORM_MILESTONES.md`: milestone, deliverable ed exit criteria della piattaforma GIS.
- `docs/GIS_PLATFORM_PROGRESS.md`: stato di avanzamento operativo della piattaforma GIS.
- `docs/GIS_PLATFORM_TERRITORIO_PLAN.md`: piano tecnico M21-M25 per layer territoriali esterni, interrogazione puntuale e scheda territoriale.
- `docs/GIS_PLATFORM_TERRITORIO_CATALOGO.md`: censimento sorgenti WMS/WFS esterne (RAS SITR, Agenzia Entrate) e catalogo seed.
- `docs/GIS_PLATFORM_TERRITORIO_PROGRESS.md`: stato del programma Territorio Esterno.
- `docs/GIS_PLATFORM_TERRITORIO_PROMPTS.md`: prompt operativi eseguibili per M21-M25.
- `docs/GIS_TERRITORIO_ENABLEMENT_RUNBOOK.md`: attivazione per ambiente, smoke, degradazione e rollback della consultazione territoriale.
- `docs/GIS_TERRITORIO_UX_VALIDATION.md`: protocollo osservato da 45-60 minuti e smoke Playwright opzionale dei flussi Territorio.
- `docs/GUIDA_UTENTE_GIS_QGIS.md`: guida illustrata per utenti GIS e QGIS, con schermate GAIA e istruzioni operative.
- `docs/FRONTEND_SESSION_BOOTSTRAP.md`: cache, rivalidazione, rendering non bloccante e test del bootstrap sessione frontend.
- `docs/data-model/`: poster A0, diagrammi ERD e dizionario relazioni generati dai modelli SQLAlchemy.
- `docs/TEST_COVERAGE_100_PLAN.md`: policy e piano operativo per portare il codice runtime a coverage totale.
- `docs/CODE_STYLE.md`: policy di stile, perimetro Ruff/ESLint e ratchet sui file toccati.
- `docs/code-quality/`: programma di complessita, quality ratchet e baseline.
- `docs/AGENTS.md`: linee guida operative per agenti/tooling.
- `docs/PROMPT_BACKEND.md`: prompt e istruzioni backend.
- `docs/PROMPT_FRONTEND.md`: prompt e istruzioni frontend.
- `docs/PROMPT_DEVOPS.md`: prompt e istruzioni DevOps.
- `docs/PROMPT_CODEX_permissions.md`: note operative sui permessi per Codex.
- `docs/SECURITY.md`: note di sicurezza.
- `docs/CATASTO_INDICI_RUOLO_REALE_2026-07-09.md`: intervento su indici Catasto, ruolo reale inCASS e riconciliazione distretti.
- `docs/INCASS_*`: report e runbook operativi sul ripopolamento/materializzazione inCASS.
- `docs/PRESENZE_*`: piani e decisioni storiche sul rename Inaz -> Presenze.
- `docs/PRESENZE_AUTO_SYNC_OPERATIONS.md`: note operative su scheduler, retry e recovery della sincronizzazione Presenze.
- `docker-compose.local-gateway.yml`: stack Docker dedicato al reverse proxy locale condiviso tra progetti.
- `.github/workflows/`: pipeline CI/CD GitHub Actions.
- `backend/app/MONOLITH_MODULAR.md`: note architetturali sul backend monolite modulare.
- `backend/app/modules/inventory/`: modulo backend Inventory con router, modelli, schemi e servizi applicativi.
- `backend/app/modules/posta/`: archivio PEC ed email in sola lettura; frontend in `frontend/src/app/posta/` e `frontend/src/features/posta/`, documentazione in `domain-docs/posta/docs/`.
- `backend/app/modules/dotazioni/`: beni operativi, custodie e audit; frontend in `frontend/src/app/dotazioni/` e documentazione in `domain-docs/dotazioni/docs/`.
- `backend/app/modules/utenze/router/` e `backend/app/modules/utenze/routes/`: facade FastAPI compatibile e route Utenze separate per responsabilita.
- `backend/app/modules/network/router/`: facade FastAPI Network, route HTTP e helper di correlazione/serializzazione separati per responsabilita.
- `backend/app/modules/network/router/helpers/arp_timeline.py`: proiezione dei gruppi di osservazioni ARP e analisi temporale; `tracking.py` conserva query, raggruppamento e ranking della timeline.
- `backend/app/modules/network/router/helpers/activity_stats.py`: statistiche per singolo riepilogo attivita, contatori indipendenti e composizione della risposta; `tracking.py` conserva matching, dettagli e selezione SQL.
- `backend/app/modules/operazioni/routes/_driver_mismatch.py`: query, selezione temporale e mapping delle anomalie guidatore; `analytics.py` conserva gli input ORM fino alla risposta per preservare il lifetime originale.
- `backend/app/modules/presenze/router/`: facade FastAPI Presenze, route di dominio e helper per scheduling, giornaliere, recovery, banca ore, sync ed export.
- `backend/app/modules/me/router/`: facade FastAPI self-service, helper comuni e route separate per stato/Presenze, riepilogo, Operazioni e asset.
- `backend/app/modules/gis/router/`: facade GIS Platform e route separate per catalogo, interrogazione/proxy, import, layer, annotazioni, change request ed export/audit.
- `backend/app/modules/gis/shapefile_validation.py`: controllo dei componenti dello shapefile, lettura pyshp e normalizzazione JSON; `services.py` conserva l'orchestrazione ZIP/SRID/encoding/report e l'alias del serializzatore condiviso.
- `backend/app/modules/catasto/routes/anagrafica/`: facade Catasto per elaborazioni massive, con matching, resolver, export, upload e route job/distretto separati per responsabilita.
- `frontend/src/types/api/`: contratti TypeScript condivisi separati per dominio; `frontend/src/types/api.ts` resta la facciata pubblica compatibile.
- `frontend/src/lib/api/`: client HTTP condivisi separati per responsabilita; `index.ts` conserva la facciata pubblica `@/lib/api` e `core.ts` concentra il trasporto comune.
- `backend/app/modules/gis/interrogazione/`: sonde e orchestrazione backend per
  l'interrogazione puntuale multi-sorgente della GIS Platform.
- `modules/README.md`: note sulla directory `modules/`.

## Documentazione per dominio

### Indice generale

- `domain-docs/README.md`: convenzioni e ruolo della cartella `domain-docs/`.

### Accessi

- `domain-docs/accessi/README.md` non presente
- `domain-docs/accessi/docs/PRD.md`
- `domain-docs/accessi/docs/ARCHITECTURE.md`
- `domain-docs/accessi/docs/IMPLEMENTATION_PLAN.md`
- `domain-docs/accessi/docs/EXECUTION_PLAN.md`
- `domain-docs/accessi/docs/DEPLOYMENT.md`
- `domain-docs/accessi/docs/PROGRESS.md`
- `domain-docs/accessi/docs/CODEX_PROMPT.md`

### Catasto

- `domain-docs/catasto/docs/README.md`
- `domain-docs/catasto/docs/PRD_catasto.md`
- `domain-docs/catasto/docs/CATASTO_CONSORTILE.md`
- `domain-docs/catasto/docs/PUNTI_CONSEGNA_GIS_GATE_2026.md`
- `domain-docs/catasto/letture/README.md`
- `domain-docs/catasto/docs/GAIA_CATASTO_ARCHITECTURE_v1.md`
- `domain-docs/catasto/docs/ELABORAZIONI_REFACTOR_PLAN.md`
- `domain-docs/catasto/docs/SISTER_debug_runbook.md`
- `domain-docs/catasto/docs/archive/PROMPT_CODEX_catasto.md`
- `domain-docs/catasto/docs/archive/PROMPT_CLAUDE_CODE_catasto.md`
- `domain-docs/catasto/docs/archive/PROMPT_CLAUDE_CODE_frontend_restructure.md`

### CED

- `domain-docs/ced/docs/PRD.md`
- `domain-docs/ced/docs/IMPLEMENTATION_PLAN.md`
- `domain-docs/ced/docs/CODEX_PROMPT.md`
- `domain-docs/ced/docs/PROGRESS.md`

### Elaborazioni

- `domain-docs/elaborazioni/README.md`
- `domain-docs/elaborazioni/docs/ELABORAZIONI_REFACTOR_PLAN.md`
- `domain-docs/elaborazioni/docs/RUOLO_VISURE_AUTOSYNC_PLAN.md`
- `domain-docs/elaborazioni/docs/INCASS_INCREMENTAL_AUDIT_2026-11-09.md`: audit della pipeline giornaliera inCASS.
- `domain-docs/elaborazioni/docs/INCASS_INCREMENTAL_RUNBOOK.md`: configurazione, shadow/active, recovery e rollback.
- `domain-docs/elaborazioni/docs/INCASS_INCREMENTAL_CHANGELOG_2026-11-09.md`: perimetro, test e limiti live.
- `backend/app/modules/elaborazioni/capacitas/incremental/`: pipeline autonoma, avviabile come modulo Python `incremental.runner`.
- `backend/tests/incass_incremental/`: fixture sintetiche e integrazioni locali della pipeline.
- `compose.incass-incremental.yml`: servizio opzionale con profilo separato, modalità predefinita off.
- `domain-docs/elaborazioni/docs/SISTER_debug_runbook.md`
- `domain-docs/elaborazioni/capacitas/docs/CAPACITAS_integration.md`
- `domain-docs/elaborazioni/capacitas/docs/CAPACITAS_DATA_RECOVERY.md`
- `domain-docs/elaborazioni/sister/SISTER_WORKER_INTEGRATION_REPORT.md`
- `domain-docs/elaborazioni/whiteCompany/WHITECOMPANY_integration.md`
- `domain-docs/elaborazioni/GAIA_VISURE_PROMPT_1_ANALISI.md`
- `domain-docs/elaborazioni/GAIA_VISURE_PROMPT_2_IMPLEMENTAZIONE.md`
- `domain-docs/elaborazioni/GAIA_VISURE_PROMPT_3_REVIEW.md`

### Inventory

- `domain-docs/inventory/README.md`
- `domain-docs/inventory/docs/PRD_inventory.md`
- `domain-docs/inventory/docs/PROMPT_CODEX_inventory.md`

### Network

- `domain-docs/network/README.md`
- `domain-docs/network/docs/PRD_network.md`
- `domain-docs/network/docs/PROMPT_CODEX_network.md`
- `domain-docs/network/docs/SOPHOS_INTEGRATION_RUNBOOK.md`
- `domain-docs/network/docs/SOPHOS_SSL_VPN_OPENVPN_RUNBOOK.md`

### Presenze

- `domain-docs/presenze/docs/GIORNALIERA_INDIVIDUALE.md`: analisi Giornaliera2, calcoli, coverage e rilascio GAIA/GaTe.
- `frontend/src/app/presenze/giornaliera-individuale/`: pagina mensile individuale, tabella e hook di caricamento; `frontend/src/lib/presenze-monthly-sheet.ts` contiene i calcoli allineati a GaTe.

- `domain-docs/presenze/docs/GAIA_GATE_PRESENZE_INTEGRATION_BLUEPRINT.md`
- `domain-docs/presenze/docs/GAIA_PRESENZE_GIORNALIERE_MODULE_SPEC.md`
- `domain-docs/presenze/docs/IMPLEMENTATION_PRESENZE_COLLABORATORI_GIORNALIERE.md`
- `domain-docs/presenze/docs/CCNL_MAJORAZIONI_AUDIT_2026.md`
- `domain-docs/presenze/docs/PROGRESS_PRESENZE.md`
- `domain-docs/presenze/docs/INAZ_FUNZIONI_E_REGOLE.md`
- `domain-docs/presenze/docs/PRESENZE_PROGETTO_DEDICATO_IMPLEMENTATION_PLAN.md`

### Utenze

- `domain-docs/utenze/docs/PRD_anagrafica.md` — la sezione 6 descrive modifica anagrafica, visura e anteprima documenti della scheda soggetto.
- `domain-docs/utenze/docs/PRD_PDND_ANPR_DECESSI.md`
- `domain-docs/utenze/docs/ARCH_PDND_ANPR_DECESSI.md`
- `domain-docs/utenze/docs/CURSOR_PROMPT_PDND_ANPR.md`
- `domain-docs/utenze/docs/PROMPT_CODEX_anagrafica.md`
- `domain-docs/utenze/docs/EXECUTION_PLAN.md`
- `domain-docs/utenze/docs/PROGRESS.md`
- `domain-docs/utenze/docs/PROGRESS_ANPR.md`

Nota: il dominio Anagrafica e confluito operativamente in `utenze`. I path
`anagrafica/*` ancora presenti nel frontend sono legacy/redirect o superfici di
compatibilita; il backend canonico e `backend/app/modules/utenze/`.

### Operazioni

- `domain-docs/operazioni/docs/GAIA_OPERAZIONI_PRD_COMPLETO.md`
- `domain-docs/operazioni/docs/GAIA_OPERAZIONI_EXECUTION_PLAN_COMPLETO.md`
- `domain-docs/operazioni/docs/GAIA_OPERAZIONI_DB_SCHEMA.md`
- `domain-docs/operazioni/docs/GAIA_OPERAZIONI_PROGRESS.md`
- `domain-docs/operazioni/docs/GAIA_OPERAZIONI_API_COMPLETE.md`
- `domain-docs/operazioni/docs/GAIA_OPERAZIONI_PROMPT_BACKEND.md`
- `domain-docs/operazioni/docs/GAIA_OPERAZIONI_PROMPT_FRONTEND.md`
- `domain-docs/operazioni/docs/PROMPT_SEGNALAZIONI_VIEWER.md`
- `domain-docs/operazioni/docs/GAIA_MOBILE_PRD.md`
- `domain-docs/operazioni/docs/GAIA_MOBILE_ARCHITECTURE.md`
- `domain-docs/operazioni/docs/GAIA_MOBILE_EXECUTION_PLAN.md`
- `domain-docs/operazioni/docs/GAIA_MOBILE_SYNC_PROTOCOL.md`
- `domain-docs/operazioni/docs/GAIA_GATE_MOBILE_SYNC_RUNBOOK.md`
- `domain-docs/operazioni/docs/GAIA_MOBILE_CODEX_PROMPT.md`
- `domain-docs/operazioni/docs/GAIA_MOBILE_REUSE_STRATEGY.md`

### Riordino

- `domain-docs/riordino/docs/PRD_riordino_v2.md`
- `domain-docs/riordino/docs/ARCHITECTURE_riordino_v2.md`
- `domain-docs/riordino/docs/EXECUTION_PLAN_riordino_v2.md`
- `domain-docs/riordino/docs/PROMPT_CODEX_riordino_backend_v2.md`
- `domain-docs/riordino/docs/PROMPT_CODEX_riordino_frontend_v2.md`
- `domain-docs/riordino/docs/PROMPT_CODEX_riordino_fullstack_v2.md`
- `domain-docs/riordino/docs/PROGRESS_riordino_v2.md`

### Ruolo

- `domain-docs/ruolo/docs/scarichi/README.md`: contributi di scarico, riparti multiannuali, avvisi e questioni aperte per gli uffici.
- `domain-docs/ruolo/docs/STORIA_PARTICELLE.md`: consultazione storica, tributi, proprieta documentata, API e limiti dell'archivio.
- `domain-docs/ruolo/docs/CONTROLLO_PARTICELLE.md`: istruttoria e recupero posizioni, accessibili dalla vista esplicita di controllo.
- `domain-docs/ruolo/docs/PRD_ruolo.md`
- `domain-docs/ruolo/docs/EXECUTION_PLAN_ruolo.md`
- `domain-docs/ruolo/docs/PROGRESS_ruolo.md`
- `domain-docs/ruolo/docs/PROMPT_CODEX_ruolo.md`
- `domain-docs/ruolo/docs/STATISTICHE_ruolo.md`
- `domain-docs/ruolo/docs/RUOLO_DMP_DECOMMISSION_PLAN.md`
- `domain-docs/ruolo/docs/RUOLO_READ_MODEL_AUDIT_2026-06-16.md`
- `domain-docs/ruolo/docs/RUOLO_2025_INCASS_GRIGLIA_PARTITARIO_DIFF_2026-07-10.md`
- `domain-docs/ruolo/docs/RUOLO_TRIBUTI_REGOLE_RUOLO_SOLLECITI_2026-08-05.md`
- `domain-docs/ruolo/docs/MANUALE_VERIFICA_BOLLETTINI_TD896.md`: procedura di verifica dei PDF di campionatura TD 896.
- `domain-docs/ruolo/docs/RUOLO_TRIBUTI_TEMPLATE_GAIA_2026-07-23.md`: contratto del template avvisi e bollettini GAIA.

Tooling di campionatura del layout v1: `scripts/ruolo/verify_td896_pdf.py`, dipendenze solo di
sviluppo in `scripts/ruolo/requirements-verify-td896.txt`; test in
`tests/ruolo/test_verify_td896_pdf.py` con fixture PDF in
`tests/ruolo/fixtures/td896_su_campu_sample.pdf`. Target locale e CI:
`make test-verify-td896`.

Layout v2: `backend/app/modules/ruolo/services/bollettino_v2.py`, asset fisso
sanitizzato `backend/app/modules/ruolo/assets/bollettino-v2-base.svg` e relativa
provenienza `.md`. Conversione Chromium condivisa in `services/notice_html_pdf.py`;
test del layout, migrazione e stampa reale in
`backend/tests/ruolo/test_bollettino_v2{,_integration}.py`.

Pagatore diverso dall'intestatario: `payer_assignment_models.py`,
`payer_assignment_schemas.py`, `routes/payer_assignment_routes.py`,
`services/payer_assignments.py` e `services/payer_notice_cell.py`;
`services/notice_candidates.py` coordina selezione, riassegnazione, separazione
inCASS e snapshot degli accessi. Frontend `tributi/payer-assignment-card.tsx`,
client `lib/ruolo-payer-api.ts`; CLI `scripts/import_payer_assignments.py`.
Migration `20261027_0900` per la tabella e `20261028_0900` per invalidare le
bozze PostgreSQL al cambio pagatore. Runbook e contratti in
`domain-docs/ruolo/docs/RUOLO_PAGATORE_AVVISO_2026-10-28.md`.
Rilascio mirato CED, backup e rollback di grafica, scadenze, portale e pagatore:
`domain-docs/ruolo/docs/RUOLO_AVVISI_DEPLOY_2026-10-28.md`.

Invio solleciti con Posta Online (bozze preparate da GAIA, INVIA manuale
dell'operatore): modelli `poste_dispatch_models.py`, schemi
`poste_dispatch_schemas.py`, route `routes/poste_dispatch_routes.py`, servizi
`services/poste_dispatch*.py`, migration `20261028_1500` e `20261103_0900`
(account del lotto e audit operatore); worker
`posta_online_dispatch{,_portal,_runner}.py`, pool `posta_online_pool.py`,
coda `posta_online_queue.py` e lock PostgreSQL `posta_online_leases.py`; frontend
`components/ruolo/poste-dispatch/`, `components/ruolo/solleciti/`,
`lib/ruolo-poste-dispatch-api.ts` e pagina «Invio solleciti»
`/ruolo/tributi/solleciti` (`/poste` apre la scheda Posta Online). Procedura e stati:
`domain-docs/ruolo/docs/POSTE_INVIO_SOLLECITI_2026-10-28.md`.

Campagna «Avvisi e solleciti 2021»: pagina `/ruolo/tributi/2021`, componenti
`components/ruolo/campaign-2021/`, API `routes/campaign_2021_routes.py` e servizi
`services/campaign_2021*.py`. Parser dedicato, confronto in sola lettura,
snapshot approvati e anteprime nel renderer esistente; nessun invio automatico.
Contratti, audit e rollback: `domain-docs/ruolo/docs/AVVISI_SOLLECITI_2021.md`.

Grafica della prima pagina: `backend/app/modules/ruolo/services/notice_branding.py`,
loghi CBO/ANBI e QR WhatsApp/Irrighiamo Insieme in `assets/notice-*.png`,
con `notice-irrighiamo-qr.png` diretto al login dell'applicazione. Font prima
pagina Arial/Helvetica/sans-serif e triangolo vettoriale rosso nell'avvertenza; provenienza in
`assets/notice-branding.md`. Verifica di testo, link, QR stampati e impaginazione
in `backend/tests/ruolo/test_notice_presentation.py`.
Accessi personalizzati al portale: modello `portal_access_models.py`, importatore
`services/taxpayer_portal_import.py`, snapshot `services/taxpayer_portal_access.py`
e CLI `app/scripts/import_taxpayer_portal_access.py`. Una coppia per utenza;
se il CF ha piu utenze senza collegamento verificato, si stampa il messaggio
uffici. I sei CF ambigui restano sospesi in attesa del riscontro dei colleghi.
Riepilogo prima pagina GAIA: `services/notice_summary.py` nasconde la colonna
Interessi soltanto quando tutti gli importi annuali visualizzati sono zero;
contratti in `backend/tests/ruolo/test_notice_summary.py`.
Runbook e stato importazione:
`domain-docs/ruolo/docs/RUOLO_PORTALE_CONTRIBUENTE_ACCESSI_2026-10-27.md`.

Termine di pagamento avviso: `services/notice_payment_deadline.py` centralizza
modalita, campi di stampa e riquadri a 60 giorni, inclusa la dicitura data piu
termine nel box della prima pagina per gli avvisi del solo 2021. La data fissa
e conservata anche a 60 giorni ed e obbligatoria per il bollettino; entrambi
i tagliandi v1/v2 stampano `gg/mm/aaaa - Rata Unica`. Il frontend usa
`frontend/src/app/ruolo/tributi/policy-payment-deadline.tsx`. La migration
`20261027_1300` aggiunge `payment_deadline_mode` alle regole. Test backend
`test_notice_payment_deadline.py`, frontend `ruolo-payment-deadline.test.tsx`;
stato e verifiche in
`domain-docs/ruolo/docs/RUOLO_SCADENZA_NOTIFICA_2026-10-27.md`.

Nota: diversi documenti Ruolo sono storici. Per lo stato corrente dare priorita
al PRD aggiornato, ai report inCASS recenti e al codice runtime.

### MCPs (GAIA Wiki / tesi)

Documentazione tecnica dei Model Context Protocol usati dall'agente Wiki. Non e un modulo runtime: non ha backend/frontend dedicati sotto `modules/` o `frontend/src/app/`.

- `domain-docs/mcps/README.md`
- `domain-docs/mcps/LIVE_READS_2026-10-07.md`: catalogo stdio live, autorizzazioni, limiti, avvio e verifiche; separato dalla release sintetica.
- `domain-docs/mcps/FINAL_VALIDATION_2026-10-07.md`: matrice comportamento/test, regressioni, gate finali e residui.
- `domain-docs/mcps/PROGRESS.md`: attivita live concluse e attivita residue, senza confondere sviluppo e deploy.
- `domain-docs/mcps/ARCHITECTURE.md`
- `domain-docs/mcps/HTTP_HTTPS_GATEWAY.md`: override TLS e matrice test del gateway
- `domain-docs/mcps/GATEWAY_FINAL_VALIDATION_2026-10-05.md`: gate finali e residui
- `domain-docs/mcps/MCP_PROTOCOL_BASELINE.md`
- `domain-docs/mcps/OBSERVABILITY_AND_EVALUATION.md`
- `domain-docs/mcps/SECURITY_AND_PRIVACY.md`
- `domain-docs/mcps/data/README.md`
- `domain-docs/mcps/data/GAIA_DATA_MCP_TOOLS.md`
- `domain-docs/mcps/docs/README.md`
- `domain-docs/mcps/docs/GAIA_DOCS_MCP_TOOLS.md`

Configurazione gateway: `docker-compose.mcp-tls.yml`,
`nginx/server-routes.conf`, `nginx/mcp-tls.conf` e
`nginx/mcp-http-redirect.conf.template`. Suite di integrazione Docker:
`tests/infrastructure/test_mcp_tls_gateway.py` (`make test-mcp-gateway`).

### Wiki Agent (Milestone 9)

- `domain-docs/wiki/README.md`
- `domain-docs/wiki/docs/PRD_wiki.md`
- `domain-docs/wiki/docs/IMPLEMENTATION_PLAN_wiki.md`
- `domain-docs/wiki/docs/IMPLEMENTATION_PLAN_wiki_live_agent.md`
- `domain-docs/wiki/docs/GAIA_OPERATIONAL_WIKI_ARCHITECTURE.md`
- `domain-docs/wiki/docs/PROMPT_CODEX_wiki.md`
- `domain-docs/wiki/operational/README.md`
- `domain-docs/wiki/operational/modules/*.md`
- `domain-docs/wiki/operational/pages/*.md`
- `domain-docs/wiki/operational/workflows/*.md`

## Struttura sintetica del repository

```text
GAIA/
├── AGENTS.md               ← regole operative repository-level per agenti/tooling
├── .github/
│   └── workflows/
├── .vscode/
│   └── settings.json
├── tsconfig.json
├── backend/
│   ├── alembic/
│   │   └── versions/
│   ├── app/
│   │   ├── api/
│   │   ├── core/
│   │   ├── db/
│   │   ├── jobs/
│   │   ├── models/
│   │   │   └── spatial_types.py  # Tipi geometrici Catasto per PostgreSQL/PostGIS e SQLite
│   │   ├── modules/
│   │   │   ├── accessi/
│   │   │   ├── catasto/
│   │   │   ├── elaborazioni/
│   │   │   ├── inventory/
│   │   │   ├── network/
│   │   │   ├── operazioni/
│   │   │   ├── organigramma/
│   │   │   ├── presenze/
│   │   │   ├── riordino/
│   │   │   ├── ruolo/
│   │   │   ├── search/
│   │   │   ├── shared/
│   │   │   ├── utenze/
│   │   │   └── wiki/
│   │   ├── repositories/
│   │   ├── schemas/
│   │   ├── scripts/
│   │   ├── services/
│   │   └── utils/
│   ├── scripts/
│   └── tests/
│       └── riordino/
├── domain-docs/
│   ├── accessi/
│   │   ├── docs/
│   │   └── frontend/
│   ├── ced/
│   │   └── docs/
│   ├── catasto/
│   │   └── docs/
│   ├── elaborazioni/
│   │   ├── capacitas/
│   │   │   └── docs/
│   │   ├── whiteCompany/
│   │   └── docs/
│   ├── inventory/
│   │   ├── docs/
│   │   └── frontend/
│   ├── mcps/
│   │   ├── data/
│   │   └── docs/
│   ├── network/
│   │   └── docs/
│   ├── operazioni/
│   │   └── docs/
│   ├── organigramma/
│   │   └── docs/
│   ├── presenze/
│   │   └── docs/
│   ├── riordino/
│   │   └── docs/
│   ├── ruolo/
│   │   └── docs/
│   └── utenze/
│       └── docs/
├── frontend/
│   ├── playwright.config.ts
│   ├── public/
│   ├── scripts/
│   ├── src/
│   │   ├── app/
│   │   │   ├── anagrafica/
│   │   │   ├── catasto/
│   │   │   ├── elaborazioni/
│   │   │   ├── inventory/
│   │   │   ├── network/
│   │   │   ├── operazioni/
│   │   │   ├── organigramma/
│   │   │   ├── presenze/
│   │   │   ├── riordino/
│   │   │   ├── ruolo/
│   │   │   ├── utenze/
│   │   │   └── wiki/
│   │   ├── components/
│   │   │   ├── catasto/
│   │   │   ├── operazioni/
│   │   │   ├── ruolo/
│   │   │   └── riordino/
│   │   ├── features/
│   │   │   └── organigramma/
│   │   │       ├── organigramma-workspace.tsx
│   │   │       ├── organigramma-mutations.ts
│   │   │       ├── organigramma-mutation-context.ts
│   │   │       ├── organigramma-snapshot-controller.ts
│   │   │       ├── organigramma-snapshot-context.ts
│   │   │       ├── organigramma-viewport-controller.ts
│   │   │       ├── organigramma-viewport-context.ts
│   │   │       ├── organigramma-selection-controller.ts
│   │   │       ├── organigramma-selection-context.ts
│   │   │       ├── organigramma-layout-controller.ts
│   │   │       ├── organigramma-layout-context.ts
│   │   │       ├── organigramma-loading-controller.ts
│   │   │       └── organigramma-loading-context.ts
│   │   ├── hooks/
│   │   ├── lib/
│   │   ├── services/
│   │   ├── types/
│   │   └── utils/
│   └── tests/
│       ├── e2e/
├── modules/
│   └── elaborazioni/
│       └── worker/
├── nginx/
│   ├── nginx.conf
│   └── local-dev-gateway.conf
├── progress/
├── secrets/
│   └── pdnd/
│       └── .gitkeep
├── scripts/
│   ├── setup-local-domain.sh
│   └── setup-local-dev-gateway.sh
├── AGENTS.md
├── docker-compose.local-gateway.yml
├── README.md
└── docs/
    ├── ARCHITECTURE.md
    ├── DOCS_STRUCTURE.md
    ├── data-model/
    ├── IMPLEMENTATION_PLAN.md
    ├── WORKER_ARCHITECTURE_PLAN.md
    ├── WORKER_ARCHITECTURE_PROGRESS.md
    ├── WORKER_OPERATIONS_RUNBOOK.md
    ├── PRD.md
    ├── PROMPT_BACKEND.md
    ├── PROMPT_CODEX_permissions.md
    ├── PROMPT_DEVOPS.md
    └── PROMPT_FRONTEND.md
```

## Note utili

- Alla root, `tsconfig.json` estende `frontend/tsconfig.json` e include i sorgenti sotto `frontend/`, così TypeScript e gli editor che aprono il repo da `GAIA/` risolvono correttamente moduli e tipi (es. `react`). La cartella `.vscode/` punta il TypeScript SDK a `frontend/node_modules/typescript`.
- La directory piu importante per la documentazione funzionale e `domain-docs/`.
- La documentazione architetturale generale e concentrata in root e in `backend/app/MONOLITH_MODULAR.md`.
- Il dominio anagrafico usa `domain-docs/utenze/` come posizione canonica della documentazione.
- Nel runtime possono coesistere superfici `anagrafica` e `utenze` per compatibilita applicativa.
- La directory `progress/` contiene file di avanzamento tecnico puntuali per tranche di lavoro e non sostituisce PRD, README o documentazione di dominio.
- La directory `secrets/pdnd/` e destinata solo a chiavi locali non versionate usate dal backend in sviluppo, ad esempio `private_key.pem`.

## Communications

docs/communications raccoglie CODE_AUDIT, PRD, ARCHITECTURE, IMPLEMENTATION_PLAN,
DATA_MODEL, API_CONTRACT, SECURITY, OPERATIONS, TEST_REPORT, DEPLOYMENT_PLAN,
ROLLBACK_PLAN, OPEN_DECISIONS e CHANGELOG. Runtime:
backend/app/modules/communications; frontend/src/components/communications;
overlay/esempi: deploy/communications. La sottodirectory `deploy/communications/trial/` ospita le API dei facsimili, il worker email, le entry point delle due UI e i test del collaudo. Integrazione dominio descritta in
domain-docs/ruolo/docs/COMMUNICATIONS_SOLLECITI_2021.md.

Il registro degli invii e la preparazione del reinvio si aprono dalle pagine in
`frontend/src/app/ruolo/tributi/solleciti/registro/`. I relativi endpoint
sono descritti nel [contratto API Communications](communications/API_CONTRACT.md).

La chiusura di sviluppo Communications aggiunge FINAL_REVIEW.md (matrice/gate),
PROGRESS.md (avanzamento/residui) e BASELINE_REPAIR.md (riproducibilità qualità)
nella medesima directory docs/communications, senza nuovi moduli runtime.

Il builder dei template è descritto in
`docs/communications/RICH_TEMPLATES_2026-11-12.md`: editor e anteprima in
`frontend/src/components/communications`, logo pubblico in
`frontend/public/communications/official-logo.png` e rendering MIME in
`backend/app/modules/communications/rich_template.py`. Le evidenze di rilascio
senza segreti sono raccolte in `docs/communications/evidence/`.
