# GAIA GIS Platform - QGIS Desktop Runbook

> Data: 2026-07-15.
> Scope: uso sicuro di QGIS Desktop con PostGIS come sorgente ufficiale.

## Principio Operativo

QGIS Desktop e un client tecnico. La sorgente ufficiale resta PostGIS; gli
shapefile NAS sono solo export/backup versionati e non devono essere modificati
come dato vivo.

## Apri in QGIS (percorso normale per gli utenti)

`POST /gis/qgis/ready-project`, pulsante **Apri in QGIS** in cima a `/gis/catalogo`
(e in `/gis/strumenti` per gli amministratori), restituisce `Mappe-GAIA.qgz`:
doppio clic, nessuna configurazione. `/gis/strumenti` è riservato ad admin e
super admin: gli altri utenti non lo vedono nel menu e vengono portati al catalogo.

- Crea o ruota il ruolo personale `gaia_qgis_u_<user_id>` e ne scrive la password
  **nel file**. È una scelta esplicita del 2026-12-16: semplicità d'uso in cambio
  di un file da trattare come riservato.
- La password scade dopo 90 giorni (`VALID UNTIL`). Ogni pressione la ruota: vale
  solo l'ultimo file, anche per chi usa una connessione QGIS configurata a mano.
- Il ruolo legge solo le view `gis_qgis` dei layer PostGIS visibili all'utente.
  `cat_dui_2026_current` è sempre esclusa dall'accesso Desktop perché contiene
  codice fiscale, intestatario e telefono.
- `ruolo_particelle_mappa` («Particelle a ruolo», 2022-2025) contiene invece, per scelta
  esplicita del 2026-12-16, nominativo, codice fiscale e importi. Nasce senza permessi:
  oltre agli amministratori la vede solo chi riceve un permesso personale. È marcata
  `qgis.mode=not_published` + `ready_project=true`: entra nel file pronto ma resta fuori
  da QGIS Server, proxy OGC, SQL di governance ed esportazioni shapefile. Mostra solo le
  righe di ruolo collegate a una particella corrente (97% nel 2025, 92% nel 2022).
  Aggiungere un anno richiede una nuova migrazione della vista e `RUOLO_YEARS`.
- Sfondi: OpenStreetMap (acceso all'apertura) e satellite Esri World Imagery, gli stessi
  della mappa web, in un gruppo esclusivo. Il PC deve raggiungere
  `tile.openstreetmap.org` e `services.arcgisonline.com`.
- File perso o condiviso: in `/gaia/users`, scheda **Mappe**, `Blocca il file già scaricato`.
  La persona può crearne uno nuovo con «Apri in QGIS»; per impedirlo togliere le mappe o
  il modulo GIS.
- Assegnare le mappe: GIS → **Chi vede le mappe** (`/gis/amministrazione`), che elenca le
  persone attive con il numero di mappe (`GET /gis/users/maps`, solo amministratori), oppure la scheda
  **Mappe** dell'utente. Ogni spunta si salva subito con `PUT /gis/users/{id}/maps` (permesso
  personale di sola consultazione). «Dai tutte le mappe di base» esclude quelle con dati
  personali, che chiedono conferma. Le mappe già aperte a tutto il ruolo non si possono
  togliere alla singola persona: si cambiano in «Strumenti tecnici → Mostra le impostazioni avanzate».
- Ogni file creato è registrato in audit (`qgis.ready_project_created`), senza password.
- Se PostgreSQL ha `ssl=off` i dati viaggiano in chiaro: usare solo in LAN o VPN.
- I layer RAS/AdE non sono inclusi. `authcfg=gaia_oauth`, usato da
  `GET /gis/qgis/project`, non è configurabile in QGIS: gli ID di autenticazione
  devono avere esattamente 7 caratteri alfanumerici.
- QGIS 3.40 può chiudersi (1-3% delle prove) caricando più layer PostGIS in
  parallelo, anche con progetti salvati da QGIS stesso: riaprire il file.

Il resto del documento descrive il percorso manuale per i tecnici.

## Ruoli Database

La piattaforma GIS genera una policy SQL da:

```http
GET /gis/qgis/governance
```

L'endpoint e admin-only e restituisce:

- schema pubblicabile `gis_qgis`;
- ruoli gruppo NOLOGIN `gaia_gis_qgis_reader`, `gaia_gis_qgis_editor`,
  `gaia_gis_qgis_admin`;
- view read-only per layer PostGIS attivi;
- grant edit solo su layer non Catasto con metadata QGIS `editable=true` e
  `edit_policy=controlled`;
- SQL completo da revisionare ed eseguire sul database PostgreSQL.

I ruoli LOGIN Desktop si gestiscono da `/gaia/users`: salvare prima il modulo
GIS dell'utente, poi aprire la scheda `Mappe` → `File per QGIS` → `Solo per i
tecnici` per creare una nuova password. GAIA crea un ruolo `gaia_qgis_u_<user_id>` dedicato e
mostra la password solo nella risposta di generazione; non viene salvata
dall'applicazione né inclusa nel progetto.

Il ruolo Desktop e sempre `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE` e
read-only. Riceve `SELECT` soltanto sulle view `gis_qgis` dei layer visibili
all'utente in GAIA. La disabilitazione dal pannello o del modulo GIS imposta
`NOLOGIN`, revoca i grant e termina le sessioni PostgreSQL aperte; le modifiche
ai permessi dei layer, alla loro pubblicazione o al ruolo GAIA riallineano i
grant. La cancellazione dell'utente revoca prima il login PostgreSQL.

L'abilitazione richiede un account GAIA attivo, il modulo GIS salvato e almeno
un layer PostGIS pubblicato e visibile all'utente. La gestione da `/gaia/users`
richiede i privilegi amministrativi di Accessi. Se il backend non e collegato
a PostgreSQL, lo stato viene riportato come disabilitato e la creazione delle
credenziali risponde con `503`: non vengono create credenziali locali o
simulazioni SQLite.

Conservare la password nel gestore credenziali QGIS della postazione. In caso
di perdita usare `Crea password QGIS` nella scheda utente e distribuire la
nuova password tramite canale autorizzato. L'accesso Desktop supportato dalla
pagina utenti e in sola lettura; l'editing controllato resta governato dal
workflow SQL descritto sopra e non viene assegnato da questa interfaccia.

## Connessione QGIS

1. Aprire QGIS Desktop.
2. Creare una connessione PostgreSQL/PostGIS verso il database GAIA.
3. Usare un ruolo LOGIN dedicato `qgis_*`, mai l'utente applicativo backend.
4. Caricare i layer dalle view read-only dello schema `gis_qgis`.
5. Verificare che i layer Catasto risultino read-only.
6. Salvare eventuali progetti `.qgz` in percorso controllato e referenziabile
   dal catalogo layer, non dentro export NAS shapefile.

## Progetto QGIS Unico

La GIS Platform genera un progetto `.qgz` unico per l'utente corrente. Host,
porta e database PostGIS sono inclusi nel progetto; la password resta esclusa
e QGIS richiede le credenziali personali dell'utente `gaia_qgis_u_*` quando necessario:

```http
GET /gis/qgis/project
```

La UI non espone più questo download: usa `Apri in QGIS`. L'endpoint resta per i
tecnici.

L'archivio `.qgz` contiene:

- `gaia-gis-platform.qgs`, progetto QGIS con gruppi per workspace;
- `manifest.json`, elenco dei layer inclusi e policy di esclusione;
- `README_QGIS.txt`, istruzioni operative per aprire il progetto.

Regole di inclusione:

- solo layer attivi e visibili all'utente;
- layer PostGIS con colonna geometrica e layer territoriali esterni WMS;
- solo layer con colonna geometrica configurata;
- esclusione di layer `postgis_staging`, registry applicativi e metadata
  `qgis.mode=not_published`;
- connessione PostGIS tramite host, porta e database configurati da GAIA;
- layer Catasto read-only;
- eventuali layer editabili solo se il dominio ha policy `controlled` e ruoli
  DB coerenti.

### Layer Territoriali Via Proxy GAIA

I layer del workspace `territorio` sono inseriti come provider WMS che punta a
`GIS_QGIS_PROXY_BASE_URL`, mai agli endpoint remoti RAS o AdE. Il valore deve
essere la base URL HTTPS di GAIA raggiungibile dalle postazioni QGIS, per
esempio `https://gaia.example.local`.

Il progetto usa `authcfg=gaia_oauth` e non contiene token o password. Prima di
aprire il progetto:

1. creare in QGIS una configurazione di autenticazione con ID `gaia_oauth`;
2. configurarla con una credenziale GAIA personale abilitata al modulo GIS;
3. verificare che QGIS raggiunga `GIS_QGIS_PROXY_BASE_URL` via HTTPS;
4. non esportare o condividere il database autenticazioni QGIS.

L'endpoint `/gis/external/{layer_id}/qgis-wms` accetta da QGIS solo `LAYERS`
uguale al layer locale atteso e delega al proxy governato M21. Permessi,
allowlist, cache, timeout e audit degli errori restano quindi applicati.

## Pubblicazione OGC Read-Only

QGIS Server resta sulla rete interna e non deve essere pubblicato direttamente
su internet. Il solo endpoint supportato dai client e il proxy GAIA:

```text
GET /gis/ogc/layers/{layer_id}?SERVICE=WMS&REQUEST=GetCapabilities
GET /gis/ogc/layers/{layer_id}?SERVICE=WMS&REQUEST=GetMap&...
GET /gis/ogc/layers/{layer_id}?SERVICE=WFS&REQUEST=GetCapabilities
GET /gis/ogc/layers/{layer_id}?SERVICE=WFS&REQUEST=GetFeature&...
```

Il client passa un `layer_id` del catalogo, mai l'URL QGIS Server, il path del
progetto o un URL remoto. GAIA verifica autenticazione, `module_gis`,
`can_view`, stato attivo, sorgente PostGIS e `qgis.mode` pubblicabile. Le
capabilities vengono ridotte al solo layer autorizzato. `POST` e WFS-T sono
sempre rifiutati con `400`.

Configurazione ambiente:

```dotenv
GIS_QGIS_SERVER_INTERNAL_URL=http://qgis-server/ows/
GIS_QGIS_SERVER_TIMEOUT_SECONDS=12
GIS_QGIS_PROXY_BASE_URL=https://gaia.example.local
```

`GIS_QGIS_SERVER_INTERNAL_URL` e raggiungibile solo dal backend. Nella rete
Docker usa il nome servizio `qgis-server`; non pubblicare una porta host del
container. Se backend e QGIS Server sono separati, usare la rete VPN CED e una
regola firewall che ammetta solo il backend GAIA. In entrambi i casi
`GIS_QGIS_PROXY_BASE_URL` e la base HTTPS GAIA raggiungibile dai client QGIS.
Configurare inoltre `GIS_QGIS_DESKTOP_PG_HOST`, `GIS_QGIS_DESKTOP_PG_PORT` e
`GIS_QGIS_DESKTOP_PG_DATABASE` con l'indirizzo PostgreSQL raggiungibile dalle
postazioni QGIS. Non usare il nome Docker `postgres` o l'host interno visibile
solo dal backend. Il progetto scaricato usa questi parametri direttamente e
non richiede una definizione locale `pg_service.conf`.

Per l'istanza `gaia.lan`, verificare prima del rilascio che il nome risolva
all'indirizzo del server dalla postazione QGIS e che la porta PostgreSQL `5432`
sia raggiungibile solo dalle reti e dagli utenti autorizzati. Il download del
progetto non prova la connettivita PostGIS: aprire un layer con le credenziali
personali appena abilitate da `/gaia/users`, poi revocare l'accesso e verificare
che una nuova connessione sia rifiutata. Non esporre `5432` indiscriminatamente
su Internet e non inserire password nel progetto o nel manifest.

Il progetto `.qgz` e le capabilities non devono contenere password, token,
credenziali DB o l'URL interno QGIS Server. L'autenticazione client resta nella
configurazione QGIS locale `gaia_oauth`; la scelta tra LOGIN personali e LOGIN
per postazione resta aperta e non e risolta da questo proxy.

Anche il progetto QGIS Server non contiene credenziali: usa
`service=gaia_gis_server`. Il bootstrap genera separatamente
`/srv/qgis/pg_service.conf` con modo `0600`; lo startup lo installa in
`/var/lib/qgis/pg_service.conf` e anche in `/var/www/.pg_service.conf`, perche
il processo FCGI gira come `www-data` e libpq legge `~/.pg_service.conf`.
`PGSERVICEFILE` resta impostato sul path in `/var/lib/qgis`. Il file e un
secret runtime del container, non va copiato nei progetti, esportato o
committato.

