# ARCHITECTURE.md

# GAIA
## Architettura del sistema

### MCP live read-only — 2026-10-07

`backend/app/modules/wiki/mcps/live/` e un server stdio opt-in separato
dal connector sintetico. Le 17 capability usano soltanto API HTTPS GAIA,
bearer utente effimero, autorizzazioni rivalidate, proiezione allowlisted,
budget e audit sanitizzato. Nessuna route HTTP live e montata e nessun
deploy CED e incluso. NAS/Trasparenza e GET batch con sincronizzazione
restano esclusi. Contratti: `domain-docs/mcps/LIVE_READS_2026-10-07.md`.

### Presentazione stateless NavItem — 2026-10-05

NavItem mantiene stato, listener hash/popstate e gestione click. Il componente
privato NavItemPresentation cura classi, icona/label/badge e accessibilita di Link
o span disabled senza introdurre nodi DOM aggiuntivi. Defaults e handler inoltrati;
predicato attivo fattorizzato come path && hash, preservando precedenza hash.

Target cog/cyc/LOC18/13/75 ->8/7/39, presentazione5/6/38 sotto soglia;
file cognitive38 ->33, cyclomatic41 invariato, branching29 ->28. Tre warning
eliminati senza trasferire debito; la sola estrazione neutra non e conteggiata
come riduzione. 44 test/full-file100%, 10080 rendering DOM e 2048 click
differenziali identici; ratchet, ESLint e typecheck PASS. Campagna repository
non-MCP ancora aperta, baseline/config/scope invariati.

### Barra unica in alto — 2026-12-14

Tutte le pagine `AppShell` (tramite `Topbar` e `ShellTopBar`) e la home usano
`frontend/src/components/layout/gaia-top-bar.tsx`: logo GAIA, moduli raggruppati,
ricerca compatta `Ctrl/Cmd+K` e menu utente. I gruppi sono definiti in
`platform-module-groups.ts` sopra `getVisiblePlatformModules`, quindi i permessi dei
moduli restano quelli di `navigation.ts`: Territorio (GIS, Catasto, Riordino),
Contribuenza (Utenze, Ruolo), Persone e mezzi (Presenze, Operazioni, Dotazioni),
Informatica (NAS, Rete, Inventario, Elaborazioni), Posta e Wiki (link diretti). Un gruppo con un solo
modulo visibile diventa un link; un gruppo senza moduli visibili non compare. Il
gruppo attivo mostra il modulo corrente; le tendine si chiudono con Esc, con un clic
esterno e al cambio pagina. Il menu utente contiene La mia attività, Utenti GAIA
(solo per chi può gestirli) ed Esci. Breadcrumb e azioni di pagina stanno sotto la
barra e non sono più fissi. La pillola statica "Backend connesso" è stata rimossa.
Sotto `md` la barra va a capo e i gruppi scorrono in orizzontale; l'hamburger apre
il drawer, che conserva intestazione, "Home GAIA", selettore modulo, link personale e
Logout. Su desktop la sidebar mostra solo le sezioni del modulo e l'amministrazione.

### Click e reset hash navigazione — 2026-10-05

NavItem separa il filtro click ordinario dal reset hash per stessa URL path/search.
Short-circuit preserva modifiers/defaultPrevented e costruzione URL lazy;
preventDefault/history/state/scroll/popstate hanno lo stesso ordine e payload.
Il catch scroll e il timeout fallback restano invariati; hook/listener/DOM non cambiano.

`handleClick` cog/cyc/LOC21/11/27 ->5/4/6, helper completi sotto soglia;
NavItem34/20/96 ->18/13/75. Tre error eliminati, tre warning residui sul componente;
cognitive file61 ->38, cyclomatic45 ->41, nessuna violation trasferita. 43 test,
full-file100% su quattro metriche, 2048 click e 10080 rendering differenziali
identici; ratchet merge-base, ESLint e typecheck PASS, baseline/config/scope invariati.

### Matching navigazione frontend — 2026-10-05

`frontend/src/components/layout/nav-item.tsx` condivide normalizzazione href/alias
e predicato exact/prefix tra target principale e alias. Prefix conserva il confine
slash; hash richiesto precede inactiveWhenHash, query restano parte del confronto
originario. Nessuna modifica al click handler, hook/listener/cleanup o rendering.

`NavItem` cog/cyc/LOC42/28/106 ->34/20/96; cognitive file65 ->61, cyclomatic47
->45, nessuna violation trasferita. Il componente resta in debito (cinque violation):
questa slice non dichiara concluso il refactoring. 41 test NavItem/AppShell,
full-file100% su quattro metriche e 10080 rendering differenziali identici;
ratchet merge-base, ESLint e typecheck PASS, baseline/config/scope invariati.

Il dominio Posta vive in `backend/app/modules/posta/` e sotto `/posta`: copia in
sola lettura delle caselle PEC/email (worker `posta-worker`, originali nel volume
`posta-data`, indice in PostgreSQL). E distinto da `communications`, che invia e
riceve le PEC dei tributi. Contratto: `domain-docs/posta/docs/README.md`.

Il dominio Dotazioni vive in `backend/app/modules/dotazioni/` e nel frontend
unico sotto `/dotazioni`. Gestisce beni operativi, assegnazione a `OrgUnit`,
custodia su `ApplicationUser` e audit transazionale. Inventory mantiene i
flussi di magazzino; Network resta autorevole sul monitoraggio e Operazioni
sui mezzi. Contratto: `domain-docs/dotazioni/docs/README.md`.

Il cruscotto operatori riutilizza le API Dotazioni per i beni in custodia,
tramite il solo `detail.operator.gaia_user_id`, senza duplicare logica o
inferire custodia dall'assegnazione tecnica Network. Verifiche in
`domain-docs/dotazioni/docs/CRUSCOTTO_VALIDATION.md`.

> Regola repository
> Il backend GAIA e un monolite modulare. Nuovo codice backend di dominio va creato in `backend/app/modules/<modulo>/`.
> I path legacy fuori da `app/modules/` sono compatibilita temporanea e non sono piu destinazione primaria per nuove feature.

## 1. Scopo

La piattaforma **GAIA** e una web application interna progettata per:

- acquisire dal NAS Synology utenti, gruppi, cartelle condivise e ACL
- calcolare i permessi effettivi per utente e cartella
- consentire consultazione e revisione degli accessi
- supportare i capi servizio nella validazione
- produrre report per audit e bonifica
- monitorare la rete LAN
- gestire un inventario IT condiviso con il monitoraggio di rete
- integrare automazioni catastali dedicate
- governare layer GIS trasversali con PostGIS come fonte ufficiale, QGIS come
  client tecnico e NAS shapefile come backup/export versionato
- gestire anagrafiche soggetti e documenti correlati

Il sistema, nel MVP, è **read-only rispetto al NAS**:
- legge
- analizza
- normalizza
- mostra
- esporta

Non modifica automaticamente i permessi del NAS.

---

## 2. Architettura logica

Il sistema e composto da questi macro-componenti:

### 2.1 Frontend
Interfaccia web per:
- login
- consultazione dashboard
- navigazione utenti/cartelle
- revisione accessi
- export report

Tecnologie:
- Next.js
- React
- TailwindCSS 3.4.13, con plugin diretto in `frontend/postcss.config.js`;
  il passaggio a Tailwind 4 richiede una migrazione esplicita di PostCSS e degli stili.
- TanStack Table

Path repository:
- `frontend/`

Il contratto TypeScript condiviso mantiene `frontend/src/types/api.ts` come
facciata pubblica compatibile. Le definizioni sono organizzate per dominio in
`frontend/src/types/api/` (`platform`, `organigramma`, `presenze`, `wiki`,
`network`, `utenze`, `elaborazioni`); i domini più estesi possono avere
sotto-moduli `base` e `operations`. Gli import tra moduli sono espliciti quando
un contratto attraversa un confine di dominio.

Anche il client HTTP condiviso mantiene il contratto pubblico `@/lib/api`
tramite `frontend/src/lib/api/index.ts`. Trasporto, domini applicativi e gruppi
operativi estesi vivono in moduli separati sotto `frontend/src/lib/api/`; i
client dipendono direttamente da `core.ts` e non reimportano la facciata, cosi
da evitare cicli e rendere esplicita la ownership delle chiamate.

---

### 2.2 Backend API
Espone API REST per tutti i moduli applicativi.

Tecnologie:
- FastAPI
- SQLAlchemy
- Alembic
- Pydantic
- Paramiko
- python-nmap
- APScheduler

Modello architetturale:
- **monolite modulare**
- un solo servizio backend
- un solo database
- moduli logici separati nel codice

Il modulo trasversale `gis` vive in `backend/app/modules/gis` e governa
catalogo, permessi layer, annotazioni, change request, export metadata e audit.
Il catalogo operativo e disponibile in frontend su `/gis/catalogo`, con pannello
permessi per i layer gestibili e pannello annotazioni governate per layer
visibili. Lo stesso catalogo espone il pannello change request per proporre,
revisionare e applicare modifiche sui layer ufficiali: Catasto resta no-op,
mentre i layer PostGIS non Catasto con opt-in controlled edit possono ricevere
apply reale auditato. La governance QGIS Desktop e pubblicata da
`/gis/qgis/governance`
come policy SQL admin-only per ruoli DB, view read-only e profili edit
controllati. Nel frontend `GIS Platform` e pubblicato in home e nel module
switcher/sidebar come modulo autonomo `gis`; l'accesso applicativo usa il flag
nativo `application_users.module_gis`, esposto da auth/admin e gestibile dalla
pagina `Utenti GAIA`. Le API continuano a filtrare i layer tramite permessi GIS.
Non sostituisce il GIS Catasto esistente: `/catasto/gis` resta il workspace di
dominio per popup, search, WFS AdE, selezioni e logiche Catasto. Il confine
completo e descritto in `docs/GIS_PLATFORM_ARCHITECTURE.md`.

Il router della GIS Platform mantiene `app.modules.gis.router` come facade
compatibile. Registra prima Scheda territoriale e i proxy QGIS, poi i gruppi
catalogo/runtime, interrogazione e proxy esterni, import Shapefile, layer,
annotazioni, permessi/change request ed export/audit. La facade conserva ordine,
dipendenza dal modulo `gis`, modulo dichiarato degli endpoint e simboli legacy.

Il modulo Utenze mantiene `app.modules.utenze.router` come facade compatibile.
Le route sono registrate nello stesso ordine storico da moduli contigui sotto
`app/modules/utenze/routes/`: import, staging Bonifica, soggetti, documenti e
reporting. Path, operation ID, dipendenze e contratti OpenAPI restano invariati.

Il modulo Network usa lo stesso pattern: `app.modules.network.router` e una
facade compatibile che registra in ordine i router VPN, overview, dispositivi,
tracking, firewall, scansioni e planimetrie. Gli helper sotto `router/helpers/`
separano serializzazione/RDAP, correlazione endpoint, tracking e inferenza,
statistiche traffico, scansioni e copertura Sophos. Restano disponibili dalla
facade i simboli legacy usati da `me` e dai test di integrazione.

Il modulo Presenze mantiene `app.modules.presenze.router` come facade pubblica
compatibile. Le route sono registrate nello stesso ordine storico da moduli
separati per accesso, configurazione, giornaliere, recovery, banca ore, import,
sync, export e dashboard; gli helper dedicati possiedono scheduling,
serializzazione, classificazione e calcoli aggregati. La facade conserva gli
import usati da `me` e Gate Mobile e inoltra i monkeypatch legacy. Questa
riorganizzazione non introduce fallback identitari: il solo mapping valido
resta `presenze_collaborators.application_user_id -> application_users.id`.

Il modulo self-service Me applica lo stesso confine: `app.modules.me.router`
resta la facade pubblica e registra, nell'ordine storico, i gruppi stato e
Presenze, riepilogo, Operazioni e asset. Gli helper condivisi sono concentrati
in `router/common.py`; import privati e monkeypatch legacy continuano a essere
inoltrati dalla facade senza modificare i 17 path, auth o modelli OpenAPI.

Il router Catasto per le elaborazioni massive anagrafiche mantiene
`app.modules.catasto.routes.anagrafica` come facade package. Normalizzazione,
upload, persone e intestatari, matching, resolver live/autoritativi, execution,
export e route job/distretto hanno ownership separate; la facade conserva
ordine delle 13 operazioni, contratti OpenAPI, modulo dichiarato degli endpoint
e punti di monkeypatch legacy.

