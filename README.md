# GAIA

Il pilota HR acquisisce tramite query INAZ i rapporti e due cartellini campione per ottobre e novembre 2026. La credenziale dedicata si gestisce in **Elaborazioni → Impostazioni → Presenze INAZ**. Il comando gira su richiesta nel worker Presenze. [Configurazione e verifica](domain-docs/presenze/docs/INAZ_HR_QUERY_WORKER.md).

## Governance, Automation, Intelligence and Administration
### Piattaforma IT governance — Consorzio di Bonifica dell'Oristanese

Denominazione originaria: **Gestione Apparati Informativi e Accessi**.

> Regola repository
> Backend unico, frontend unico, database unico. Nuovo codice backend di dominio va nel monolite modulare sotto `backend/app/modules/<modulo>/`.

## Cos'è GAIA

GAIA centralizza la governance IT del Consorzio in domini applicativi
integrati, accessibili da un'unica interfaccia dopo il login.

Evoluzione pianificata:

- `GAIA NAS Control` e `GAIA Rete` convergeranno in un unico entrypoint frontend `GAIA CED`
- nella prima fase la convergenza riguarda soprattutto home, sidebar, route frontend e navigazione
- i backend `accessi` e `network` restano separati finche non verra approvata un'eventuale fase successiva

## Quick Start

1. Copia `.env.example` nel file ambiente locale richiesto dal tuo setup.
2. Avvia lo stack con `docker compose up -d`.
3. Verifica il backend con `GET /health` e il frontend dalla root applicativa esposta da Nginx.
4. Usa `make` per shell, log, rebuild e target di manutenzione repository.

## Documentazione

- MCP live opt-in, catalogo letture e verifiche: `domain-docs/mcps/LIVE_READS_2026-10-07.md`; nessun deploy live automatico.
- Chiusura sviluppo MCP, matrice test e gate globali residui: `domain-docs/mcps/FINAL_VALIDATION_2026-10-07.md`.

- `docs/` contiene la documentazione di piattaforma.
- `docs/CODE_STYLE.md` definisce lint, formatter e ratchet di stile sui file toccati.
- `docs/FRONTEND_SESSION_BOOTSTRAP.md` descrive cache, rivalidazione e test della sessione frontend condivisa.
- `domain-docs/` contiene la documentazione funzionale per dominio.
- `modules/accessi/docs/` ospita documenti scaffold legacy mantenuti per compatibilità test/tooling.

## I quattro moduli

Nota storica: alcuni test di scaffold usano ancora il naming originario "quattro moduli".
Il repository oggi copre un perimetro più ampio, descritto nella sezione aggiornata sotto.

## Moduli principali

### GAIA Dotazioni
Beni operativi del Consorzio, assegnazione a unita organizzative e custodia
temporanea degli operatori, con storico e audit. Pagina `/dotazioni`, API
`/api/dotazioni`; Inventory mantiene i flussi di magazzino esistenti.
Contratto e limiti: `domain-docs/dotazioni/docs/README.md`.

### GAIA Posta
Copia in sola lettura delle caselle PEC ed email, con ricerca nel testo e negli
allegati, ricevute, esportazione e cestino di 30 giorni. Pagina `/posta`.
Contratto e limiti: `domain-docs/posta/docs/README.md`.

### GAIA Accessi — NAS Audit
Audit completo degli accessi al NAS Synology: utenti, gruppi, cartelle condivise,
permessi effettivi e workflow di review per i responsabili di settore.
Stato: completato e funzionante.

### GAIA Rete — Network Monitor
Monitoraggio della rete LAN: scansione dispositivi, mappa interattiva per piano,
snapshot storici, diff tra scansioni, dettaglio dispositivi e alert per
dispositivi non registrati o per dispositivi conosciuti assenti dalla rete oltre soglia.
Stato: operativo avanzato.

### GAIA CED — Convergenza pianificata
Modulo aggregatore pianificato per unificare `NAS Control` e `Rete` in un solo
entrypoint infrastrutturale. Nella prima fase riusa frontend, backend e permessi
esistenti dei moduli `accessi` e `network`.
Stato: pianificato.

### GAIA Inventario — IT Inventory
Registro centralizzato dei dispositivi IT: anagrafica, garanzie, assegnazioni,
import CSV e collegamento con i dati di rete.
Stato: in sviluppo.

### GAIA Elaborazioni — job e automazioni
Runtime operativo per lavorazioni massive e worker: SISTER/visure, Capacitas,
allineamento AdE, inCASS, AUTODOC e processi lunghi monitorabili da dashboard.
La home mostra ad admin e super admin un toast per le interruzioni delle
sincronizzazioni, con controllo automatico ogni 30 secondi.
Gli export per distretto usano un worker dedicato, indipendente dai batch SISTER
e dalle ricerche massive catastali.
Stato: operativo avanzato.

### GAIA Catasto — territorio e GIS
Dominio dati per distretti, particelle, utenze irrigue, indici, colture,
anomalie, GIS PostGIS/Martin, punti di consegna e letture contatori.
Stato: operativo avanzato sul perimetro corrente.

### GAIA GIS Platform — governance GIS trasversale
Catalogo centralizzato dei layer GIS, permessi per layer, annotazioni, change
request governate, audit ed export shapefile versionati verso NAS. PostGIS resta
la sorgente operativa ufficiale; QGIS resta client tecnico; `/catasto/gis` resta
il workspace Catasto esistente. Il catalogo `/gis` include anche registry
applicativi non geometrici, a partire da Riordino.
Stato: M10 con catalogo operativo `/gis/catalogo`, dashboard health catalogo,
gestione permessi layer, annotazioni governate, workflow change request, export
shapefile ZIP versionato, scheduling/retention NAS opt-in, governance QGIS
Desktop, decision record OGC e primo onboarding multi-dominio.

### GAIA Utenze — Anagrafica soggetti
Registro centralizzato dei soggetti del Consorzio, con import da archivio NAS,
classificazione documentale, ANPR/PDND, storico persona, collegamenti inCASS e
visure routing. Il vecchio namespace `anagrafica` resta solo come superficie
legacy/redirect dove ancora presente.
Stato: in consolidamento.

### GAIA Ruolo — avvisi e partitario
Read model del ruolo, oggi alimentato principalmente da `ana_payment_notices` e
partitario inCASS materializzato, con collegamenti a Catasto e Utenze.
Stato: operativo, con percorso legacy `.dmp/.pdf` in dismissione documentata.

### GAIA Presenze — giornaliere e squadre
Gestione presenze, maggiorazioni, export giornaliero e integrazione GATE per
squadre operative e sync mobile.
Stato: operativo in consolidamento.

### GAIA Operazioni — mezzi, attivita e segnalazioni
Gestione parco mezzi, operatori, carte carburante, attivita, segnalazioni,
pratiche, allegati, mini-app e sync mobile connector.
Stato: operativo avanzato.

### GAIA Riordino — pratiche e workflow
Workflow riordino con pratiche, fasi, documenti, issue, notifiche, ricorsi,
configurazione e collegamenti GIS.
Stato: runtime presente; documentazione progress da riallineare periodicamente.

### GAIA Wiki — documentazione operativa
Wiki interno e agente di supporto basato su documentazione indicizzata e tool
contestuali.
Stato: operativo.

## Stack tecnologico

- Backend: FastAPI, SQLAlchemy, Alembic, PostgreSQL
- Frontend: Next.js, React, TypeScript, TailwindCSS, TanStack Table
- Infrastructure: Docker, Docker Compose, Nginx
- CI: GitHub Actions

Il frontend condiviso della piattaforma vive in `frontend/`.

## Struttura repository
```text
GAIA/
├── docs/                    ← documentazione generale di piattaforma
│   ├── ARCHITECTURE.md
│   ├── PRD.md
│   └── ...
├── domain-docs/             ← documentazione funzionale per dominio
│   ├── accessi/docs/
│   ├── ced/docs/
│   ├── catasto/docs/
│   ├── elaborazioni/docs/
│   ├── inventory/docs/
│   ├── network/docs/
│   ├── operazioni/docs/
│   ├── organigramma/docs/
│   ├── presenze/docs/
│   ├── riordino/docs/
│   ├── ruolo/docs/
│   ├── wiki/docs/           ← Wiki Agent (Milestone 9)
│   └── utenze/docs/
├── frontend/
│   └── src/app/
│       ├── nas-control/
│       ├── anagrafica/
│       ├── utenze/
│       ├── network/
│       ├── inventory/
│       ├── catasto/
│       ├── operazioni/
│       ├── organigramma/
│       ├── presenze/
│       ├── riordino/
│       ├── ruolo/
│       └── wiki/
├── modules/
│   └── elaborazioni/
│       └── worker/
├── backend/
│   ├── app/
│   │   ├── modules/
│   │   │   ├── core/
│   │   │   ├── accessi/
│   │   │   ├── utenze/
│   │   │   ├── network/
│   │   │   ├── inventory/
│   │   │   ├── catasto/
│   │   │   ├── elaborazioni/
│   │   │   ├── operazioni/
│   │   │   ├── organigramma/
│   │   │   ├── presenze/
│   │   │   ├── riordino/
│   │   │   ├── ruolo/
│   │   │   └── wiki/
│   │   └── ...
│   ├── alembic/
│   └── tests/
├── docker-compose.yml
├── docker-compose.override.yml
├── nginx/
├── scripts/
├── Makefile
└── .env.example
```

## Convenzioni repository