Smoke minimo:

1. Eseguire GetCapabilities come utente con `can_view` e verificare un solo
   layer, con URL online sotto `GIS_QGIS_PROXY_BASE_URL`.
2. Eseguire GetMap sullo stesso `layer_id` e verificare `200` e
   `X-GAIA-OGC-Mode: read-only`.
3. Revocare `can_view` e verificare `403` senza chiamata a QGIS Server.
4. Eseguire un GetFeature WFS e verificare che il tipo sia quello governato.
5. Tentare una Transaction WFS via POST e verificare `400`.

Rollback: rimuovere l'accesso client al path `/gis/ogc/layers/` o spegnere il
servizio QGIS Server interno. PostGIS, Martin, catalogo GAIA e proxy WMS
territoriali restano indipendenti. Non applicare automaticamente lo SQL M6 per
effettuare il rollback.

## Pacchetto Offline

Il pacchetto offline ZIP e ammesso solo quando il PC non puo raggiungere il
database GAIA. Deve essere trattato come copia temporanea:

- non sostituisce PostGIS;
- non va reimportato come dato ufficiale senza workflow di validazione;
- deve indicare versione, data export e checksum;
- non contiene annotazioni o change request GAIA.

## Regole Read-Only

- I layer Catasto sono sempre read-only in QGIS.
- I layer senza opt-in esplicito restano read-only.
- Il ruolo `gaia_gis_qgis_reader` deve avere solo `SELECT` sulle view
  pubblicate.
- Le change request e le annotazioni restano in GAIA, non in shapefile.
- L'apply GAIA puo scrivere realmente solo su layer non Catasto con opt-in
  controlled edit; Catasto resta no-op auditato.

## Editing Controllato

L'editing diretto da QGIS e ammesso solo quando tutte le condizioni sono vere:

- layer non Catasto;
- layer attivo e sorgente PostGIS;
- metadata catalogo `qgis.editable=true`;
- metadata catalogo `qgis.edit_policy=controlled`;
- operatore assegnato a ruolo DB editor dedicato;
- dominio proprietario ha definito rollback e audit operativo.

Se una condizione manca, si usa il workflow change request GAIA. Da M20 il
workflow applica realmente la richiesta solo quando il layer non Catasto ha
opt-in controlled edit; negli altri casi produce no-op auditato.

### Primo Opt-In M18

Il primo layer non Catasto registrato con opt-in controlled edit e:

- workspace `rete`;
- domain module `network`;
- layer `rete_condotte`;
- tabella PostGIS `network.rete_condotte`;
- metadata `qgis.mode=controlled_edit`;
- metadata `qgis.editable=true`;
- metadata `qgis.edit_policy=controlled`.

Nel catalogo GIS, il ruolo `viewer` resta read-only. Il ruolo applicativo
`operator` riceve capability GIS `editor`. La governance QGIS genera grant
editor solo per questo layer non Catasto e continua a revocare edit sui layer
Catasto.

## Rotazione Credenziali

- Ruoli LOGIN QGIS personali o per postazione, mai condivisi genericamente.
- Rotazione password a cambio personale o almeno ogni 180 giorni.
- Revoca immediata del LOGIN quando un operatore lascia il ruolo.
- Nessuna password QGIS deve essere committata nel repository.

## Divieti

- Non editare shapefile NAS come sorgente viva.
- Non usare credenziali backend/app per QGIS.
- Non concedere privilegi su tabelle Catasto ufficiali a ruoli editor.
- Non usare `superuser`, owner DB o ruoli migration per attivita QGIS.

## Checklist Operativa

- Eseguire `GET /gis/qgis/governance` come admin.
- Revisionare SQL generato.
- Eseguire SQL in manutenzione controllata.
- Creare ruoli LOGIN `qgis_*` separati.
- Verificare che host, porta e database PostgreSQL siano raggiungibili dal PC QGIS.
- Configurare `gaia_oauth` per i layer territoriali via proxy GAIA.
- Scaricare il progetto da `/gis/catalogo` o da `GET /gis/qgis/project`.
- Testare accesso reader su view `gis_qgis`.
- Testare che Catasto sia read-only.
- Documentare eventuali layer non Catasto abilitati a controlled edit.