Struttura interna canonica:

```text
backend/app/
  modules/
    core/
    accessi/
    anagrafica/
    utenze/
    network/
    inventory/
    catasto/
    elaborazioni/
    inaz/
    organigramma/
```

Nota:
- la directory fisica del backend e `backend/`
- il backend non rappresenta piu il solo modulo Accessi
- per il dominio anagrafico possono coesistere namespace runtime `anagrafica` e `utenze`

---

### 2.3 Database
Persistenza di:
- utenti applicativi
- utenti NAS
- gruppi NAS
- shared folder
- ACL raw
- permessi normalizzati
- permessi effettivi
- review
- snapshot

Tecnologia:
- PostgreSQL

---

### 2.4 Worker e servizi specializzati

#### NAS Connector
Modulo backend dedicato alla connessione SSH verso il NAS Synology.

Responsabilità:
- esecuzione comandi
- recupero dati raw
- gestione timeout/errori
- parsing output

Canali previsti:
- SSH
- comandi di sistema Synology/Linux

#### Network Scanner
Container separato dedicato alla scansione read-only della LAN.

Responsabilita:
- ping scan
- port scan sugli host attivi
- fallback ARP scan con scapy
- schedulazione periodica

#### Catasto Worker
Container separato per le automazioni browser-based del modulo Catasto.

Responsabilita runtime attuali:
- login, session recovery e navigazione SISTER
- flusso visure per immobile
- flusso visure per soggetto PF/PNF
- gestione CAPTCHA OCR, esterno e manuale
- produzione artifact diagnostici per richiesta
- produzione report batch JSON/Markdown

---

## 3. Architettura fisica

## 3.1 Servizi containerizzati

L’applicazione gira tramite Docker Compose con questi servizi:

- `frontend`
- `backend`
- `platform-scheduler`
- `gate-mobile-sync`
- `presenze-worker`
- `postgres`
- `nginx`
- `elaborazioni-worker-visure`
- `elaborazioni-worker-exports`
- `elaborazioni-worker-runtime`
- `elaborazioni-worker-ruoli-incass`
- `elaborazioni-worker-ruoli-inbollettini`
- `elaborazioni-worker-poste`
- `elaborazioni-worker-autodoc`
- `scanner`
- `arp-helper`

### Flussi operativi CED <-> locale

Per l'ambiente CED il repository adotta come default una strategia Git-based con build remota:

- le modifiche applicative vengono prima committate in locale e pushate sull'upstream della branch corrente
- il deploy applicativo esegue `git pull --ff-only` sul server CED e verifica che lo SHA remoto coincida con lo SHA locale richiesto
- le immagini Docker vengono buildate direttamente sul server CED, riusando la cache remota ed evitando il trasferimento completo delle immagini via SSH/SCP
- il file env runtime remoto viene riallineato a partire dal file locale scelto per il deploy
- lo stack viene rilanciato con `docker compose up -d --no-build` dopo la build remota
- la modalita legacy `DEPLOY_BUILD_MODE=archive` resta disponibile come fallback: build locale, trasferimento artefatti via SSH/SCP, `docker load` remoto e rilancio dello stack

Per il database sono previsti due flussi separati:

- `push-local-db-to-ced.sh`: restore distruttivo del DB locale sul server CED
- `pull-ced-db-to-local.sh`: restore distruttivo del DB CED in locale
- `pull-ced-db-to-local-slim.sh`: sync mirata dal CED al locale solo per tabelle operative cambiate

La sync slim non effettua merge applicativo; il livello di consistenza e tabellare:

- confronto tramite firme lightweight remoto/locale
- dump remoto `data-only` delle tabelle cambiate
- `TRUNCATE ... CASCADE` locale e restore dei soli dati di quelle tabelle

Questo approccio evita di trasferire in locale i dataset bulk piu pesanti quando servono soprattutto:

- utenti e permessi applicativi
- configurazioni credenziali
- job, run, selection e metadati operativi

---

## 3.2 Ruolo dei servizi

### frontend
Serve la web app e consuma le API del backend.
Nel `docker-compose.yml` il build del frontend usa temporaneamente `network: host`
per il solo stage di build, per mitigare errori DNS del builder Docker osservati
su fetch NPM verso `registry.npmjs.org`; a regime il fix va spostato sulla
configurazione DNS del daemon Docker host, cosi da ripristinare un build Compose
portabile senza dipendenze dal networking host.

### backend
Espone API, applica auth condivisa, coordina i moduli e usa router separati per dominio.
All'avvio esegue un bootstrap admin idempotente basato su `BOOTSTRAP_ADMIN_*`
quando la tabella `application_users` e disponibile, cosi lo stack locale
mantiene sempre un utente applicativo iniziale utilizzabile.
All'avvio riallinea anche il catalogo `sections` e i default per ruolo dei moduli
quando la tabella `sections` e disponibile, evitando `403` dovuti a nuove aree
applicative presenti nel codice ma non ancora bootstrapate nel database locale.
I quattro processi Uvicorn sono esclusivamente HTTP: il lifespan non registra
APScheduler. Tutti i trigger periodici applicativi sono posseduti dal servizio
singleton `platform-scheduler`, costruito dalla stessa immagine backend. Questo
servizio sostituisce il precedente runner dedicato al solo export GIS e registra
anche i trigger Catasto, Elaborazioni, Presenze, Network, Utenze e Wiki.
I job monitorabili non vengono piu eseguiti nel processo web: le API
creano o riaccodano record persistenti e i container tecnici dedicati
li prelevano dal database, isolando le elaborazioni massive dai worker Uvicorn.
La separazione minima corrente e:

- `elaborazioni-worker-visure`: test connessione SISTER, run AdE, bulk search catastali e batch visure
- `elaborazioni-worker-exports`: soli export per distretto e per comune (anche multipli), indipendenti da visure e ricerche massive
- `elaborazioni-worker-runtime`: job Capacitas e import REGISTRY (`runtime`)
- `elaborazioni-worker-ruoli-incass` / `elaborazioni-worker-ruoli-inbollettini`: export Excel settimanale dei ruoli Capacitas su Google Drive (snapshot datati, nessuna coda DB)
- `elaborazioni-worker-poste`: soli job Poste Online e relativo scraping Playwright
- `elaborazioni-worker-autodoc`: sync massiva AUTODOC mezzi