- `domain-docs/` contiene PRD, prompt, execution plan e progress dei domini funzionali.
- `backend/app/modules/<modulo>/` contiene il codice backend runtime dei moduli.
- `backend/app/modules/search/` contiene la ricerca operativa trasversale esposta dalla home sui domini `utenze`, `ruolo` e `catasto`; il frontend presenta i gruppi nello stesso ordine, dando priorita all'utenza rispetto ad avvisi e risultati catastali.
- `frontend/src/app/<modulo>/` contiene il codice frontend runtime dei moduli.
- `modules/` non e piu il contenitore dei moduli applicativi; resta disponibile solo per asset tecnici specifici, come `modules/elaborazioni/worker/`.
- l'account NAS `svc_naap` resta un identificatore tecnico legacy ancora valido e non va rinominato durante i refactor del naming progetto.
- `AGENTS.md` nella root contiene regole operative repository-level per gli agenti, incluse le policy Graphify.
- `skills/` e' l'unica cartella di skill di progetto, condivisa tra tutti gli strumenti agentici (Codex, Hermes, ecc.) e referenziata da `AGENTS.md`; non va duplicata o installata nel profilo globale di un singolo strumento (es. `.codex/skills/`, `~/.hermes/skills`). Contiene, tra le altre, `gaia-graphify-maintenance/` (stub che rimanda alle policy Graphify di `AGENTS.md`), `gaia-complexity-reduction/`, `gaia-presenze-identity-mapping/` e `gate-mobile-sync-contract/`.

## Graphify

Graphify e utile in GAIA per orientarsi su domini grandi come `catasto`, dove documentazione e codice sono entrambi ricchi ma non sempre perfettamente allineati.

Se usi Graphify contro `codex-lb` invece che contro OpenAI diretto, applica prima la patch locale:

- `make graphify-patch-openai-base-url`

Questa patch rende il backend `openai` di Graphify compatibile con `OPENAI_BASE_URL`, cosi `.env.graphify` puo puntare a un proxy OpenAI-compatible come `codex-lb`.

Per rimuovere simboli obsoleti dalle sorgenti riestratte con `--force`, usare
`make graphify-patch-force-pruning` prima del target codice del corpus.
`make graphify-backend` applica gia questa patch locale idempotente.
La patch rifiuta layout upstream sconosciuti senza modificarli; il force
rimpiazza anche i nodi inferiti delle sorgenti riestratte, mantenendo quelli
di altre sorgenti. Non copre la rimozione di interi file dal corpus.

Uso consigliato:

- `make graphify-catasto-code`
  genera o aggiorna il grafo del codice backend `catasto`
- `make graphify-catasto-docs`
  genera o aggiorna il grafo della documentazione `catasto`
- `make graphify-catasto-query Q="domanda"`
  interroga il grafo backend `catasto`
- `make graphify-presenze-code`
  genera o aggiorna il grafo del codice backend `presenze`
- `make graphify-presenze-docs`
  genera o aggiorna il grafo della documentazione del dominio `presenze` nel corpus docs storico del modulo
- `make graphify-presenze-query Q="domanda"`
  interroga il grafo backend `presenze`
- `make graphify-inaz-code`
  alias legacy di `make graphify-presenze-code`
- `make graphify-inaz-docs`
  alias legacy di `make graphify-presenze-docs`
- `make graphify-inaz-query Q="domanda"`
  alias legacy di `make graphify-presenze-query Q="domanda"`
- `make graphify-network-code`
  genera o aggiorna il grafo del codice backend `network`
- `make graphify-network-docs`
  genera o aggiorna il grafo della documentazione `network`
- `make graphify-network-query Q="domanda"`
  interroga il grafo backend `network`
- `make graphify-operazioni-code`
  genera o aggiorna il grafo del codice backend `operazioni`
- `make graphify-operazioni-docs`
  genera o aggiorna il grafo della documentazione `operazioni`
- `make graphify-operazioni-query Q="domanda"`
  interroga il grafo backend `operazioni`
- `make graphify-organigramma-code`
  genera o aggiorna il grafo del codice backend `organigramma`
- `make graphify-organigramma-docs`
  genera o aggiorna il grafo della documentazione `organigramma`
- `make graphify-organigramma-query Q="domanda"`
  interroga il grafo backend `organigramma`
- `make graphify-riordino-code`
  genera o aggiorna il grafo del codice backend `riordino`
- `make graphify-riordino-docs`
  genera o aggiorna il grafo della documentazione `riordino`
- `make graphify-riordino-query Q="domanda"`
  interroga il grafo backend `riordino`
- `make graphify-ruolo-code`
  genera o aggiorna il grafo del codice backend `ruolo`
- `make graphify-ruolo-docs`
  genera o aggiorna il grafo della documentazione `ruolo`
- `make graphify-ruolo-query Q="domanda"`
  interroga il grafo backend `ruolo`
- `make graphify-utenze-code`
  genera o aggiorna il grafo del codice backend `utenze`
- `make graphify-utenze-docs`
  genera o aggiorna il grafo della documentazione `utenze`
- `make graphify-utenze-query Q="domanda"`
  interroga il grafo backend `utenze`
- `make graphify-wiki-code`
  genera o aggiorna il grafo del codice backend `wiki`
- `make graphify-wiki-docs`
  genera o aggiorna il grafo della documentazione `wiki`
- `make graphify-wiki-query Q="domanda"`
  interroga il grafo backend `wiki`
- `make graphify-backend`
  genera o aggiorna il grafo del backend modulare
- `make graphify-backend-query Q="domanda"`
  interroga il grafo backend aggregato
- `make graphify-frontend-query Q="domanda"`
  interroga il grafo frontend aggregato
- `make graphify-docs-query Q="domanda"`
  interroga il grafo documentale aggregato
- `make graphify-query Q="come funziona il flusso anomalie catasto"`
  interroga il grafo gia presente nella directory corrente

Scorciatoie utili:

- `make graphify-refresh-core-code`
  aggiorna tutti i grafi codice dei moduli core coperti
- `make graphify-refresh-core-docs`
  aggiorna tutti i grafi docs dei domini core coperti
- `make graphify-refresh-core`
  aggiorna in sequenza code + docs per tutti i corpus core

Copertura core attuale:

| Dominio | Code target | Docs target | Query target |
|---|---|---|---|
| Catasto | `graphify-catasto-code` | `graphify-catasto-docs` | `graphify-catasto-query` |
| Presenze | `graphify-presenze-code` | `graphify-presenze-docs` | `graphify-presenze-query` |
| Network | `graphify-network-code` | `graphify-network-docs` | `graphify-network-query` |
| Operazioni | `graphify-operazioni-code` | `graphify-operazioni-docs` | `graphify-operazioni-query` |
| Organigramma | `graphify-organigramma-code` | `graphify-organigramma-docs` | `graphify-organigramma-query` |
| Riordino | `graphify-riordino-code` | `graphify-riordino-docs` | `graphify-riordino-query` |
| Ruolo | `graphify-ruolo-code` | `graphify-ruolo-docs` | `graphify-ruolo-query` |
| Utenze | `graphify-utenze-code` | `graphify-utenze-docs` | `graphify-utenze-query` |
| Wiki | `graphify-wiki-code` | `graphify-wiki-docs` | `graphify-wiki-query` |

Regole pratiche:

- ogni target esegue Graphify dentro il corpus di riferimento, cosi ogni modulo mantiene il proprio `graphify-out/`
- se una rimozione strutturale lascia archi obsoleti dopo l'update incrementale, rilancia lo stesso target con `GRAPHIFY_CODE_FLAGS=--force` (per esempio `make graphify-frontend GRAPHIFY_CODE_FLAGS=--force`)
- i target `*-code` usano estrazione strutturale senza LLM e funzionano anche senza API key
- i target `*-docs` usano estrazione semantica e richiedono una API key supportata da Graphify
- se `.env.graphify` usa `OPENAI_BASE_URL`, su una installazione Graphify standard devi prima applicare `make graphify-patch-openai-base-url`
- per interrogare un grafo specifico puoi entrare nella directory del corpus e usare `graphify query "..."`, oppure usare i target `graphify-*-query`
- non lanciare Graphify sulla root grezza del repository senza filtri: dipendenze, cache, runtime-data e artefatti inquinano il corpus
- il file `.graphifyignore` definisce le esclusioni standard del progetto
- usare Graphify soprattutto per onboarding, analisi impatto e verifica drift tra docs e codice

## Architettura backend attuale

Il backend di GAIA e un **monolite modulare**: un solo servizio FastAPI,
un solo database PostgreSQL e un solo set di migration Alembic.

La directory fisica del backend e:
- `backend/`

La struttura logica canonica del codice backend e invece:
- `backend/app/modules/core`
- `backend/app/modules/accessi`
- `backend/app/modules/utenze`
- `backend/app/modules/inventory`
- `backend/app/modules/dotazioni`
- `backend/app/modules/posta`
- `backend/app/modules/network`
- `backend/app/modules/catasto`
- `backend/app/modules/elaborazioni`
- `backend/app/modules/operazioni`
- `backend/app/modules/organigramma`
- `backend/app/modules/presenze`
- `backend/app/modules/riordino`
- `backend/app/modules/ruolo`
- `backend/app/modules/search`
- `backend/app/modules/wiki`

I package storici fuori da `app/modules/` restano disponibili come layer di compatibilita.
Per il dominio anagrafico, il backend canonico e `utenze`; le superfici frontend
`anagrafica/*` ancora presenti sono legacy/redirect o compatibilita applicativa.
La documentazione di dominio fa riferimento a `domain-docs/utenze/`.