La coda Presenze usa claim `FOR UPDATE SKIP LOCKED`, lease con heartbeat,
retry/backoff e `lease_generation` come fencing token. Gate Mobile e un servizio
periodico Compose e non entra piu nel container `backend` tramite timer host.
Visure applica un cap configurabile alle sessioni browser concorrenti prima dei
budget CPU, memoria e PID. I valori e il rollout sono documentati in
`docs/WORKER_OPERATIONS_RUNBOOK.md`.

### Presenza utenti GAIA
Per il monitoraggio applicativo degli utenti autenticati e stato introdotto un meccanismo MVP di presenza basato su heartbeat:

- il frontend invia un heartbeat autenticato all'apertura pagina, ai cambi route, su alcune azioni funzionali esplicite e ogni 60 secondi
- il backend aggiorna una singola riga `user_presence` per utente con `last_seen_at`, `last_path`, `last_route_label`, `last_module_key`, `last_action_label`, piccola history di route/azioni recenti e stato visibile/nascosto della scheda
- la home admin espone il widget "attivi negli ultimi 15 minuti"
- la pagina admin `/gaia/users/attivita` mostra elenco utenti recenti, ultimo modulo/pagina visitato e ultima azione applicativa rilevata

Vincolo esplicito:
- questa vista rappresenta attivita recente applicativa, non "online reale" in senso websocket o session-presence server-side

### Avvisi sincronizzazioni nella home

`HomeSyncAlerts`, montato dal layout radice, attiva il monitor soltanto sulla
route `/` con sessione pronta e ruolo `admin` o `super_admin`. Il componente
legge `GET /elaborazioni/sync-alerts` all'apertura, ogni 30 secondi a scheda
visibile e al ritorno in primo piano. Le richieste hanno timeout di 15 secondi
e non si sovrappongono. Il toast e persistente fino alla chiusura o al recupero;
gli incidenti chiusi restano silenziati durante quella permanenza nella home,
finche scompaiono dal riepilogo. Nuovi incidenti generano un nuovo avviso.

Il backend applica `require_admin_user` ed espone solo ID tecnico del problema,
nome del servizio e messaggio sintetico. Gli operatori non interrogano il
monitor e ricevono 403 se chiamano direttamente l'endpoint. I permessi sulle
azioni e sui monitor di Elaborazioni restano invariati. La lettura non avvia
scraping, non modifica credenziali e non corregge gli stati dei job.
Gli errori di rete del riepilogo hanno un messaggio distinto dalle interruzioni
dei servizi; 401/403 rimuovono gli avvisi gia visualizzati. Catalogo, criteri e
limiti sono descritti in `domain-docs/elaborazioni/docs/SYNC_DASHBOARD.md`.

### Ricerca operativa home
La home usa un layout search-first, simile a una schermata di ricerca centrale: logo GAIA, barra dominante e chip dei domini operativi. La ricerca è limitata ai domini locali `utenze`, `ruolo` e `catasto`.

- Il frontend interroga `GET /api/search?q=...&limit=...` e mostra prima risultati di dominio, poi scorciatoie di navigazione; il backend mantiene anche l'alias interno `GET /search` per compatibilita con i test e i client diretti.
- La casella della home invia `suggestions=true`: gli avvisi entrano nei suggerimenti solo se la query contiene almeno sei cifre consecutive; un codice avviso esatto restituisce direttamente gli avvisi corrispondenti. Topbar, modale estesa e SERP cercano sempre in tutte le fonti. Una nuova digitazione annulla la richiesta precedente.
- Il backend usa il modulo trasversale `backend/app/modules/search/`, applica i moduli abilitati dell'utente e interroga solo dati locali gia persistiti.
- I risultati sono normalizzati con `module`, `type`, `title`, `subtitle`, `description`, `href`, `score` e `metadata`, cosi la home puo aprire direttamente schede soggetto, avvisi Ruolo, particelle e documenti Catasto.
- Il frontend raggruppa i risultati nell'ordine operativo `Utenze`, `Ruolo`, `Catasto`: una ricerca per nome, cognome, codice fiscale o partita IVA mostra quindi prima l'utenza collegata e solo dopo avvisi di pagamento e risultati catastali. Il ranking interno di ciascun gruppo resta quello restituito dall'API, che antepone i soggetti anagrafici (`subject_person`, `subject_company`) agli altri match dello stesso modulo.
- La ricerca supporta query multi-token sui dati locali: ad esempio `piras al` puo matchare `cognome=Piras` e `nome=Aldo` in Utenze, `nominativo_raw` in Ruolo e denominazioni/intestatari collegati alle particelle in Catasto.
- La stessa logica e disponibile come componente riusabile `OperationalSearchBox`: la home usa la variante `hero`, mentre la `Topbar` delle pagine dentro `AppShell` usa la variante compatta con scorciatoia `Ctrl/Cmd+K`. Entrambe riconoscono coordinate GIS, applicano le stesse scorciatoie, aprono direttamente il risultato univoco e mantengono la priorita `Utenze`, `Ruolo`, `Catasto`.
- Quando la query produce piu risultati o risultati misti, sia home sia topbar aprono la stessa modale estesa e aumentano il limite API da `8` a `30`. La SERP `GET /search?q=...` resta disponibile tramite il pulsante `Vista estesa`: mostra form, conteggi, chip `Tutto`/`Utenze`/`Ruolo`/`Catasto` e card navigabili.
- Il vecchio cruscotto a card e stato ridotto a una riga secondaria `Stato operativo`, alimentata dai summary gia disponibili di Utenze, Ruolo, Catasto e NAS: utenti in anagrafica, anagrafiche anomale, annualita ruolo caricate, particelle a ruolo, particelle `FD`/fuori distretto, distretti ruolo effettivi esclusi `FD` e raggruppamenti non classificati, e dati NAS.
- `Amministrazione GAIA` e trattato come modulo della griglia principale quando l'utente ha ruolo admin/super admin, modulo `accessi` e sezione `accessi.users`; `Attivita utenti GAIA` resta un widget secondario sotto i moduli.
- Le metriche rete come dispositivi connessi e alert aperti non sono piu mostrate nella riga home, per mantenere il focus operativo su `utenze`, `ruolo` e `catasto`.

Vincolo esplicito:
- la ricerca non avvia scraping o chiamate live esterne; per ricerche non presenti nel database locale l'utente deve usare i workflow specifici del dominio.
- la riga `Stato operativo` non deve scaricare liste massive nel browser; deve usare endpoint di summary come `GET /dashboard/summary`, `GET /utenze/stats`, `GET /ruolo/stats`, `GET /ruolo/stats/analytics` e `GET /catasto/indici/overview`.

Moduli logici attuali:
- `accessi`
- `anagrafica`
- `utenze`
- `inventory`
- `network`
- `catasto`
- `inaz`
- `organigramma`
- `elaborazioni` previsto come modulo operativo dedicato per i workflow esecutivi catastali
- `search` come modulo trasversale per la ricerca operativa autenticata in home
- `core`

Pattern runtime rilevanti introdotti nei moduli operativi:
- le dashboard ad alto volume non devono ricostruire KPI scaricando tutte le righe raw nel browser; devono preferire endpoint di summary lato backend
- le liste mensili di dettaglio devono supportare payload "light" con campi minimi per la griglia e demandare i dettagli pesanti a fetch lazy sul record selezionato
- le route lista che possono includere collezioni figlie, come timbrature o eventi, devono prevedere flag espliciti tipo `include_*` per evitare payload e query inutili

Caso applicato nel modulo `presenze`:
- `GET /presenze/dashboard` restituisce in una sola risposta KPI mensili, casi prioritari, collaboratori recenti, storico sync e metadati dello snapshot usati da `frontend/src/app/presenze/page.tsx`
- per gli utenti con visibilita globale il workspace legge `presenze_dashboard_snapshots`, una proiezione mensile aggiornata dal worker soltanto dopo una sync INAZ completata senza errori o collaboratori falliti; una sync incompleta conserva l'ultimo snapshot valido e la risposta lo segnala come stale
- mapping collaboratori e rettifiche manuali delle giornaliere invalidano gli snapshot nella stessa transazione della modifica; gli utenti con visibilita limitata non leggono mai lo snapshot globale e ricevono una proiezione live filtrata sul proprio perimetro
- `/presenze/dashboard/summary` resta disponibile come endpoint legacy per il solo riepilogo mensile
- la ricerca collaboratori della dashboard usa la lista paginata lato server con debounce, invece di scaricare l'intera anagrafica al primo rendering
- `/presenze/giornaliere` supporta `include_punches=false` per il caricamento della matrice mensile
- il dettaglio completo della singola giornata viene caricato on demand tramite `GET /presenze/giornaliere/{record_id}`
- il backend pre-carica le timbrature in bulk solo quando richiesto, evitando query N+1 in serializzazione

Evoluzione pianificata di navigazione:

- `GAIA NAS Control` e `GAIA Rete` convergeranno in un entrypoint frontend comune `GAIA CED`
- nella prima fase `CED` sara un contenitore UI e di navigazione, non un nuovo backend dedicato
- i backend e i permessi restano separati tra `accessi` e `network`

Stato del refactor:
- `network` gia in struttura canonica sotto `app/modules/network`
- `accessi` gia instradato tramite route canoniche sotto `app/modules/accessi/routes`

Regola runtime per job monitorabili:
- tutti i processi lunghi con stato esposto al frontend devono essere implementati preferibilmente tramite coda persistente presa in carico da worker dedicato, o come runtime task tracciati solo quando il carico e compatibile con il processo API
- ogni nuovo worker deve essere dedicato a una sola famiglia di job coerente; non sono ammessi nuovi worker multi-queue che mischiano domini o runtime eterogenei nello stesso loop di polling
- evitare `BackgroundTasks` usati come scheduler principale per job di lunga durata e thread daemon non tracciati, perche dopo restart o riciclo del processo possono lasciare job in stato intermedio senza recovery
- ogni job monitorabile deve prevedere almeno:
  - persistenza progressiva dello stato su DB
  - cleanup degli orfani/stale job dopo restart backend o timeout di inattivita
  - semantica chiara tra interruzione del monitor frontend e prosecuzione del task backend