## Quick Start

1. Copia il file ambiente:
   `cp .env.example .env`
   Il file ambiente canonico del repository e `/.env`; i servizi Docker e il backend leggono da questa source of truth.
2. Avvia lo stack:
   `make up`
3. Rebuild quando cambi dipendenze o entrypoint:
   `make rebuild`
4. Esegui le migrazioni:
   `make migrate`
5. Crea l'admin iniziale:
   `make bootstrap-admin`
   Il backend ora esegue anche un bootstrap admin idempotente all'avvio usando
   `BOOTSTRAP_ADMIN_*`; il comando resta utile per forzare riallineamento delle
   credenziali bootstrap su stack gia avviati.
   All'avvio viene anche riallineato il catalogo `sections` dei moduli applicativi,
   cosi `auth/my-permissions` e i controlli `require_section(...)` restano coerenti
   anche su database locali inizializzati prima dell'introduzione di nuovi moduli.
6. Carica i dati seed:
   `make bootstrap-domain`
   Il comando inizializza il seed del dominio audit e il dizionario `catasto_comuni`.
7. Genera e configura la chiave vault Catasto in `.env`:
   `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`
   La stessa chiave deve essere condivisa tra `backend` e `elaborazioni-worker`.
8. Accedi all'applicazione:
   `http://localhost:8080`

## Inviti utente, reset password e Google Login

Il modulo `Utenti GAIA` supporta ora:

- ruolo applicativo `ced` per gestione degli account standard e dei moduli
  delegabili, senza accesso o assegnazione NAS/Rete e senza privilegi Admin;
  contratto e verifica finale in
  `domain-docs/accessi/docs/CED_USER_MANAGEMENT_VALIDATION.md`

- creazione utente con invio mail di attivazione
- attivazione password tramite link monouso
- ripristino password self-service dalla pagina login
- login classico username/password
- login Google OAuth in modalita test

Variabili env rilevanti:

- `FRONTEND_PUBLIC_URL`: base URL usata nei link di attivazione quando la request non fornisce un origin pubblico affidabile
- `USER_INVITE_EXPIRE_HOURS`: scadenza link invito/attivazione
- `PASSWORD_RESET_EXPIRE_MINUTES`: scadenza link di ripristino password
- `PASSWORD_RESET_MIN_INTERVAL_MINUTES`: intervallo minimo tra due mail reset per lo stesso account attivo
- `SMTP_ENABLED`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USE_TLS`, `SMTP_USE_SSL`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL`, `SMTP_FROM_NAME`
- `GOOGLE_OAUTH_ENABLED`, `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, `GOOGLE_OAUTH_REDIRECT_URI`

Note operative:

- in locale, se il frontend e raggiunto via IP/LAN e non via `localhost`, `FRONTEND_PUBLIC_URL` deve puntare allo stesso host pubblico usato dagli utenti
- con Gmail e consigliato usare una app password dedicata sull'account mittente
- il reset password salva nel DB solo l'hash del token; il token in chiaro esiste solo nel link email, e la richiesta pubblica risponde sempre in modo generico per non rivelare se l'utente esiste
- con dominio locale/non verificabile, Google OAuth va mantenuto in test mode e limitato agli utenti di prova autorizzati nella Google Cloud Console
- il modulo `Elaborazioni` e visibile ed accessibile solo ai profili `super_admin`; utenti `admin` e `operator` ricevono filtro gia nella navigazione frontend oltre al blocco backend

### Build frontend pulito

Quando il frontend mostra comportamenti incoerenti o il build Next fallisce su cache stale di `.next`, usare uno di questi due percorsi:

- locale dentro `frontend/`:
  `npm run build:clean`
- stack Docker del repository:
  `./scripts/frontend_clean_build.sh`

Il comando Docker ferma temporaneamente il servizio `frontend`, esegue un build pulito in un container effimero e poi rialza il servizio.

### Trasferimento immagini Docker verso server CED

Per copiare una o piu immagini Docker locali dal PC di sviluppo al server CED senza passare da un registry, usare:

- `./scripts/copy-docker-image-to-ced.sh --ssh serverCed --service backend --service frontend`
- `./scripts/copy-docker-image-to-ced.sh --ssh serverCed --image gaia-backend:latest`
- `./scripts/copy-docker-image-to-ced.sh --ssh serverCed --service backend --copy-env --remote-env-path /opt/gaia/.env`

Lo script:

- risolve i servizi Compose come immagini `<project>-<service>:latest` con project name default `gaia`
- esporta l'immagine con `docker image save`
- comprime l'archivio in `tar.gz`
- lo trasferisce via `scp`
- sul server esegue `docker load` e rimuove il file temporaneo
- opzionalmente copia anche il file `.env` del repository sul path remoto desiderato

Prerequisiti:

- accesso SSH gia configurato verso il server CED, ad esempio tramite alias `serverCed`
- Docker disponibile sia sulla macchina locale sia sul server remoto
- immagine gia presente localmente, ad esempio dopo `docker compose build`
- se usi `--copy-env`, verifica che il file `.env` locale sia quello corretto per il server CED

### Deploy CED verso `gaia.lan`

Per deployare lo stack GAIA su server CED con virtual host dedicato `gaia.lan`, usare:

- `./scripts/deploy-ced-gaia.sh`

### Sync persistente GAIA -> Gate Mobile Gateway

Per il job automatico outbound verso il gateway pubblico usare il runbook:

- [domain-docs/operazioni/docs/GAIA_GATE_MOBILE_SYNC_RUNBOOK.md](/home/cbo/CursorProjects/GAIA/domain-docs/operazioni/docs/GAIA_GATE_MOBILE_SYNC_RUNBOOK.md)

File env di riferimento per il deploy:

- example tracciato: `.env.production.example`
- file reale locale da usare per il deploy: `.env.production`

Azioni supportate:

- `DEPLOY_ACTION=deploy`: default `DEPLOY_BUILD_MODE=remote`; richiede commit locale pushato, esegue `git pull --ff-only` sul server, builda le immagini sul server, `docker compose up -d`, configurazione nginx host se disponibile, smoke test finale
- `DEPLOY_BUILD_MODE=archive DEPLOY_ACTION=deploy`: fallback legacy; build locale immagini GAIA, copia progetto + immagini + `.env`, `docker compose up -d`, configurazione nginx host se disponibile, smoke test finale
- `DEPLOY_ACTION=nginx`: configura solo il virtual host host-level `gaia.lan -> 127.0.0.1:$GAIA_PROD_NGINX_PORT`
- `DEPLOY_ACTION=smoke`: verifica container e endpoint remoti senza rilanciare il deploy
- smoke operativo console bypass locale: `make smoke-network-vpn-bypass`
  - include anche un ingest syslog Sophos sintetico e la verifica che `network_firewall_events.max(observed_at)` avanzi davvero
  verifica `summary`, `arp-timeline`, `detection-watchlist` e `tracking` tramite login admin sul proxy `:8080`

Esempi:

- `./scripts/deploy-ced-gaia.sh`
- `DEPLOY_ACTION=smoke CED_SSH_HOST=serverCed GAIA_DOMAIN=gaia.lan ./scripts/deploy-ced-gaia.sh`
- `DEPLOY_ACTION=nginx CONFIGURE_HOST_NGINX=yes ./scripts/deploy-ced-gaia.sh`

Variabili operative principali:

- `CED_SSH_HOST`: alias SSH del server, default `serverCed`
- `CED_PROJECT_DIR`: directory remota progetto, default `/opt/gaia`
- `ENV_FILE`: file env locale da trasferire, default `.env.production`
- `DEPLOY_BUILD_MODE`: `remote|archive`, default `remote`; `remote` usa Git sul server e build remota, `archive` mantiene il vecchio deploy con immagini copiate da locale
- `GAIA_DOMAIN`: hostname pubblico, default `gaia.lan`
- `GAIA_MOBILE_DOMAIN`: hostname mobile opzionale, default `gaia-mobile.lan`
- `GAIA_PROD_NGINX_PORT`: porta host usata dallo stack Docker GAIA, default `8080`
- `RELEASE_ID`: release identifier, default `YYYYmmdd-HHMMSS-<gitsha>`
- `RELEASE_RETENTION_COUNT`: quante release mantenere sul server in `releases/`, default `3`
- `ALLOW_NON_PRODUCTION_ENV`: default `no`; se `no`, il deploy rifiuta `.env` con `APP_ENV` diverso da `production`
- `CONFIGURE_HOST_NGINX`: `auto|yes|no`
- `POSTGRES_VOLUME_NAME`: volume Docker da usare per i dati Postgres sul server CED; se assente usa `gaia_postgres_data`

HTTPS e connector MCP: l'override opzionale `docker-compose.mcp-tls.yml`
aggiunge HTTPS mantenendo GAIA in HTTP e reindirizza le route MCP HTTP a
HTTPS (`308`). Certificati, origin e avvio sono descritti in
[`HTTP_HTTPS_GATEWAY.md`](domain-docs/mcps/HTTP_HTTPS_GATEWAY.md).
Il rilascio richiesto resta solo LAN (`gaia.lan`), con Claude Desktop locale;
ChatGPT da valutare. Limiti grant, sessione assoluta, cleanup periodico e revoca
amministrativa interna sono descritti in
[`OAUTH_HARDENING_2026-10-05.md`](domain-docs/mcps/OAUTH_HARDENING_2026-10-05.md).
NAS/Trasparenza non sono esposti dal connector sintetico.

Preparazione CED isolata del 2026-10-06:
[`LAN_ISOLATED_RELEASE_2026-10-06.md`](domain-docs/mcps/LAN_ISOLATED_RELEASE_2026-10-06.md).
Container dedicato su `127.0.0.1:8769`, OAuth disattivato e risposte 404
verificate; immagine aggiornata separata e soli dati sintetici, senza
riavviare backend/frontend/Nginx o sostituire hotfix. Client/callback e
ingresso HTTPS effettivo restano da completare. ChatGPT richiede un percorso
supportato (HTTPS pubblico o Secure MCP Tunnel approvato), non il solo
hostname LAN. Nessun tunnel e stato attivato.

Stato operativo MCP al 2026-10-06:
[`CURRENT_STATUS_2026-10-06.md`](domain-docs/mcps/CURRENT_STATUS_2026-10-06.md).
Server `192.168.1.110`, hostname `gaia.lan`: CA dedicata e certificato server
firmati/verificati, certificati pubblici copiati sul CED; HTTPS non ancora
attivo. EXE Windows amd64/ARM64 e guida Linux/macOS pronti, link implementati
nella login. Asset pubblici ignorati da Git: generarli/pubblicarli prima
della build frontend con `make mcp-ca-bundle` e `make mcp-ca-login-assets`
secondo [`CLIENT_CA_INSTALLERS.md`](domain-docs/mcps/CLIENT_CA_INSTALLERS.md).
Nessun trust, rebuild o deploy automatico; hotfix e immagini server vanno
preservati. Gli EXE non sono firmati Authenticode. Non confondere la CA
GAIA con i vecchi pacchetti Kiosk sospesi per questo uso.

Maintenance mode:

- `./scripts/maintenance-on.sh`: abilita la pagina statica "Deploy in corso" servita da `nginx`
- `./scripts/maintenance-off.sh`: disabilita la pagina di maintenance e ripristina il routing normale
- `DEPLOY_ACTION=deploy` abilita automaticamente la maintenance prima del restart dello stack e la disabilita prima degli smoke test finali

Archiviazione e retention CED:

- il filesystem persistente `/mnt/gaia-archive` ospita backup e release storiche, evitando che saturino la root del server;
- `./scripts/archive-gaia-artifacts.sh` mostra le migrazioni candidate e non rimuove file;
- `./scripts/archive-gaia-artifacts.sh --apply` conserva localmente il dump DB completo piu recente (dimensione minima predefinita `1 GiB`) e gli ultimi tre artefatti release per famiglia; dump parziali, metadati ausiliari e artefatti release legacy vengono sempre archiviati. Ogni sorgente viene rimossa solo dopo copia e verifica SHA-256;
- il log `logs/gate-mobile-sync-cron.log` viene ruotato coordinandosi con il lock del cron, archiviato con checksum e compresso sull'HDD; il cron puo continuare a scrivere sul nuovo file senza mantenere aperto quello storico;
- eseguire prima del deploy e almeno una volta al giorno tramite scheduler operativo del server, dopo aver verificato che `/mnt/gaia-archive` sia montato.
- `./scripts/backup-gaia-db-to-hdd.sh` crea ogni notte il dump sul disco di backup. `./scripts/move-gaia-backups-to-nas.sh` gestisce la retention: ultimo dump su `/mnt/gaia-archive/gaia/latest-db`, ultimi 14 sul disco di backup, copia giornaliera sul NAS QTS (`192.168.1.98`, condivisione `GAIA`) in `backup/daily-db` con gli ultimi 14 e poi uno a settimana fino a 30 giorni. Senza `--apply` mostra il piano; un dump lascia il disco di backup solo dopo aver riletto la copia dal NAS e confrontato lo SHA-256, e nulla viene eliminato se l'ultimo backup e vecchio;
- lo stesso script copia sul NAS QTS, in `backup/posta`, gli originali del modulo Posta (volume `posta-data`), che non sono nel dump: ogni sera un tar con i soli file nuovi, verificato con SHA-256 e senza retention. Gli elenchi dei file gia copiati stanno in `/mnt/gaia-backup/gaia/posta-nas`; se un tar sparisce dal NAS i suoi file vengono ricopiati. Un errore della Posta non ferma la retention dei dump ma viene segnalato dal controllo email. Ripristino: estrarre tutti i `posta-*.tar` in `/data/posta`. I messaggi eliminati definitivamente da GAIA restano nei tar gia scritti;
- `--storico FILE` sposta un singolo dump pre-rilascio in `backup/storici` sul NAS QTS, dove non c'e retention;
- sul CED il backup parte alle 00:30; il trasferimento sul NAS gira tra le 19:00 e le 22:00, quando il NAS e acceso, e viene interrotto alle 22:00 se non ha finito; il controllo email parte alle 22:15;
- dal 2026-12-18 i backup GAIA non vanno piu sul NAS CBO (`192.168.1.2`). Lo storico e stato copiato e riletto con SHA-256 in `backup/storici`, `backup/Backup` e `backup/archivio-db` (ex `ARCHIVIO/Backups/GAIA/db`). Gli export GIS e l'archivio restano sul NAS CBO;
- `./scripts/check-gaia-backups.sh` controlla ogni sera eta dell'ultimo backup, copie su NAS e SSD, copia delle email della Posta e spazio dei dischi. Scrive ad `ALERT_EMAIL` tramite il servizio email di `gaia-backend` se c'e un problema e, come conferma, ogni lunedi;
- lo script usa `smbclient` con `~/.config/gaia-backup/nas-qts-smb.credentials` (permessi `600`, SMB3 cifrato) e termina con errore se l'ultimo backup ha piu di 36 ore. I dump contengono dati personali: la cartella NAS deve essere accessibile solo agli amministratori GAIA.

Modello operativo:

- il server CED viene trattato come ambiente runtime di produzione
- regola standard: prima del deploy le modifiche devono essere committate in locale e pushate sull'upstream della branch corrente
- in `DEPLOY_BUILD_MODE=remote` lo script rifiuta modifiche tracciate non committate, verifica che non ci siano commit locali non pushati, fa `git pull --ff-only` sul server e controlla che lo SHA remoto coincida con lo SHA locale richiesto
- in `DEPLOY_BUILD_MODE=remote` la build delle immagini avviene sul server CED, riusando la cache Docker remota ed evitando il trasferimento completo delle immagini via `scp`
- `DEPLOY_BUILD_MODE=archive` resta disponibile come fallback se il server non puo buildare: build locale, copia archivio progetto e immagini, `docker load` remoto
- il deploy CED usa esplicitamente solo `docker-compose.yml` e non carica `docker-compose.override.yml`
- il server remoto avvia sempre lo stack con `docker compose up -d --no-build` dopo aver buildato localmente al server o caricato le immagini legacy
- Il deploy CED abilita sempre il profilo WAHA; se API key, HMAC o password dashboard
  sono vuote, il deploy le genera nel file locale selezionato da `ENV_FILE` prima
  della copia. Questo non abilita gli invii, governati separatamente dalla UI GAIA.
- il file locale `.env.production` viene copiato sul server sia come `.env` sia come `.env.production`
- il deploy sovrascrive quindi ad ogni esecuzione il file env runtime remoto partendo da quello locale selezionato in `ENV_FILE`
- sul server `.env` e il file runtime usato da Docker Compose; `.env.production` e la copia esplicita del file production
- prima dell'avvio remoto il deploy verifica che `docker-compose.yml` risolva davvero `postgres_data` verso `POSTGRES_VOLUME_NAME`; se trova un mismatch si ferma invece di rischiare di agganciare il volume sbagliato
- ogni deploy salva un manifest minimale di release in `releases/gaia-release-<release_id>.txt` e aggiorna `current-release.txt`
- in `DEPLOY_BUILD_MODE=archive` il progetto compresso esclude cache, virtualenv, backup e dump locali per evitare archivi enormi e saturazione disco sul server
- a fine deploy viene applicata una retention automatica sugli artefatti release disponibili (`gaia-project-*`, `gaia-images-*`, `presenze-scraper-*`, `gaia-release-*`)

Il deploy normalizza automaticamente alcune variabili nel `.env` remoto:

- `NGINX_PORT=$GAIA_PROD_NGINX_PORT`
- `NEXT_PUBLIC_API_BASE_URL=/api`
- `BACKEND_CORS_ORIGINS` include `http://gaia.lan` se assente
- `BACKEND_CORS_ORIGINS` include anche `https://gaia.lan` e, se configurato, `http(s)://gaia-mobile.lan`

Checklist minima del `.env` di produzione prima del deploy:

- `APP_ENV=production`
- `POSTGRES_PASSWORD`
- `DATABASE_URL`
- `JWT_SECRET_KEY`
- `JWT_EXPIRE_MINUTES=720` per sessioni utente di 12 ore
- `BOOTSTRAP_ADMIN_USERNAME`
- `BOOTSTRAP_ADMIN_EMAIL`
- `BOOTSTRAP_ADMIN_PASSWORD`
- `CREDENTIAL_MASTER_KEY`
- `POSTGRES_VOLUME_NAME` coerente con il volume dati reale del server; su `serverCed` il volume operativo corrente e `gaia_postgres_recovered_data`
- `PRESENZE_SYNC_RUNNING_STALE_AFTER_HOURS=12` e `PRESENZE_AUTO_SYNC_RETRY_DELAY_HOURS=12` governano stale timeout e retry della sync automatica Presenze da Inaz
- eventuali credenziali NAS/PDND/ANPR realmente richieste dall'ambiente
- se vuoi fallback Wiki locale quando `codex-lb` non risponde:
  `WIKI_AGENT_FALLBACK_ENABLED=true`, `WIKI_AGENT_HOST_HOME=/home/ced`, `WIKI_AGENT_CLI_PATH=/home/ced/.local/bin/agent`