- `accessi` con entrypoint canonici di modulo per route, modelli, schemi e servizi
- `inventory` presente nel monolite condiviso come modulo dedicato
- il dominio anagrafico espone ancora superfici `anagrafica` e `utenze` per compatibilita
- `catasto` con route implementation canonica e surface di modulo
- `elaborazioni` introdotto come nuovo namespace di transizione per i workflow runtime
- `catasto` mantiene progressivamente le sole superfici di dominio, documenti e provider
- `elaborazioni` centralizza batch, richieste singole, credenziali runtime, CAPTCHA e WebSocket operativi
- il runtime `elaborazioni` supporta richieste visure tipizzate `immobile` e `soggetto`
- il workspace `/elaborazioni/posta-online` salva credenziali cifrate e accoda test login/job raccomandate; il worker runtime entra da `corrispondenza.poste.it/col/archivio.do` con callback verso IdP Poste Business, poi scarica contatti, pagine archivio e dettagli HTML con pacing adattivo, backoff su `429/5xx` e sync completa quando `max_pages`/`max_details` sono `null`
- il runtime distingue esiti terminali `completed`, `failed`, `skipped` e `not_found`
- il service layer operativo associato al dominio catastale sta convergendo su moduli `app/services/elaborazioni_*` con shim legacy `catasto_*`
- il frontend sta convergendo su route canoniche `frontend/src/app/elaborazioni/*` per la parte operativa, lasciando `catasto` come area dati e provider
- per evitare refactor distruttivi su DB e payload, il linguaggio del modulo runtime usa alias `Elaborazione*` sopra i model e gli schema legacy `catasto_*`
- lo stesso criterio e applicato al layer UI con namespace dedicato `frontend/src/components/elaborazioni/*`
- il dettaglio batch runtime, i componenti UI di base e i workspace operativi principali sono ora implementati direttamente sotto `elaborazioni`
- standard UI: le modal di primo livello che aprono workspace o schede complete devono usare un formato largo condiviso (`z-[70]`, overlay `bg-black/45` con `backdrop-blur-sm`, container `max-w-[min(1600px,98vw)]`, `max-h-[95vh]`, `rounded-[28px]`, bordo chiaro e canvas interno `bg-[#f4f7f5]`) per mantenere coerenza cross-modulo tra `utenze`, `catasto`, `ruolo` ed `elaborazioni`
- il dominio `utenze` usa anche un job schedulato ANPR con stato persistito su DB (`anpr_job_runs`, `anpr_check_log`): la coda e filtrata sui soli soggetti `a ruolo` dell'anno operativo, con hard cap giornaliero da `.env`, retry dei `not_found_anpr` governato da configurazione temporale e KPI sintetici esposti nella dashboard utenze
- il monitor operativo di questo job vive anche nel modulo `elaborazioni` tramite route dedicata frontend `/elaborazioni/anpr` e summary backend `/elaborazioni/utenze-anpr/summary`, cosi il tracciamento esecutivo resta nel workspace dei job; il summary espone sia le ultime esecuzioni dettagliabili sia i totali storici delle operazioni ANPR
- il backend non espone piu alias runtime sotto `/catasto`; le route operative canoniche sono solo sotto `/elaborazioni`
- gli helper tecnici condivisi tra dominio `catasto` e runtime `elaborazioni` sono stati spostati in `backend/app/modules/shared/` per evitare dipendenze inverse sul dominio
- per la sync WhiteCompany, il rilancio di una singola entity date-aware riusa il range persistito nell'ultimo `wc_sync_job` se l'utente non passa un nuovo intervallo esplicito
- ogni `wc_sync_job` persiste anche un `report_summary` finale in `params_json` con range usato, totale sorgente, contatori, durata ed eventuale preview errori, riusato dalla UI operativa
- il job automatico `whitecompany_operazioni_live_sync` mantiene aggiornate le entity operative `reports`, `taken_charge`, `warehouse_requests` e `refuels`: e registrato come cron orario al minuto `0`, nella finestra configurabile `WC_SYNC_OPERAZIONI_LIVE_START_HOUR`-`WC_SYNC_OPERAZIONI_LIVE_END_HOUR` con default `06:00`-`21:00` in `Europe/Rome`; il toggle ON/OFF resta visibile nella dashboard `/elaborazioni` nella sezione `Autosync automatici`
- `taken_charge` e `refuels` hanno una precondizione esplicita sulla base mezzi locale: se il run non include `vehicles` e non esistono mezzi gia sincronizzati, `POST /elaborazioni/bonifica/sync/run` rifiuta la richiesta con errore applicativo invece di lanciare import inevitabilmente inconsistenti
- la sync `vehicles` e ora idempotente anche quando il mezzo esiste gia per `plate_number` o `wc_vehicle_id`: il servizio riallinea il record esistente e isola gli errori per-record con savepoint, evitando di lasciare la sessione SQLAlchemy in `PendingRollback`
- la sync `refuels` usa ora una risoluzione per-mezzo: parte dai mezzi locali, interroga `GET /vehicles/search` per ottenere l'id White da passare come `filter_code[]` e legge la datatable filtrata del registro rifornimenti, evitando il fetch massivo di dettagli `edit/{id}` che mandava il job in stale
- la sync `refuels` WhiteCompany salva ora gli eventi operativi in `wc_refuel_event` anche quando il provider non espone `liters/total_cost/station_name`; i dettagli economici restano completati dall'import Excel `Transazioni flotte`, che usa `Identificativo -> fuel_card.codice` e la storia `fuel_card_assignment_history` per riconciliare carta, operatore e rifornimento WhiteCompany senza assumere che la carta resti sempre allo stesso driver
- le entity `users` e `consorziati` usano un fetch dettagli White in concorrenza controllata e una soglia stale dedicata (`WC_SYNC_USER_DETAIL_CONCURRENCY`, `WC_SYNC_USER_STALE_JOB_MINUTES`), per evitare falsi `failed` sui job piu voluminosi del workspace `WhiteCompany Sync`; il runtime utenti e ora role-based: `users` interroga solo i ruoli WhiteCompany configurati (`WC_SYNC_USERS_ROLE_IDS`) invece del full scan globale, `consorziati` usa il ruolo dedicato (`WC_SYNC_CONSORZIATI_ROLE_ID`), con deduplica per `wc_id`, tuning di default a `16` richieste dettaglio concorrenti, stale timeout `360` minuti e delay ridotti (`WC_SYNC_REQUEST_DELAY_MS=100`, `WC_SYNC_DETAIL_DELAY_MS=25`) per gestire meglio i volumi >10k utenti
- i job `wc_sync_job` rimasti `running` dopo un restart del backend vengono marcati automaticamente come `failed` alla prima lettura di `sync/status` o a un nuovo `sync/run`, con dettaglio esplicito di job orfano, cosi il workspace frontend riabilita subito l'azione `Rilancia` senza attendere la soglia stale
- la dashboard `Operazioni` espone ora ricerca rapida live sui pannelli `mezzi`, `attivita`, `segnalazioni` e `pratiche`: dopo 3 caratteri interroga i list endpoint esistenti con `search`, mostra i primi risultati e supporta match anche sul contenuto testuale (`notes`, `text_note`, `description`, numerazioni e riferimenti principali)
- la vista `/operazioni/mezzi` adotta ora un layout responsive dedicato: desktop con hero metriche e card del parco mezzi, mobile con lista compatta stile mini-app; il CTA di creazione resta solo visuale finche non verra cablato un vero flusso `Nuovo mezzo`
- la hero di `/operazioni/mezzi` ospita anche il CTA `Importa transazioni flotte`, che apre la modale di upload `.xlsx` per completare i `vehicle_fuel_log` da file Excel quando WhiteCompany non espone i dettagli economici del rifornimento
- il workspace `/elaborazioni` ospita anche il pannello operativo `AUTODOC mezzi`: legge l'ultimo job `autodoc_vehicle_details`, lo inserisce nel riepilogo `Operazioni in corso` quando e `queued/running` e permette il lancio delle modalita `sync completa` o `solo URL noti` senza uscire dal dashboard elaborazioni
- roadmap piattaforma: e pianificata la convergenza delle superfici frontend `nas-control` e `network` nel nuovo namespace `ced`, con target `/ced/nas/*` e `/ced/rete/*`, lasciando inizialmente invariati router backend, modelli permessi e cataloghi sezione
- refactor pianificato: `catasto` evolve verso aggregazione dati, `elaborazioni` diventa il modulo runtime per batch, CAPTCHA, worker orchestration e stato avanzamento

### postgres
Salva i dati persistenti della piattaforma.

### nginx
Fa da reverse proxy:
- instrada traffico frontend
- proxy API backend
- gestisce headers e timeouts

`nginx/server-routes.conf` condivide il routing applicativo. Lo stack base
resta HTTP; l'override opzionale `docker-compose.mcp-tls.yml` aggiunge HTTPS
con certificato/chiave PEM esterni e TLS 1.2/1.3. Le route MCP, i metadata
OAuth e la pagina consenso su HTTP reindirizzano con `308` all'origin
`GAIA_MCP_HTTPS_ORIGIN`; il traffico GAIA ordinario resta disponibile su
entrambi gli schemi. Il proxy HTTPS inoltra i path connector senza il rewrite
API generico, al listener interno `gaia-mcp-connector:8769`.
Configurazione, matrice test e limiti: `domain-docs/mcps/HTTP_HTTPS_GATEWAY.md`.

Stato CED verificato al 2026-10-06: `gaia.lan` su `192.168.1.110` e
Nginx host HTTP 80 verso il container su 8080; nessun listener 443/8443.
CA dedicata e certificato server verificati, chiave conservata soltanto sul
server. Gateway Compose non distribuito: il checkout contiene hotfix da
preservare e non ha client OAuth/dataset sintetico nei percorsi previsti.
Nginx host serve anche TETI e GaTe Mobile: un rilascio mirato deve rispettare
tali virtual host e richiede test/reload con sudo. Stato e gate:
`domain-docs/mcps/CURRENT_STATUS_2026-10-06.md`.

La login monta `LoginHelpLinks`, che mostra download della CA solo se il
manifest pubblico corrisponde al pin previsto in `frontend/src/lib/gaia-ca.ts`.
Gli asset di `frontend/public/gaia-ca/` sono generati e ignorati da Git,
inclusi nella build frontend, senza chiavi private. Errori manifest/rete
nascondono solo i download, non alterano login o recupero password.
Il manifest e i checksum non sostituiscono la verifica indipendente CED.

La successiva release MCP separata non modifica i container GAIA:
`config/mcps/lan-release/compose.yml` avvia soltanto il connector su
loopback 8769, con rete Docker GAIA esterna e immagine fissata per ID.
L'env backend e letto sul server e sovrascritto dai default OAuth false;
config/dataset readonly, directory OAuth/audit separate, nessuna migration.
La nuova immagine contiene lo snapshot app versionato e l'hardening assente
nell'immagine backend operativa. Stato 404 e isolamento verificati sul CED;
HTTPS/consenso/client ancora da completare. Procedura e rollback dedicati:
`domain-docs/mcps/LAN_ISOLATED_RELEASE_2026-10-06.md`.

### scanner
Esegue la scansione LAN del modulo GAIA Rete e persiste snapshot, dispositivi e alert.

### arp-helper
Servizio tecnico host-side di supporto al modulo Rete per recuperare informazioni
ARP quando i container non vedono direttamente la neighbor table dell'host.

---

## 4. Flusso dati principale

## 4.1 Sync NAS

1. l’admin avvia una sincronizzazione
2. il backend crea uno snapshot
3. il NAS connector si collega via SSH
4. esegue comandi per utenti, gruppi, membership, shared folders, ACL
5. salva il dato raw
6. normalizza il dato
7. calcola i permessi effettivi
8. chiude lo snapshot

---

## 4.2 Consultazione

1. l’utente applicativo effettua login
2. il frontend richiama le API
3. il backend legge dal database
4. la UI mostra dati filtrabili e paginati

---

## 4.3 Review

1. il reviewer consulta i permessi del proprio ambito
2. seleziona utente/cartella
3. inserisce decisione e nota
4. il backend salva la review
5. il sistema mantiene lo storico decisionale

---

## 4.4 Export

1. l’utente applicativo seleziona filtri
2. il frontend richiama endpoint export
3. il backend genera CSV/XLSX
4. il file viene scaricato

---

## 5. Modello di dominio

## 5.1 Entità applicative

### ApplicationUser
Utenti che accedono alla piattaforma.

Ruoli:
- admin
- reviewer
- viewer

---

## 5.2 Entità NAS

### NasUser
Utente presente sul NAS.

### NasGroup
Gruppo presente sul NAS.

### NasUserGroup
Relazione utente-gruppo.

### Share
Cartella condivisa del NAS.

---

## 5.3 Entità di audit

### Snapshot
Fotografia di una sincronizzazione.

### RawAclEntry
Contiene il testo raw delle ACL recuperate dal NAS.

### PermissionEntry
Permesso normalizzato derivato dal parsing ACL.

### EffectivePermission
Permesso finale calcolato per utente-cartella.

### Review
Decisione di validazione registrata da un reviewer/admin.

### NetworkScan
Snapshot di rete generato dal modulo GAIA Rete.

### NetworkDevice
Dispositivo rilevato in scansione LAN.

### NetworkAlert
Evento operativo generato da variazioni o anomalie di rete.

### FloorPlan
Planimetria associata a sede/piano.

---

## 6. Regole di business

## 6.1 Origine dei permessi
I permessi possono derivare da:
- assegnazione diretta all’utente
- assegnazione ai gruppi di appartenenza

---

## 6.2 Priorità
Ordine logico di priorità:
1. deny
2. allow diretto utente
3. allow da gruppo

---

## 6.3 Regole di semplificazione MVP
Per il MVP:
- `write` implica `read`
- il sistema deve produrre una `source_summary`
- il sistema deve salvare `details_json` per debugging
- se l’ACL non è perfettamente interpretabile, salvare warning ma non interrompere tutta la sync

---

## 7. Sicurezza applicativa

## 7.1 Access control
L’accesso alla piattaforma è consentito solo ad utenti autenticati.

Ruoli:
- **admin**: pieno accesso
- **ced**: gestione delegata degli account standard in `/gaia/users`, con elenco
  esplicito di moduli assegnabili; nessun accesso o delega NAS/Rete, nessuna
  gestione di account CED/amministrativi, override di sezione o credenziali QGIS.
  L'accesso alla gestione utenti e indipendente da `module_accessi`. Il contratto
  completo e in `domain-docs/accessi/docs/ARCHITECTURE.md`.
- **reviewer**: consultazione + review
- **viewer**: sola consultazione

---