Note operative:

- `gaia.local` resta un dominio di sviluppo locale; per il server CED il target operativo e `gaia.lan`
- lo script non modifica DNS o router: `gaia.lan` deve gia risolvere verso il server corretto
- nell'assetto corrente `gaia.lan`, `teti.lan` e `gaia-mobile.lan` sono gestiti a livello infrastrutturale come voci host DNS su Sophos
- in particolare `gaia.lan` e pubblicato nel DNS interno Sophos verso `192.168.1.110`; se vuoi usare `gaia.lan` in locale devi fare un override esplicito su quella macchina, ad esempio via `/etc/hosts`
- se nginx host non e installato o `sudo` richiede password, lo script stampa i passaggi manuali da eseguire sul server
- il deploy fallisce se mancano env critiche o se `GAIA_DOMAIN` punta a un hostname `.local`
- il deploy fallisce anche se il compose remoto non allinea `postgres_data` al `POSTGRES_VOLUME_NAME` richiesto dall'env
- dopo le normalizzazioni remote, lo script riallinea `.env.production` a `.env` e prova ad applicare `chmod 600` a entrambi
- il container `backend` puo usare la CLI locale `agent` del server host come fallback Wiki montando `${WIKI_AGENT_HOST_HOME}` sugli stessi path assoluti dentro al container

### Pull database dal CED verso locale

Per importare l'intero database del server CED nel database locale usare:

- `CONFIRM_PULL=yes ./scripts/pull-ced-db-to-local.sh`

Lo script:

- esegue un backup preventivo completo del DB locale
- produce un dump del DB remoto sul server CED
- scarica il dump in `./backups/db`
- ferma i servizi locali che usano PostgreSQL
- ricrea il DB locale e applica il restore completo
- riavvia lo stack ed esegue smoke test opzionali

Variabili operative principali:

- `LOCAL_ENV_FILE`: env locale usato per il restore, default `.env`
- `REMOTE_ENV_FILE`: env remoto letto sul server CED, default `.env`
- `LOCAL_RECREATE_DB`: `yes|no`, default `yes`
- `RUN_SMOKE_TEST`: `yes|no`, default `yes`
- `BACKUP_RETENTION_COUNT`: numero backup/dump da mantenere per pattern, default `2`

Nota importante:

- se `CREDENTIAL_MASTER_KEY` locale e remota differiscono, le credenziali cifrate importate dal CED potrebbero non essere riutilizzabili in locale senza reinserimento

### Sync database slim dal CED verso locale

Per sincronizzare solo le tabelle operative che risultano cambiate tra CED e locale usare:

- `CONFIRM_PULL=yes ./scripts/pull-ced-db-to-local-slim.sh`

Lo script slim:

- esegue comunque un backup completo preventivo del DB locale
- confronta firme remoto/locale tabella per tabella
- esporta dal CED solo le tabelle cambiate
- applica in locale un restore `--data-only` con `TRUNCATE ... RESTART IDENTITY CASCADE`

Perimetro default della sync slim:

- utenti applicativi, sezioni, permessi, inviti
- credenziali e configurazioni operative leggere
- job, run, selection e metadati di orchestrazione
- esclusi di default i dataset bulk e i log firewall voluminosi

Variabili operative principali:

- `SYNC_TABLES_CSV`: override dell'elenco tabelle `schema.nome` separate da virgole
- `SIGNATURE_ROW_HASH_LIMIT`: soglia righe per usare un hash completo sulle tabelle senza timestamp, default `20000`

Nota operativa:

- la sync slim non e un merge record-by-record: per ogni tabella cambiata sostituisce in locale il contenuto completo della tabella remota selezionata

### Export database su NAS

Per pubblicare un dump PostgreSQL locale sul NAS usare:

- `./scripts/export-gaia-db-to-nas.sh`
- `make backup-db-to-nas`

Lo script:

- genera prima un dump locale con la stessa logica di `backup-gaia-db.sh`
- usa le credenziali `NAS_*` gia presenti nell'env per aprire una sessione SSH/SFTP
- carica dump e manifest JSON in una directory di staging sul NAS
- verifica il checksum SHA-256 lato NAS prima della pubblicazione finale
- sposta il dump in modo atomico sotto `NAS_DB_BACKUP_ROOT/archives/YYYY/MM`
- aggiorna `latest.json` e applica retention remota sui backup piu vecchi

Variabili operative principali:

- `NAS_DB_BACKUP_ROOT`: root remota dedicata ai dump DB, default `/volume1/Backups/GAIA/db`
- `NAS_DB_BACKUP_RETENTION_COUNT`: numero backup da mantenere sul NAS, default `14`
- `NAS_PRIVATE_KEY_PATH` oppure `NAS_PASSWORD`: autenticazione NAS

Note operative:

- il transfer usa Paramiko via `python3` locale, quindi l'ambiente che esegue lo script deve avere le dipendenze backend installate
- il dump viene verificato con checksum sia in locale sia sul NAS; se il NAS non espone `sha256sum`, `shasum` o `openssl`, l'export fallisce

### Import database dal NAS verso locale

Per ripristinare in locale l'ultimo dump presente sul NAS usare:

- `CONFIRM_NAS_IMPORT=yes ./scripts/import-gaia-db-from-nas.sh`
- `CONFIRM_NAS_IMPORT=yes make restore-db-from-nas`

Lo script:

- esegue un backup preventivo completo del DB locale
- scarica `latest.json` dal NAS, poi dump e manifest associati
- verifica checksum e dimensione del dump scaricato
- ferma i servizi locali che usano PostgreSQL
- ricrea il DB locale e applica il restore completo
- riavvia lo stack ed esegue smoke test opzionali

Opzioni principali:

- `--manifest-path`: forza un manifest remoto specifico invece di usare `latest.json`
- `--recreate-db yes|no`: controlla se droppare e ricreare il DB prima del restore
- `--run-smoke-test yes|no`: abilita o disabilita i controlli finali HTTP

### Backup notturno automatico Elaborazioni

Il backend registra anche un job automatico nel pannello Elaborazioni che crea snapshot DB notturni sul NAS:

- chiave auto-job: `elaborazioni_db_backup`
- schedule default: `5 2 * * *`
- timezone default: `Europe/Rome`
- retention default: ultimi `5` snapshot

Variabili principali:

- `ELABORAZIONI_DB_BACKUP_ENABLED=true|false`
- `ELABORAZIONI_DB_BACKUP_CRON`, default `5 2 * * *`
- `ELABORAZIONI_DB_BACKUP_TIMEZONE`, default `Europe/Rome`
- `ELABORAZIONI_DB_BACKUP_RETENTION_COUNT`, default `5`
- `ELABORAZIONI_DB_BACKUP_REMOTE_ROOT`, default `/volume1/Backups/GAIA/db`

Nota operativa:

- il container backend deve essere rebuildato dopo l'update per includere `pg_dump` (`postgresql-client`)

### Dominio locale `gaia.local`

Per allineare l'accesso locale a un hostname stabile invece di usare solo `localhost`, usare:

- `./scripts/setup-local-domain.sh`

Lo script:

- registra `gaia.local` in `/etc/hosts` verso `127.0.0.1`
- crea `.env` da `.env.example` se manca
- aggiorna `BACKEND_CORS_ORIGINS` nel file ambiente locale includendo `http://gaia.local` e `http://gaia.local:8080`

Se per esigenze operative devi usare proprio `gaia.lan` anche in locale, il repository supporta anche questa modalita:

- `./scripts/setup-local-domain.sh --domain gaia.lan --ip 127.0.0.1 --env-file .env --port 8080`

Questo override vale solo sulla macchina locale e forza `gaia.lan` a puntare allo stack Docker locale invece che al server CED esposto dal DNS Sophos.

Con la configurazione default del repository l'app resta raggiungibile su:

- `http://gaia.local:8080`

Se sullo stesso host convivono anche altri stack locali, ad esempio `teti.local` e `gaia-mobile.local`, la logica corretta e mantenere porte host distinte per ogni progetto:

- `GAIA`: `http://gaia.local:8080`
- `TETI`: `http://teti.local:8085`
- `GAIA-mobile`: `http://gaia-mobile.local:5173`

Con stack Docker separati non e possibile pubblicare tutti direttamente sulla stessa porta host `80`. Il dominio dedicato aiuta a rendere stabile l'accesso, ma la distinzione resta fatta dalla porta.

Usare `http://gaia.local` senza porta ha senso solo in uno di questi casi:

- GAIA e l'unico servizio esposto su quel server
- esiste un reverse proxy condiviso davanti a tutti gli stack, con routing per `Host` verso porte/container interni diversi

### Gateway locale condiviso per `gaia.local`, `teti.local`, `gaia-mobile.local`

Nel contesto locale in cui i tre stack convivono sullo stesso host, il repository include uno stack dedicato di reverse proxy:

- [docker-compose.local-gateway.yml](/home/cbo/CursorProjects/GAIA/docker-compose.local-gateway.yml:1)
- [nginx/local-dev-gateway.conf](/home/cbo/CursorProjects/GAIA/nginx/local-dev-gateway.conf:1)

Routing previsto:

- `gaia.local` -> `127.0.0.1:8080`
- `teti.local` -> `127.0.0.1:8085`
- `gaia-mobile.local` -> `127.0.0.1:5173`