## 7.2 Autenticazione
Metodo:
- login con username/email e password
- ripristino password self-service con link email one-shot, token raw solo nella mail e hash SHA-256 persistito
- JWT access token con scadenza default di 12 ore (`JWT_EXPIRE_MINUTES=720`)

---

## 7.3 Sicurezza operativa
Linee guida:
- accesso consigliato solo da LAN o VPN
- nessun segreto nel codice
- password hashate
- env separati
- logging delle operazioni critiche

---

## 8. Logging e osservabilità

Eventi da loggare:
- login riusciti/falliti
- avvio sync
- esito sync
- parsing warning
- export
- review create/aggiornate
- errori SSH
- errori applicativi

---

## 9. Scelte architetturali principali

## 9.1 Monorepo
Scelta:
- backend e frontend nello stesso repository

Motivazioni:
- maggiore coerenza
- documentazione unica
- docker compose centrale
- avvio più semplice del MVP

---

## 9.4 Quality gates

Scelta:
- tre programmi indipendenti sul perimetro toccato, senza campagne di pulizia
  di massa: coverage `100%` sui file runtime, complexity ratchet, code style
  ratchet

Riferimenti:
- `docs/TEST_COVERAGE_100_PLAN.md`
- `docs/code-quality/`
- `docs/CODE_STYLE.md`

Motivazioni:
- il debito legacy resta visibile e non peggiora
- lint e formatter non sono un sostituto di test o di riduzione della
  complessita
- Ruff e ESLint restano gate di scrittura, non un rewrite dell'albero

---

## 9.2 Snapshot-based audit
Scelta:
- lavorare su snapshot e non su sola lettura volatile

Motivazioni:
- confrontabilità nel tempo
- reporting storico
- revisione riferita a una fotografia precisa

---

## 9.3 Read-only NAS nel MVP
Scelta:
- nessuna modifica automatica dei permessi

Motivazioni:
- ridurre rischio operativo
- evitare danni su ambiente legacy
- favorire prima la comprensione e la validazione

---

## 10. Limiti del MVP

- non gestisce provisioning utenti
- non modifica ACL sul NAS
- non integra Active Directory
- non garantisce pieno supporto a tutte le casistiche ACL complesse Synology senza adattamento sul campo
- non include workflow approvativo enterprise avanzato

---

## 11. Evoluzioni future

Possibili estensioni:
- proposta automatica di bonifica accessi
- applicazione controllata delle modifiche
- integrazione LDAP/AD
- audit automatici schedulati
- notifiche anomalie
- diff tra snapshot
- dashboard compliance per settore

---

## 12. Diagramma testuale ad alto livello

    ```text
    [ Browser Utente ]
            |
            v
    [ Frontend Next.js ]
            |
            v
    [ Nginx Reverse Proxy ]
            |
            +-----------------------> [ Backend FastAPI ] -----------------------> [ PostgreSQL ]
                                            |
                                            |
                                            v
                                    [ NAS Connector via SSH ]
                                            |
                                            v
                                    [ Synology NAS ]

13. Repository structure
    GAIA/
    ├── README.md
    ├── docker-compose.yml
    ├── docker-compose.override.yml
    ├── modules/
    │   ├── accessi/
    │   │   ├── backend/
    │   │   ├── frontend/
    │   │   └── docs/
    │   ├── network/
    │   └── inventory/
    ├── nginx/
    ├── scripts/
    └── .github/


## Integrazione Presenze GATE — 2026-10-01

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


### Turnisti — confini dopo le slice di qualità

`services/day_classification.py` possiede il risultato immutabile condiviso
da classificazione ordinaria e turni; `schedule_engine` ne mantiene il re-export.
Le assegnazioni sono registrate dalla registry canonica `app.db.base`.
`DailyOperationalControls` coordina buono giornaliero e range turnista mantenendo
permessi distinti e callback di aggiornamento record/mese. Maturazione e audit
restano nei servizi Presenze; nessun contratto di trasporto cambiato.
Evidenze: `domain-docs/presenze/docs/TURNISTI_COMPLEXITY_SLICES_2026-10-05.md`.

## Communications — 2026-11-03

Outbox trasversale in backend/app/modules/communications, worker SMTP/IMAP
autonomo e snapshot privati. Ruolo fornisce identità/eleggibilità/PDF; i trasporti
non conoscono le formule tributarie. API HTTP accodano soltanto job.
[Architettura dettagliata](communications/ARCHITECTURE.md),
[modello dati](communications/DATA_MODEL.md),
[confini di sicurezza](communications/SECURITY.md). Coordinamento PostgreSQL
con le prenotazioni Posta Online. Dal 30 novembre il backend riconosce le raccomandate già spedite e prenota separatamente PEC ed email per lo stesso avviso. Il gateway instrada le pagine di prova e le rispettive API verso servizi e database di collaudo dedicati.

Chiusura Communications: [verifica finale e matrice test](communications/FINAL_REVIEW.md)
e [avanzamento](communications/PROGRESS.md). Nessuna nuova feature o modifica
architetturale durante la chiusura; rilascio non eseguito.

Il rilascio mirato CED del 4 novembre preserva il monolite e attiva il worker
autonomo con ruolo DB ristretto, pausa globale e trasporto disabilitato.
Backend/frontend/worker healthy; configurazione, collaudo e stato nel
[report operativo](communications/DEPLOYMENT_REPORT_2026-11-04.md).

Dal ciclo del 12 novembre il body può contenere blocchi versionati per logo,
testi, elenchi e link HTTPS fissi. API e worker condividono validazione e
rendering; il trasporto produce alternative testo/HTML e logo CID, mantenendo
il PDF separato. Nessuna migrazione: il formato resta nel campo body esistente.
[Contratto, test e rilascio](communications/RICH_TEMPLATES_2026-11-12.md).

## Accessi ICATASTO nel messaggio — 17 novembre 2026

Implementazione rilasciata sul CED il 17 novembre: resolver Ruolo condiviso fra anteprima e bozza email/PEC; precedenza snapshot PDF, recupero da archivio univoco per CF valido solo se manca. Provenienza visibile, PDF/payload invariati, corpo persistito nella bozza senza aggiornamenti automatici successivi. [Contratto, matrice test e limiti dei gate](communications/ARCHIVE_PORTAL_ACCESS_2026-11-17.md). Deploy mirato completato; nessun invio reale.