Bootstrap rapido:

- `./scripts/setup-local-dev-gateway.sh`
- `./scripts/setup-local-dev-gateway.sh --use-lan-domains`
- `./scripts/setup-local-dev-gateway.sh --skip-hosts`

Il comando:

- aggiunge i tre hostname a `/etc/hosts`
- avvia il reverse proxy condiviso su porta host `80`
- lascia invariati gli stack applicativi esistenti e le loro porte interne/esterne

Con `--use-lan-domains` aggiunge anche:

- `gaia.lan`
- `teti.lan`
- `gaia-mobile.lan`

verso `127.0.0.1` sulla sola macchina locale, cosi puoi usare in sviluppo gli stessi hostname operativi del CED senza uscire verso il server remoto.

La variante `--skip-hosts` avvia solo il gateway Docker e va usata quando i mapping dei domini sono gia presenti oppure quando vuoi gestire `/etc/hosts` manualmente.

In alternativa:

- `make local-gateway-up`
- `make local-gateway-down`

Prerequisiti operativi:

- `GAIA` attivo su `:8080`
- `TETI` attivo su `:8085`
- `GAIA-mobile` attivo su `:5173`

Con il gateway attivo, gli URL diventano:

- `http://gaia.local`
- `http://teti.local`
- `http://gaia-mobile.local`

Nota operativa Docker:
- lo stack Compose forza temporaneamente `build.network: host` per il solo servizio `frontend`, per aggirare timeout DNS intermittenti del builder Docker verso `registry.npmjs.org`
- il workaround e intenzionale ma non definitivo; l'obiettivo a regime e spostare la correzione sul daemon Docker host con DNS espliciti e rimuovere la dipendenza da `build.network: host`

### Test backend PostgreSQL

- test d'integrazione PostgreSQL del registro numeri solleciti Ruolo:
  `make test-ruolo-postgres`
- il target usa il PostgreSQL dello stack locale e crea schemi temporanei isolati, rimossi al termine
- la suite backend CI avvia un servizio PostgreSQL 16 dedicato e include automaticamente questi test
- senza `GAIA_TEST_POSTGRES_URL`, l'esecuzione pytest esterna al target marca i test come skipped

### Verifica PDF TD 896

Nel dettaglio Tributi e disponibile l'assegnazione di un pagatore diverso
(erede, acquirente o indicazione dell'ufficio), con storico e permessi di modifica.
I lotti indirizzano i relativi avvisi al pagatore e mantengono il riferimento
all'intestatario; gli accessi al portale seguono il destinatario effettivo.
La migration `20261028_0900` invalida le bozze al cambio pagatore.
Flusso, API e limiti: [pagatore avviso](domain-docs/ruolo/docs/RUOLO_PAGATORE_AVVISO_2026-10-28.md).

I solleciti generati in PDF si preparano come bozze di Raccomandata A/R su
Posta Online dalla pagina **Invio solleciti** (`/ruolo/tributi/solleciti`, voce
della sidebar Ruolo sotto Tributi). Nella scheda «Solleciti generati» si apre
l'anteprima del PDF e si selezionano gli avvisi, anche da lotti diversi, da
caricare su Poste; la scheda «Posta Online» gestisce i lotti. I PDF fuori dal NAS
stanno in `/runtime-data/ruolo/solleciti`: se mancano il backend li ricostruisce,
e il riquadro «Rigenera PDF» li rifà tutti dopo modifiche al template o alle
regole ([rigenerazione PDF](domain-docs/ruolo/docs/RUOLO_RIGENERAZIONE_PDF_2026-10-29.md)). GAIA verifica gli indirizzi
sullo stradario Poste, crea le bozze e registra le raccomandate trovate in
archivio. INVIA lo preme sempre l'operatore su Poste; GAIA non lo chiama mai.
Procedura e limiti: [invio solleciti Poste](domain-docs/ruolo/docs/POSTE_INVIO_SOLLECITI_2026-10-28.md).
Dal 6 novembre è disponibile in produzione la [vista anno/account e generazione da CF/P.IVA](domain-docs/ruolo/docs/SOLLECITI_WORKSPACE_2026-11-06.md)
prepara indirizzi e bozze con job persistenti e mantiene lo storico dei lotti.
Rilascio coordinato verificato; la spedizione finale resta manuale sul portale Poste.

Il renderer locale degli avvisi usa la palette blu `#2b5793`, con gradiente e
fondi azzurri coordinati. Anteprima 2021 dimostrativa:
`output/pdf/avviso-2021-anteprima-blu.pdf`; la precedente anteprima verde resta
conservata per confronto. La prima pagina usa una sola famiglia Arial/Helvetica/sans-serif. Dal 28 ottobre
il box 2021 stampa `scadenza il gg/mm/aaaa e comunque entro 60 giorni dalla data
di notifica`; senza data esplicita conserva solo il termine. L'importo del box
resta su una sola riga.

Gli avvisi GAIA riportano i loghi CBO/ANBI e un blocco per consultare la propria
posizione, seguito dai contatti degli uffici e dal testo informativo sul sito del Consorzio.
Ogni utenza ha un solo Codice ditta/PIN: si stampa la coppia univoca del destinatario.
In assenza di credenziali o in caso di utenze ambigue viene indicato di contattare
gli uffici. I sei codici fiscali con due utenze restano sospesi in attesa del
riscontro dei colleghi. Il riepilogo della prima pagina GAIA omette la colonna
Interessi quando tutti gli importi annuali visualizzati sono zero. In basso restano
due blocchi affiancati, WhatsApp e Irrighiamo Insieme, con i rispettivi QR
(`https://login.bonificaoristanese.it/` per l'applicazione). L'avvertenza usa
un triangolo rosso e indica l'attivazione tramite l'agente di riscossione.
Importazione cifrata e comandi: [accessi portale](domain-docs/ruolo/docs/RUOLO_PORTALE_CONTRIBUENTE_ACCESSI_2026-10-27.md). Le comunicazioni chiariscono la validita dei piani di
rateizzazione gia sottoscritti dopo la tabella delle dilazioni. Dettagli e
asset: `domain-docs/ruolo/docs/RUOLO_TRIBUTI_TEMPLATE_GAIA_2026-07-23.md`.

Le `Regole ruolo` possono scegliere data fissa oppure pagamento entro 60 giorni
dalla notifica. La seconda modalita stampa il termine e le avvertenze prima del portale,
e un riquadro d'intimazione del Consorzio sopra i QR. I bollettini v1/v2 stampano
`gg/mm/aaaa - Rata Unica` su entrambi i tagliandi. Con il termine a 60 giorni
la data fissa deve essere salvata nelle Regole ruolo: senza data, salvataggio
con bollettino e generazione sono bloccati con un messaggio esplicito.
Il termine dell'avviso resta relativo alla notifica. Default e date preesistenti sono conservati.
Grafica, scadenze, accessi portale e pagatore sono rilasciati sul CED dal 2026-10-28,
schema `20261028_0900`: [verifiche e rollback](domain-docs/ruolo/docs/RUOLO_AVVISI_DEPLOY_2026-10-28.md).
Regole: [scadenza dalla notifica](domain-docs/ruolo/docs/RUOLO_SCADENZA_NOTIFICA_2026-10-27.md).

La verifica di campionatura del layout v1 opera su PDF gia generati, con dipendenze solo di
sviluppo, escluse dall'immagine backend:

```bash
backend/.venv/bin/python -m pip install -r scripts/ruolo/requirements-verify-td896.txt
backend/.venv/bin/python scripts/ruolo/verify_td896_pdf.py avviso.pdf
make test-verify-td896
```

Il verificatore controlla geometria, codeline e controcodice mod 93, Code 128 e
Data Matrix, importo, IBAN, font OCR B, assenza di ellissi nel nome versante e
presenza del codice AUT. Produce un report per pagina con codeline TD 896 ed
esce con codice `1` in presenza di KO o se un PDF non contiene bollettini
riconoscibili. Il segnaposto AUT e classificato `CAMPIONATURA`, senza causare KO.

Il target usa `TD896_VERIFY_PYTHON` (default `backend/.venv/bin/python`) e impone
coverage statement/branch al `100%` su `scripts/ruolo`. La CI backend installa
le dipendenze di verifica ed esegue `make test-verify-td896 TD896_VERIFY_PYTHON=python`;
il workflow si attiva anche per modifiche a `scripts/ruolo/**` e `tests/ruolo/**`.

In `Gestisci regole calcolo` la scelta `Versione bollettino` viene salvata per
le stampe successive: v1 resta il default, v2 riproduce il PDF Poste fornito,
con pagina `595 x 841 pt`, elementi fissi e autorizzazione del riferimento.
Negli avvisi multiannualita prevale la versione della regola piu recente;
`Stampa bollettino postale` disattivato esclude entrambe le versioni.
Il verificatore geometrico sopra e dedicato a v1. Per v2 i test
`backend/tests/ruolo/test_bollettino_v2_integration.py` verificano stampa reale,
box pagina, dati e decodifica dei due simboli; richiedono Chromium e le
dipendenze di verifica (`PLAYWRIGHT_CHROMIUM_EXECUTABLE` permette di indicare il binario).

Per generare il bollettino v1 in produzione occorre `TD896_PRINT_AUTHORIZATION`
con il codice Poste: con `TD896_SAMPLE_MODE=false` (default), un valore vuoto
o contenente `X` blocca la generazione. Solo per campionatura,
`TD896_SAMPLE_MODE=true` stampa `AUT.DB/SISB/XXXXX DEL XX/XX/XXXX`.
Procedura e dettagli del layout:
`domain-docs/ruolo/docs/MANUALE_VERIFICA_BOLLETTINI_TD896.md`.

### Test frontend

- smoke statici:
  `cd frontend && npm test`
- typecheck (Next/TS) dal frontend:
  `cd frontend && npm run typecheck`
- typecheck dal root del repo (utile se apri il workspace su `GAIA/` in Cursor/VS Code):
  `cd frontend && npm run typecheck:from-root`
- E2E browser sullo stack locale:
  `cd frontend && PLAYWRIGHT_BASE_URL=http://127.0.0.1:8080 npm run test:e2e`

I test E2E correnti coprono:

- login admin e wizard import Catasto Fase 1 fino al report finale
- ricerca anagrafica Catasto singola e massiva, inclusa la massiva persistita su job worker con polling UI

Credenziali bootstrap locali:

- username: valore di `BOOTSTRAP_ADMIN_USERNAME` in `.env`
- password: valore di `BOOTSTRAP_ADMIN_PASSWORD` in `.env`

### Policy coverage

- Da oggi, per codice nuovo o modificato, la coverage richiesta e `100%` sul file/classe toccato.
- Non e ammesso usare una media globale di repository per compensare file runtime cambiati sotto soglia.
- Parser, validatori, normalizzatori, scheduler, servizi puri, router e componenti frontend runtime toccati devono tutti rispettare lo stesso gate `100%`.
- La CI backend pubblica `coverage.json` e `coverage.xml` come artifact del job, cosi il report resta consultabile anche quando il gate coverage fallisce.
- La CI/frontend locale esegue unit test Vitest con report `coverage-final.json`, `cobertura-coverage.xml` e report HTML, li pubblica come artifact e applica lo stesso gate `100%` sui file runtime cambiati sotto `frontend/src/` (esclusi `src/types/` e `*.d.ts`); se non ci sono file runtime frontend cambiati, il gate non misura l'intero legacy gap e resta verde senza indebolire l'obiettivo repository-wide.
- Il typecheck frontend ordinario (`npm run typecheck` e `typecheck:from-root`) copre il runtime applicativo `frontend/src/**`; i test legacy restano eseguiti da Vitest e non bloccano il typecheck runtime quando i loro fixture/API mock sono temporaneamente disallineati dai tipi correnti.
- Data di entrata in vigore della policy rafforzata: `2026-06-19`.
- Il gate sui file cambiati resta il minimo obbligatorio immediato, ma l'obiettivo di piattaforma e la copertura `100%` dell'intero codice runtime versionato.
- Il piano operativo per portare backend, frontend, worker e script runtime a copertura totale e documentato in `docs/TEST_COVERAGE_100_PLAN.md`.

### Cancellazione documenti Anagrafica (protetta da password)

Per riabilitare la rimozione dei documenti dal frontend (modulo Anagrafica) con controllo lato server, imposta in `.env` (backend):

- `ANAGRAFICA_DELETE_PASSWORD`: se valorizzata, ogni `DELETE /api/anagrafica/documents/{id}` richiede l'header `X-GAIA-Delete-Password`.

Se la variabile e vuota/non impostata, la password non viene richiesta.

## Documentazione

- Architettura piattaforma: `docs/ARCHITECTURE.md`
- PRD piattaforma: `docs/PRD.md`
- Piano implementazione: `docs/IMPLEMENTATION_PLAN.md`
- Bootstrap sessione frontend: `docs/FRONTEND_SESSION_BOOTSTRAP.md`
- Wiki Agent (Milestone 9): `domain-docs/wiki/docs/`
  - il fallback della chat Wiki e del widget è contestuale a `module_key` e `page_path`, con priorità `pagina > modulo > generico`; label ed esempi sono centralizzati in `backend/app/modules/wiki/services/context_hints.py`
- GAIA Accessi: `domain-docs/accessi/docs/`
- GAIA CED PRD: `domain-docs/ced/docs/PRD.md`
- GAIA CED Plan: `domain-docs/ced/docs/IMPLEMENTATION_PLAN.md`
- GAIA CED Prompt: `domain-docs/ced/docs/CODEX_PROMPT.md`
- GAIA CED Progress: `domain-docs/ced/docs/PROGRESS.md`
- GAIA Utenze PRD: `domain-docs/utenze/docs/PRD_anagrafica.md`
- GAIA Utenze Prompt: `domain-docs/utenze/docs/PROMPT_CODEX_anagrafica.md`
- GAIA Utenze Plan: `domain-docs/utenze/docs/EXECUTION_PLAN.md`
- GAIA Rete PRD: `domain-docs/network/docs/PRD_network.md`
- GAIA Rete Prompt: `domain-docs/network/docs/PROMPT_CODEX_network.md`
- GAIA Capacitas Data Recovery: `domain-docs/elaborazioni/capacitas/docs/CAPACITAS_DATA_RECOVERY.md`
- Backend monolite modulare: `backend/app/MONOLITH_MODULAR.md`
- GAIA Inventario PRD: `domain-docs/inventory/docs/PRD_inventory.md`
- GAIA Inventario Prompt: `domain-docs/inventory/docs/PROMPT_CODEX_inventory.md`
- GAIA Catasto PRD: `domain-docs/catasto/docs/PRD_catasto.md`
- Avanzamento tranche Catasto 2026-04-22: `progress/2026-04-22_catasto_phase_progress.md`

## Catasto MVP

- Runtime operativo backend esposto sotto `/elaborazioni`; `/catasto` resta area dominio/documenti/comuni
- Worker dedicato `elaborazioni-worker` con Playwright, OCR CAPTCHA e presa in carico dei job Capacitas persistenti
- Volume Docker `catasto-data` per PDF e immagini CAPTCHA
- Database locale Docker su `postgis/postgis:16-3.4-alpine` per supportare la Fase 1 geospaziale
- Archivio documenti con download singolo e ZIP per batch
- Nuove API Fase 1 sotto `/catasto/import`, `/catasto/distretti`, `/catasto/particelle`, `/catasto/anomalie`
- Wrapper frontend condiviso `CatastoPage` per le pagine Fase 1 con navigazione di dominio uniforme
- Test connessione SISTER asincrono eseguito dal worker con feedback realtime
- Variabili operative in `.env.example` per storage documenti/CAPTCHA e chiave Fernet condivisa
- Selettori SISTER esterni in `modules/elaborazioni/worker/sister_selectors.json`, sovrascrivibili via `ELABORAZIONI_SISTER_SELECTORS_PATH` con fallback compatibile su `CATASTO_SISTER_SELECTORS_PATH`
- Selezione obbligatoria e validata della convenzione `idConv=1050380` (`CONSORZIO DI BONIFICA DELL'ORISTANESE (CONSULTAZIONI - PROFILO A)`), anche per account con più convenzioni; nessun flag credenziale dedicato
- Correlazione fail-closed delle richieste remote, affinità richiesta-credenziale dopo restart, retry persistiti con backoff e fencing tramite execution token
- Download PDF su `.part`, validazione `%PDF-`, rename atomico e SHA-256 persistito sul documento
- Attesa CAPTCHA manuale soggetta a fencing: cancel e release interrompono il claim senza poterlo riattivare
- Diagnostica probe SISTER del worker con log stdout e snapshot HTML/PNG in `ELABORAZIONI_DEBUG_ARTIFACTS_PATH`
- Supporto ai due flussi SISTER:
  - ricerca per immobile con comune, foglio, particella e subalterno
  - ricerca per soggetto con `subject_id`, inferenza PF/PNF e richiesta `ATTUALITA`/`STORICA`
- Report batch `JSON` e `Markdown` persistiti dal worker
- Artifact per richiesta con path persistito, download ZIP dal runtime `elaborazioni` e preview immagine autenticata nel dettaglio batch; per i `not_found` su ricerca soggetto il worker salva anche una preview focalizzata sul blocco diagnostico SISTER
- I batch `pending` mai avviati scadono automaticamente dopo `ELABORAZIONI_PENDING_START_TIMEOUT_MINUTES` e vengono marcati `failed`, evitando code orfane nello storico operativo
- Metriche runtime visure disponibili via `GET /elaborazioni/metrics` e riusate nella dashboard `/elaborazioni` per throughput, success rate, tempi medi e ultimo processato
- Finestra operativa opzionale del worker tramite `ELABORAZIONI_OPERATION_WINDOW_ENABLED`, `ELABORAZIONI_OPERATION_START_HOUR`, `ELABORAZIONI_OPERATION_END_HOUR`, `ELABORAZIONI_OPERATION_TIMEZONE`: i batch possono partire anche fuori fascia, ma i runner si mettono in pausa automatica e riprendono al primo orario utile
- Calendario settimanale opzionale per singola credenziale SISTER in timezone `Europe/Rome`: il worker usa ciascun profilo solo nelle fasce configurate, mantiene i batch in attesa quando nessun profilo e disponibile e lascia sempre accessibili i test manuali
- Espansione dinamica del pool SISTER sui batch condivisi: le nuove credenziali attive e in fascia entrano nei lotti gia in esecuzione senza riavviare le sessioni esistenti; i batch vincolati a una credenziale restano esclusi
- Pool SISTER globale per il `super_admin`: i batch condivisi avviati dal super amministratore usano in parallelo tutte le credenziali attive e in fascia, anche se appartengono ad altri utenti; gli altri ruoli restano limitati alle proprie credenziali
- Lease globale per account SISTER: `catasto_credential_leases` impedisce che lo stesso `sister_username` sia usato da due batch o worker contemporaneamente, anche se e registrato in pool GAIA diversi; la lease e rinnovata ogni minuto e viene rilasciata al logout, alla pausa e fuori fascia

## Network MVP

- Scanner LAN dedicato con `nmap`, fallback `scapy`, enrichment DNS, mDNS, NetBIOS e SNMP best-effort
- Enrichment HTTP per dispositivi con interfaccia web, inclusi title, meta refresh e nome dispositivo
- Recupero MAC via ARP cache locale, helper host-side e fallback opzionale via gateway
- Snapshot storici completi per scansione con dettaglio snapshot e diff tra snapshot
- Gestione anagrafica apparati con campi manuali `display_name`, `asset_label`, `location_hint`, `notes`
- Flag `is_known_device` per distinguere i dispositivi registrati dai dispositivi solo osservati in rete
- Dettaglio dispositivo con `hostname_source` e `metadata_sources` per capire da dove arriva il nome rilevato
- Alert `UNKNOWN_DEVICE` per dispositivi presenti in rete ma non registrati
- Alert `MISSING_DEVICE` solo per dispositivi conosciuti assenti dalla rete oltre soglia temporale
- Planimetrie con posizionamento persistito dei device e vista dashboard/modali operative
- Scheduler e scanner condividono il backend monolitico e il database unico della piattaforma

### Variabili operative Network

- `NETWORK_RANGE`: subnet da scandire
- `NETWORK_SCAN_PORTS`: porte da verificare sugli host attivi
- `NETWORK_ENRICHMENT_TIMEOUT_SECONDS`: timeout per reverse DNS, mDNS, NetBIOS e SNMP
- `NETWORK_MISSING_DEVICE_ALERT_DAYS`: giorni di assenza oltre i quali un dispositivo conosciuto genera alert
- `NETWORK_SNMP_COMMUNITIES`: elenco CSV di community SNMP generiche
- `NETWORK_SNMP_COMMUNITY_PROFILES`: JSON array opzionale con community per subnet specifiche
- `NETWORK_ARP_HELPER_BASE_URL`: endpoint HTTP usato dai container per interrogare la neighbor table dell'host
- `NETWORK_GATEWAY_ARP_HOST`: host SSH opzionale del gateway o di una macchina di rete da cui interrogare ARP
- `NETWORK_GATEWAY_ARP_PORT`: porta SSH del gateway
- `NETWORK_GATEWAY_ARP_USERNAME`: utente SSH del gateway
- `NETWORK_GATEWAY_ARP_PASSWORD`: password SSH del gateway
- `NETWORK_GATEWAY_ARP_PRIVATE_KEY_PATH`: chiave privata opzionale per il gateway
- `NETWORK_GATEWAY_ARP_COMMAND`: comando remoto da eseguire per il lookup ARP, con placeholder `{ip}`

Esempio `NETWORK_SNMP_COMMUNITY_PROFILES`:

```json
[
  { "cidr": "192.168.1.0/24", "communities": ["public", "rete-lan"] },
  { "cidr": "192.168.10.0/24", "communities": ["switch-mgmt"] }
]
```

Ordine di risoluzione hostname del modulo Rete:

1. hostname rilevato da `nmap`
2. `sysName` SNMP
3. nome NetBIOS
4. nome mDNS
5. reverse DNS

Semantica alert attuale del modulo Rete:

1. `UNKNOWN_DEVICE`: host rilevato in rete ma non marcato come `is_known_device`
2. `MISSING_DEVICE`: host marcato come `is_known_device` e assente dalla rete per piu di `NETWORK_MISSING_DEVICE_ALERT_DAYS`

Componenti runtime del modulo Rete:

- backend API FastAPI nel monolite modulare
- servizio `scanner` dedicato per scansioni schedulate
- servizio `arp-helper` host-side per recupero MAC da neighbor table host quando i container non vedono direttamente la LAN

## Comandi utili

| Comando | Descrizione |
|---------|-------------|
| `make up` | Avvia lo stack |
| `make down` | Ferma i container |
| `make logs` | Tail dei log |
| `make rebuild` | Rebuild e restart |
| `make migrate` | Esegue migrazioni Alembic |
| `make bootstrap-admin` | Crea utente admin |
| `make bootstrap-domain` | Carica dati seed |
| `make live-sync` | Sync live dal NAS via SSH |
| `make lint` | Sintassi Python, ratchet Ruff e ESLint frontend |
| `make lint-backend` | `compileall` e ratchet Ruff sui file Python toccati |
| `make format-backend` | Formatter Ruff; non usarlo per riformattare il legacy |

## Piano di migrazione backend

1. Consolidare tutto il nuovo codice di dominio in `app/modules/<modulo>/`.
2. Lasciare i path legacy come wrapper compatibili fino a stabilizzazione.
3. `network` e `catasto` sono gia su namespace canonico di modulo.
4. `accessi` usa gia route e entrypoint canonici di modulo, con wrapper legacy mantenuti.
5. La directory fisica del backend e stata rinominata in `backend/`; i riferimenti storici vanno considerati obsoleti.


## Presenze: buono pasto da GATE — 2026-10-01

Il contratto dei due trasporti GATE accetta `meal_voucher_manual` e delega al
servizio di dominio Presenze con lock e audit idempotente. Il comando mensile
è nella console GATE; il frontend GAIA resta compatibile. Contratto, test e
stato operativo: `domain-docs/presenze/docs/GATE_MEAL_VOUCHER_ENTRY.md`.


## Turnisti Presenze — implementazione locale 2026-10-03

Il modello `PresenzeShiftAssignment` e i servizi di assegnazione/calcolo appartengono a
`backend/app/modules/presenze/`; la route è nella facade Presenze e la migrazione
in Alembic. La pagina `frontend/src/app/presenze/giornaliere/` usa componenti
Presenze e l'API tipizzata esistente. Nessun servizio o stack parallelo. GATE
conserva i comandi nel registro esistente e li invia mediante LAN/outbound.
Regole, API e priorità in `domain-docs/presenze/docs/TURNISTI_GAIA_GATE.md`;
matrice test e residui in `domain-docs/presenze/docs/TURNISTI_COORDINATED_VERIFICATION_2026-10-05.md`.
Nessun deploy eseguito.

## GAIA Communications

In **Servizio e code**, gli amministratori possono aprire **Anteprima coda** per vedere le spedizioni e le operazioni di servizio in attesa. [Guida operativa](docs/communications/OPERATIONS.md).

Dal 30 novembre 2026 gli elenchi PEC/email degli avvisi 2021 escludono STEP all’apertura. L’ufficio può consultare le posizioni STEP, approvare copie digitali di avvisi già raccomandati e inviare facsimili dalle pagine di prova dedicate. [Guida operativa Ruolo](domain-docs/ruolo/docs/COMMUNICATIONS_SOLLECITI_2021.md).

Integrazione rilasciata sul CED il 17 novembre: accessi ICATASTO dall’archivio univoco per il solo corpo email/PEC quando manca lo snapshot PDF; documento invariato e corpo salvato nella bozza. [Contratto, verifiche e limiti](docs/communications/ARCHIVE_PORTAL_ACCESS_2026-11-17.md). Backend, frontend e worker aggiornati; trasporti ancora disabilitati.

Modelli ufficio PEC/email pubblicati il 9 novembre: catalogo modificabile, campi specifici
del sollecito e verifiche PIN/PDF, senza abilitazione degli invii reali.
[Verifiche e stato del rilascio](docs/communications/OFFICE_TEMPLATES_RELEASE_2026-11-09.md).

Piattaforma PEC/email con revisione individuale e worker separato; primo ambito
Ruolo/Tributi, solleciti definitivi2021. [Audit e indice](docs/communications/CODE_AUDIT.md),
[architettura](docs/communications/ARCHITECTURE.md),
[collaudo e limiti](docs/communications/TEST_REPORT.md),
[operazioni](docs/communications/OPERATIONS.md). Overlay opt-in in
deploy/communications: trasporto disabilitato, nessuna migrazione o spedizione
automatica. Rilascio e caselle reali richiedono autorizzazione specifica.

Verifica finale Communications: [matrice comportamenti/test e gate](docs/communications/FINAL_REVIEW.md),
[avanzamento e residui](docs/communications/PROGRESS.md),
[baseline riproducibile](docs/communications/BASELINE_REPAIR.md).
Nessun deployment eseguito durante la verifica.

Dal 4 novembre le pagine Invio PEC, Invio Email e amministrazione Communications
sono pubblicate sul CED, con worker dedicato e trasporti ancora disabilitati.
Configurazione delle caselle e collaudo reale restano necessari.
Stato nel [report operativo](docs/communications/DEPLOYMENT_REPORT_2026-11-04.md).

La sidebar PEC/email è pubblicata sul CED: elenco a sinistra e composizione
a destra, campi sopra il PDF, con disposizione verticale su mobile.
Quality gate specifico risolto senza deroghe; trasporti ancora disabilitati.
[Verifiche e rilascio frontend](docs/communications/SIDEBAR_RELEASE_2026-11-04.md).

Anteprima immediata solleciti PEC/email: [verifica e rilascio del 4 novembre 2026](docs/communications/SOURCE_PREVIEW_2026-11-04.md).

Stato Communications del 5 novembre: [registro recapiti pubblicato e verificato](docs/communications/CONTACT_RELEASE_2026-11-05.md), trasporti ancora disabilitati.
