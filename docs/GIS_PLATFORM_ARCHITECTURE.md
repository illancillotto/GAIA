# GAIA GIS Platform

> Data: 2026-07-15.
> Stato: M15 preview staging import shapefile su branch `feature/gis-platform-shapefile-preview-m15`.

## Obiettivo

GAIA introduce una piattaforma GIS centralizzata per governare layer, permessi,
annotazioni, workflow di modifica, audit ed export, mantenendo QGIS come client
tecnico quotidiano e PostGIS come sorgente operativa ufficiale.

Architettura target:

```text
NAS shapefile = backup/export versionato
PostGIS = sorgente operativa ufficiale
QGIS Desktop = client tecnico utenti
QGIS Server o GeoServer = pubblicazione OGC da valutare
GAIA GIS Platform = catalogo, permessi, note, workflow, audit, import/export
GIS Catasto = primo dominio/client integrato
GIS Riordino = primo dominio non Catasto registrato nel catalogo centrale
```

## Confini Architetturali

### Catasto

Il GIS Catasto esistente resta proprietario di:

- pagina `/catasto/gis`;
- popup, ricerca, selezioni e workspace operativo Catasto;
- logiche AdE WFS, allineamento particelle, Martin tiles e viste PostGIS
  `cat_*`;
- regole di dominio Catasto su particelle, distretti, punti di consegna,
  anomalie, ruolo e utenze.

Il nuovo modulo GIS non duplica queste logiche. Catasto registra o esporra i suoi
layer nel catalogo GIS centrale quando serve governance trasversale.

### Riordino

Il dominio Riordino resta proprietario di:

- route operative `/riordino/practices/{practice_id}/gis-links`;
- tabella `riordino_gis_links`;
- CRUD dei link manuali tra pratica, layer esterno, feature e riferimento
  geometrico testuale;
- eventi di dominio Riordino generati da create/update dei link GIS.

La GIS Platform registra `riordino_gis_links` come registry read-only nel
workspace `riordino`, con `source_type=domain_registry` e
`official_source=riordino`. Non lo tratta come layer geometrico PostGIS, non lo
pubblica in QGIS governance e non ne consente export shapefile.

### Nuovo Modulo GIS

Il backend `backend/app/modules/gis` governa:

- catalogo layer per workspace;
- permessi per layer con livelli `viewer`, `annotator`, `editor`, `approver`,
  `admin`;
- annotazioni collegate a layer e feature, fuori dagli shapefile;
- change request per modifiche proposte prima della pubblicazione ufficiale;
- metadati di export shapefile su NAS;
- audit log delle operazioni critiche.

Le API MVP sono esposte sotto `/gis` e non sostituiscono `/catasto/gis`.

### Catalogo Operativo M1

Il catalogo centrale espone la vista read-only `/gis/catalogo` e le API:

- `GET /gis/layers` con filtri opzionali `workspace`, `domain_module`,
  `source_type`, `official_source`, `is_active`;
- `GET /gis/workspaces/{workspace}/layers`;
- `PATCH /gis/layers/{layer_id}/metadata`;
- `POST /gis/layers/{layer_id}/activate`;
- `POST /gis/layers/{layer_id}/deactivate`.

La gestione M1 non modifica geometrie, attributi ufficiali, workspace, nome
layer, tabelle PostGIS, sorgente ufficiale o source type. Gli admin possono
aggiornare solo metadata descrittivi e stato catalogo, con audit. I viewer
continuano a vedere solo layer attivi e autorizzati.

La UI `GIS Platform / Catalogo` mostra layer, workspace, source type, sorgente
ufficiale, metadata QGIS/tile dove presenti e permesso effettivo. Per i layer
Catasto espone solo un link contestuale verso `/catasto/gis`, che resta la
console dominio.

### Integrazione Multi-Dominio M8

Lo startup backend chiama `ensure_gis_platform_catalog`, che registra in modo
idempotente i layer/registry governati dalla piattaforma:

- workspace `catasto`, dominio `catasto`, layer PostGIS/Martin read-only;
- workspace `riordino`, dominio `riordino`, registry `riordino_gis_links`
  read-only e non geometrico.
- workspace `rete`, dominio `network`, layer PostGIS geometrico `rete_condotte`
  con opt-in QGIS controlled edit.

Regole di onboarding multi-dominio:

- `workspace` deve identificare il dominio o la famiglia operativa esposta in
  `/gis`;
- `domain_module` deve restare uguale al modulo proprietario quando esiste;
- i layer geometrici pubblicabili usano `source_type=postgis` e metadati QGIS o
  Martin espliciti;
- i registri applicativi non geometrici usano `source_type=domain_registry` e
  metadati `export.shapefile=false`;
- l'edit QGIS diretto richiede metadata `qgis.editable=true` e
  `qgis.edit_policy=controlled`; M18 applica questo primo opt-in al layer Rete
  `rete_condotte`;
- il CRUD di dominio resta nel modulo proprietario; la GIS Platform governa
  catalogo, visibilita, permessi, annotazioni, change request e audit
  trasversali.

### Dashboard Stato Catalogo M9

L'endpoint `GET /gis/catalog/dashboard` espone una vista health del catalogo
GIS. Il calcolo e deterministico e usa solo metadata/permessi nel database GAIA:
non effettua probe runtime verso PostGIS, Martin, QGIS Server o NAS.

Metriche:

- layer visibili totali, attivi e inattivi;
- numero workspace;
- distribuzione per `source_type` e `official_source`;
- layer pubblicabili dalla governance QGIS;
- layer esportabili come shapefile;
- stato aggregato `ok`, `warning`, `critical`;
- riepilogo health per workspace.

Issue rilevate:

- layer attivi senza permessi di visualizzazione;
- layer PostGIS senza tabella o colonna geometria;
- layer con opt-in edit QGIS senza `qgis.edit_policy=controlled`;
- registry di dominio senza `qgis.mode=not_published`;
- registry di dominio senza `export.shapefile=false`.

La UI `/gis/catalogo` mostra il pannello `Health catalogo GIS` in coda alla
pagina, dopo elenco mappe e strumenti esperti. Gli admin vedono tutto il
catalogo; gli utenti non admin vedono solo layer attivi per cui hanno
`can_view`.

M10 aggiunge al dashboard il blocco `latest_exports`, con ultimo export per
layer visibile, stato, path NAS, trigger manuale/schedulato e versione.

### UX Catalogo M12

La pagina `/gis/catalogo` e la superficie trasversale per capire il catalogo GIS
prima di entrare nei workspace di dominio. M12 non introduce nuovi endpoint di
upload o download: migliora la guida operativa e rende espliciti i percorsi che
verranno automatizzati.

La UI spiega:

- layer come mappa tematica governata;
- workspace come gruppo di mappe;
- dominio come modulo responsabile delle regole del dato;
- source type come tecnologia o registry che alimenta il layer;
- official source come sistema autorevole del dato;
- permesso effettivo come azioni realmente consentite all'utente, espresso in
  linguaggio non tecnico ("puoi consultare", "puoi proporre modifiche").

Le schede operative chiariscono due domande utente ricorrenti:

- import shapefile: ZIP con `.shp`, `.shx`, `.dbf`, `.prj`, validazione,
  staging PostGIS, anteprima e pubblicazione governata;
- QGIS Desktop in un colpo: progetto `.qgz` unico con layer visibili,
  connessione PostGIS governata, stili/gruppi preconfigurati e pacchetto offline
  solo se il PC non raggiunge il database.

### Semplificazione UX 2026-07 per utenti non tecnici

La pagina `/gis/catalogo` e organizzata per priorita d'uso:

1. hero in linguaggio piano ("Catalogo delle mappe") con metriche di sintesi;
2. guida rapida richiudibile con le quattro card esplicative;
3. ricerca catalogo con filtri principali (`Workspace`, `Dominio`, `Stato`) e
   filtri tecnici (`Source`, `Ufficiale`) in blocco `details` facoltativo;
4. elenco mappe con badge in italiano e dettagli tecnici (PostGIS, SRID,
   Martin, feature id, QGIS mode, tile provider) in `details` richiudibile
   "Dettagli tecnici (per operatori GIS)";
5. sezione richiudibile "Strumenti per utenti esperti" con import shapefile e
   QGIS Desktop;
6. pannello `Health catalogo GIS` in coda.

Gli stati tecnici sono tradotti in etichette italiane sia nei badge sia nelle
tendine: annotazioni (`open` -> "Aperta", ...), change request (`submitted` ->
"Inviata", `attribute_update` -> "Modifica attributi", ...), import shapefile
(`validated` -> "controllato e valido", ...). I pannelli per layer si chiamano
`Note` e `Richieste di modifica` e aprono con una frase che chiarisce che
nessuna modifica avviene senza approvazione. I valori enum inviati alle API
restano invariati: cambia solo la label presentata.

Il dettaglio geometrico `/gis/catalogo/{layer_id}` mantiene sempre visibile il
pulsante `Torna al catalogo`, sopra il contenuto della pagina e anche durante
caricamento o errore. Il ritorno usa la destinazione stabile `/gis/catalogo` e
non dipende dalla cronologia del browser, cosi resta disponibile anche dopo un
accesso diretto o un refresh della mappa.

### Permessi Layer M2

I permessi GIS sono gestibili per principal `role` e `user`.

Policy:

- `role` deve essere uno dei ruoli applicativi GAIA;
- se esiste un permesso `user` sul layer, prevale sul permesso `role`;
- in assenza di override `user`, vale il permesso `role`;
- gli admin applicativi mantengono privilegi gestionali globali.

Le operazioni grant, update e revoke scrivono audit dedicati. Il pannello
`Gestisci permessi` e disponibile su `/gis/catalogo` solo quando il layer
restituisce `can_manage=true`.

### Annotazioni Governate M3

Le annotazioni sono note operative collegate a layer e, opzionalmente, a una
feature. Vivono in tabelle GAIA/PostGIS dedicate e non modificano geometrie,
attributi ufficiali o shapefile NAS.

Lifecycle:

- `open`: nota creata e ancora lavorabile;
- `in_review`: nota inviata a revisione da un utente con `can_annotate`;
- `closed`: nota chiusa da un utente con `can_approve`;
- `rejected`: nota respinta da un utente con `can_approve`.

API governate:

- `GET /gis/layers/{layer_id}/annotations?status=&feature_id=`;
- `POST /gis/layers/{layer_id}/annotations`;
- `PATCH /gis/layers/{layer_id}/annotations/{annotation_id}`;
- `POST /gis/layers/{layer_id}/annotations/{annotation_id}/in-review`;
- `POST /gis/layers/{layer_id}/annotations/{annotation_id}/close`;
- `POST /gis/layers/{layer_id}/annotations/{annotation_id}/reject`.

Policy:

- `can_view` consente la lettura delle annotazioni del layer;
- `can_annotate` consente create, update e passaggio a `in_review`;
- `can_approve` consente `closed` e `rejected`;
- `closed` e `rejected` sono stati terminali e bloccano ulteriori update o
  transizioni;
- gli allegati restano riferimenti metadata in `attachment_refs`, non file
  incorporati nel layer ufficiale.

Audit:

- `annotation.created`;
- `annotation.updated`;
- `annotation.in_review`;
- `annotation.closed`;
- `annotation.rejected`.

La UI `/gis/catalogo` espone il pannello `Annotazioni` per i layer con
`can_view`, il form di creazione/modifica solo per `can_annotate`, e le azioni
approvative solo per `can_approve`.

### Change Request E Draft Editing M4

Le change request sono proposte di modifica ai dati ufficiali. Vivono nel modulo
GIS e scrivono su PostGIS solo per layer non Catasto con opt-in controlled edit;
Catasto resta no-op finche il dominio non definisce una policy propria.

Tipi payload supportati:

- `attribute_update`: richiede `feature_id` e `payload.after`;
- `geometry_update`: richiede `feature_id` e `payload.geometry`;
- `feature_create`: richiede `payload.geometry` e `payload.properties`;
- `feature_delete`: richiede `feature_id` e `payload.before`.

Lifecycle:

- `submitted`: proposta aperta dall'editor;
- `needs_changes`: l'approver richiede integrazioni;
- `approved`: proposta validata e pronta per apply;
- `rejected`: proposta respinta, terminale;
- `applied`: apply eseguito dal workflow; no-op per Catasto, scrittura reale
  per layer non Catasto opt-in.

API governate:

- `GET /gis/change-requests?status=&layer_id=`;
- `POST /gis/layers/{layer_id}/change-requests`;
- `PATCH /gis/change-requests/{change_request_id}`;
- `POST /gis/change-requests/{change_request_id}/request-changes`;
- `POST /gis/change-requests/{change_request_id}/approve`;
- `POST /gis/change-requests/{change_request_id}/reject`;
- `POST /gis/change-requests/{change_request_id}/apply`.

Policy:

- `can_edit` consente submit e update delle richieste non terminali;
- `can_approve` consente request-changes, approve, reject e apply;
- `rejected` e `applied` sono stati terminali;
- `approved` non e piu modificabile dall'editor;
- i validator pluggable possono essere registrati per layer, dominio o workspace;
- l'apply su Catasto scrive audit `change_request.applied` con risultato
  `no_op`, senza aggiornare le tabelle ufficiali Catasto;
- l'apply su layer PostGIS non Catasto con `qgis.editable=true` e
  `qgis.edit_policy=controlled` usa adapter `postgis_controlled_edit` e salva
  snapshot `before`/`after` nell'audit.

La UI `/gis/catalogo` espone il pannello `Change request` per i layer visibili,
con form JSON per gli editor, diff payload leggibile e azioni approvative.

### Bootstrap Catalogo Catasto

All'avvio backend `ensure_catasto_gis_catalog` registra in modo idempotente i
layer Catasto gia pubblicati da PostGIS/Martin nel catalogo centrale:
`cat_particelle_current`, `cat_particelle_ruolo_overview` (aree a ruolo per gli
zoom 8-12, ricalcolate dal backend quando cambiano i dati del ruolo), `cat_distretti`,
`cat_distretti_boundaries`, `cat_delivery_points_current`,
`cat_irrigation_canals_current` e `cat_dui_2026_current`.

Il seed usa `workspace=catasto`, `domain_module=catasto`, `source_type=postgis`,
`official_source=postgis` e `martin_layer_id` uguale al `layer_id` in
`config/martin.toml`. I metadati marcano i layer come read-only per QGIS e come
tile layer Martin; il NAS resta indicato solo come backup/export versionato.

La permission default viene assicurata solo per il ruolo `viewer` con accesso in
lettura. Le capacita `annotate`, `edit`, `approve` e `manage` restano false; gli
admin continuano ad avere privilegi gestionali tramite ruolo applicativo, non
tramite il seed Catasto.

### QGIS Desktop

QGIS resta il client tecnico. L'uso raccomandato e:

- connessione a PostGIS con account read-only per consultazione;
- account edit controllati solo per layer autorizzati;
- eventuale consumo di servizi OGC quando saranno introdotti;
- nessuna modifica diretta agli shapefile NAS come sorgente viva.

M16 rende operativo il progetto QGIS unico: `GET /gis/qgis/project` genera un
`.qgz` per l'utente corrente, filtrato sui layer visibili e pubblicabili,
raggruppato per workspace e collegato a PostGIS con host, porta e database
configurati per i client desktop. Il progetto esclude `postgis_staging`, registry
applicativi e layer con `qgis.mode=not_published`.

### Governance QGIS Desktop M6

L'endpoint admin-only `GET /gis/qgis/governance` genera una policy SQL
deterministica a partire dal catalogo `gis_layers`.

La policy include:

- schema pubblicabile `gis_qgis`;
- ruoli gruppo NOLOGIN `gaia_gis_qgis_reader`, `gaia_gis_qgis_editor`,
  `gaia_gis_qgis_admin`;
- view read-only per layer PostGIS attivi;
- `GRANT SELECT` sulle view per reader/editor;
- `REVOKE INSERT, UPDATE, DELETE` per layer read-only;
- `GRANT SELECT, INSERT, UPDATE, DELETE` sulle tabelle base solo per layer non
  Catasto con metadata `qgis.editable=true` e `qgis.edit_policy=controlled`.

M18 registra `rete_condotte` come primo layer non Catasto con controlled edit:
viewer resta read-only nel catalogo, mentre il ruolo applicativo `operator`
riceve capability GIS `editor` e la governance QGIS genera grant editor sulla
tabella `network.rete_condotte`.

GAIA non crea ruoli LOGIN e non applica automaticamente la policy al database:
l'operatore DB revisiona lo SQL, crea ruoli LOGIN `qgis_*` per ambiente e li
assegna ai ruoli gruppo. Il runbook operativo e in
`docs/GIS_QGIS_DESKTOP_RUNBOOK.md`.

### QGIS Server o GeoServer

Nessun server OGC viene introdotto automaticamente nel runtime GAIA.

Valutazione:

- QGIS Server e preferibile se la priorita e riusare progetti, stili e abitudini
  QGIS gia presenti in azienda.
- GeoServer e preferibile se servono console amministrativa matura, workspace
  multipli, policy OGC granulari, WFS-T o integrazioni enterprise piu ampie.
- Martin resta adeguato per tiles vettoriali Catasto gia operative, ma non copre
  tutto il governo WMS/WFS/WMTS.

Decisione M7: mantenere PostGIS + Martin + API GAIA come baseline. Se serve
pubblicazione OGC, avviare prima un POC QGIS Server read-only per riusare
progetti/stili QGIS e la policy M6. Riesaminare GeoServer se emergono requisiti
multi-dominio, workspace OGC, sicurezza layer nativa o amministrazione OGC piu
granulare. Il dettaglio e in `docs/GIS_OGC_DECISION_RECORD.md`.

M19 rende il POC valutabile da API/UI senza introdurre un server OGC in
produzione:

- `GET /gis/ogc/poc` elenca layer visibili e pubblicabili come WMS/WFS
  read-only;
- WFS-T resta sempre disabilitato;
- gli snippet `qgis_server_env` e `reverse_proxy` sono materiale operativo per
  un futuro deployment controllato;
- `/gis/catalogo` mostra il pannello `POC OGC read-only` per verificare layer,
  proxy path e warning di sicurezza.

P14 rende operativo il confine OGC senza introdurre GeoServer:

- `/gis/ogc/layers/{layer_id}` e il solo reverse proxy client verso QGIS
  Server interno;
- GetCapabilities, GetMap e GetFeature richiedono autenticazione GAIA,
  `module_gis`, `can_view` e `qgis.mode` pubblicabile;
- GAIA deriva il nome servizio dal catalogo, filtra le capabilities sul solo
  layer autorizzato e non accetta URL o path progetto dal client;
- il ruolo DB del server mantiene solo `SELECT`, Catasto resta read-only e ogni
  POST/WFS-T e rifiutato con `400`;
- il `.qgs` server non contiene credenziali: usa un servizio libpq il cui file
  `pg_service.conf` e installato separatamente con modo `0600`;
- rete Docker o VPN CED sono ammesse tra backend e QGIS Server; esposizione
  diretta su internet e credenziali nei progetti sono vietate.

P15 tratta il DTM come consultazione raster, mai come globe 3D:

- nessun terrain MapLibre, nessun Cesium, nessuna copia del DEM in PostGIS;
- `ras_dtm_1m` e `ras_dtm_10m` sono `wms_infoable`; l'interrogazione aggiunge
  una sonda GetFeatureInfo opzionale e isolata per layer, con lo stesso
  timeout e thread pool di M23;
- `ras_dtm_1m_hillshade` resta `wms_visual_only`, perche un'ombreggiatura non
  e un valore di quota leggibile;
- il risultato e sempre `quota (m s.l.m.)` con il disclaimer che non e un
  rilievo di cantiere; nessuna nuova dipendenza frontend o backend.

### Export NAS Shapefile M5

Il NAS conserva export e backup versionati prodotti da PostGIS:

- layer;
- versione;
- path NAS;
- autore o job;
- timestamp;
- checksum SHA-256;
- manifest JSON con layer, sorgente, mapping campi DBF, SRID e conteggio record.

L'API `POST /gis/layers/{layer_id}/export-shapefile` crea un record
`gis_layer_exports`, genera uno ZIP shapefile tramite staging locale, pubblica il
file in modo atomico sul path finale e aggiorna lo stato a `completed` o
`failed`. Gli audit `export.requested`, `export.completed` ed `export.failed`
tracciano richiesta, checksum, conteggio record ed eventuale errore.

L'export shapefile e consentito solo per layer PostGIS geometrici. Registry di
dominio non geometrici, come `riordino_gis_links`, sono catalogabili ma non
esportabili come shapefile.

Gli shapefile non sono la sorgente operativa primaria e non contengono note,
change request o workflow applicativi.

### Import Shapefile Governato M12-M15

L'import shapefile previsto dalla piattaforma non usa il NAS come sorgente viva.
Il percorso target e:

1. upload ZIP contenente almeno `.shp`, `.shx`, `.dbf` e `.prj`;
2. validazione di geometria, SRID, encoding, campi e feature count;
3. caricamento in staging PostGIS non distruttivo;
4. anteprima e scelta di workspace, dominio, source ufficiale e permessi;
5. pubblicazione nel catalogo GIS o apertura di change request se il dato
   modifica layer ufficiali.

Nel workspace `/gis/strumenti`, riservato ad admin e super admin, dopo l'intestazione introduttiva, la sezione
`Solo utenti tecnici` con download QGIS e verifica OGC precede il percorso
guidato di upload/import. In questo modo gli strumenti specialistici restano
immediatamente raggiungibili senza modificare permessi o workflow sottostanti.

M12 documenta e mostra questo percorso nella UI. M13 implementa il backend per i
passi 1-3:

- tabella `gis_shapefile_imports`;
- endpoint `POST /gis/imports/shapefile`;
- endpoint `GET /gis/imports/{import_id}`;
- endpoint `POST /gis/imports/{import_id}/validate`;
- endpoint `POST /gis/imports/{import_id}/reject`;
- validazione ZIP e componenti shapefile obbligatori;
- staging table non distruttiva in schema `gis_staging` su PostgreSQL;
- audit upload, validate e reject.

M14 implementa il publish governato per il caso sicuro: un import validato puo
creare un nuovo record `gis_layers` come staging read-only, non come dato
ufficiale del dominio:

- endpoint `POST /gis/imports/{import_id}/publish`;
- status import `published`, `published_layer_id` e `published_at`;
- layer catalogo `source_type=postgis_staging` collegato alla staging table;
- metadata `qgis.mode=not_published`, `qgis.editable=false`,
  `tiles.published=false` ed `export.shapefile=false`;
- permesso default `viewer` read-only;
- audit `shapefile_import.published` e
  `layer.created_from_shapefile_import`;
- blocco publish per import non validati, rigettati o target gia esistenti.

La UI `/gis/catalogo` e collegata a upload, visualizzazione del risultato
validato, reject cleanup e publish catalogo. Il layer pubblicato resta staging:
non entra nella governance QGIS, non viene esportato come shapefile e non
sostituisce change request o policy applicative quando l'import modifica dati
ufficiali.

M15 aggiunge la preview read-only dello staging:

- endpoint `GET /gis/imports/{import_id}/preview`;
- query `limit/offset` per campionare le feature;
- output con attributi DBF, geometria GeoJSON testuale, feature sequence,
  geometry type, SRID, bbox e schema campi;
- UI `Vedi anteprima staging` in `/gis/catalogo`;
- errore governato `409` se l'import non e validato/pubblicato o se la staging
  table non e piu disponibile.

La preview legge solo la staging table e non modifica ne catalogo ne layer
ufficiali.

M17 aggiunge il percorso da import a change request per i casi in cui lo
shapefile impatta layer ufficiali esistenti:

- endpoint `POST /gis/imports/{import_id}/change-requests`;
- target obbligatorio `source_type=postgis` con geometria configurata;
- permesso `can_edit` richiesto sul layer target;
- creazione di change request `feature_create` con `geometry`, `properties` e
  metadati `source_import`;
- deduplica per `import_id` + `feature_seq`;
- nessuna scrittura immediata sul layer ufficiale.

Questo completa la separazione tra nuovo layer staging consultabile e modifica
di dato ufficiale: il primo passa dal publish catalogo M14, la seconda passa dal
workflow change request e dalle policy del dominio.

### Scheduling E Retention Export M10

Il modulo GIS registra uno scheduler APScheduler opzionale:

- setting `GIS_EXPORT_SCHEDULER_ENABLED=false` di default;
- cron `GIS_EXPORT_SCHEDULER_CRON`, default `30 2 * * *`;
- timezone `GIS_EXPORT_SCHEDULER_TIMEZONE`, default `Europe/Rome`;
- retention `GIS_EXPORT_RETENTION_COUNT`, default `5`;
- limite per run `GIS_EXPORT_MAX_LAYERS_PER_RUN`, default `50`.

Quando abilitato, il job `gis_shapefile_export_schedule` esporta solo layer
attivi, `source_type=postgis`, geometrici ed exportable. Ogni export schedulato
usa metadata `trigger=scheduled`, scrive audit `export.scheduled` e poi riusa la
pipeline M5 per `export.completed` o `export.failed`.

La retention elimina solo export completati con `trigger=scheduled`, per layer,
mantenendo gli ultimi `GIS_EXPORT_RETENTION_COUNT`. Gli export manuali non sono
rimossi dalla retention schedulata. Ogni prune scrive
`export.retention_applied` con path, versione, retention count e indicazione se
il file ZIP e stato eliminato.

### Layer Territoriali Esterni M21-M26

Stato: M21-M26 implementate.

Il catalogo GIS governa oggi solo layer che vivono nel PostGIS GAIA
(`postgis`, `postgis_staging`) o registri applicativi di dominio
(`domain_registry`). Il programma Territorio Esterno introduce una quarta
categoria: layer cartografici pubblicati da terzi e consumati via WMS/WFS, senza
copia locale.

Confini:

- le sorgenti esterne restano autorevoli per il proprio dato; GAIA resta
  autorevole per particelle, distretti, punti di consegna, rete e ruolo;
- i layer esterni sono sempre read-only: esclusi da change request, export
  shapefile e governance QGIS come tabella;
- il consumo passa sempre dal proxy GAIA, mai da chiamata diretta del browser
  al servizio remoto: serve per CORS, cache, timeout, audit e per generare un
  URL stabile riusabile dal progetto QGIS;
- la destinazione remota e determinata esclusivamente da `layer_id` e dal
  registro sorgenti, mai da input del client;
- licenza e attribuzione sono metadata obbligatori: una definizione che ne e
  priva viene rifiutata dal bootstrap;
- ogni sorgente ha timeout proprio e fallisce isolata; lo stato per sorgente e
  sempre esplicito, mai un silenzio interpretabile come assenza di risultati.

Sorgenti previste: GeoServer vettoriale e raster del SITR Regione Sardegna, e
WMS Cartografia Catastale INSPIRE dell'Agenzia delle Entrate. Il WFS AdE gia
usato dal modulo Catasto in `ade_wfs.py` non viene modificato.

Fondazione M21:

- `external_sources.py` risolve le tre sorgenti configurate e valida
  `metadata.external`, inclusi identificativo remoto, versione, licenza e
  attribuzione;
- `external_proxy.py` ammette solo le operazioni WMS/WFS previste e una
  allowlist di parametri per operazione; URL, servizio, versione e layer remoto
  sono sempre ricavati dal catalogo e dal registro, mai dalla richiesta client;
- il proxy usa `httpx` senza inoltrare header GAIA, applica il timeout della
  sorgente e mantiene una cache filesystem atomica con TTL per layer e pruning
  sul limite `GIS_EXTERNAL_CACHE_MAX_MB`;
- gli errori proxy sono auditati senza registrare le singole tile; un errore di
  audit non sostituisce la risposta governata verso il client;
- `GIS_EXTERNAL_LAYERS_ENABLED=false` lascia catalogo e proxy disponibili come
  superfici API ma risponde `503` con copy governato; il flag non registra
  alcun seed;
- `runtime_health.external_sources` esegue `GetCapabilities` sulle tre sorgenti
  con timeout corto e cache di `300` secondi, separatamente dal dashboard
  catalogo deterministico; espone `disabled`, `unreachable` oppure `ok` e gli
  stati non operativi degradano l'health complessivo a `warning`;
- i metadata dei layer esterni sono normalizzati a `read_only=true`,
  `qgis.mode=not_published`, `qgis.editable=false` ed
  `export.shapefile=false`; change request ed export restano inoltre bloccati
  nel servizio backend.

Interrogazione backend M23a:

- `backend/app/modules/gis/interrogazione/` separa modelli, sonde locali,
  adapter remoti e orchestrazione dal servizio GIS legacy;
- le sonde locali interrogano particella, distretto, punto di consegna, rete,
  DUI, ruolo e utenze con SQL PostGIS parametrizzato;
- WFS `GetFeature` e WMS `GetFeatureInfo` girano in parallelo con timeout
  individuale; una failure esterna resta nel risultato, mentre una failure del
  livello GAIA termina la richiesta;
- il catalogo remoto e filtrato con `can_view`; i layer visual-only e quelli
  oltre il limite configurato sono restituiti come `skipped` senza chiamata;
- il flag `GIS_INTERROGAZIONE_ENABLED` resta `false` per default. Timeout,
  raggio e limite remoto hanno default rispettivamente `8 s`, `150 m` e `12`.
- una `rete_condotte` vuota e un risultato GAIA valido con stato `empty` e
  messaggio esplicito, non una failure della consultazione.

Enablement P11:

- i flag restano `false` in `.env.example` e vengono attivati soltanto nella
  configurazione del singolo ambiente;
- la sequenza e migration schede, layer esterni e seed al boot, smoke
  GetCapabilities/proxy, interrogazione, quindi prova della scheda;
- il rollback spegne prima l'interrogazione e poi i layer esterni;
- cache, TTL, timeout e limite remoto non introducono retry aggressivi verso
  AdE; l'indisponibilita RAS o AdE resta isolata e dichiarata;
- la procedura completa e in `docs/GIS_TERRITORIO_ENABLEMENT_RUNBOOK.md`.

Pannello frontend M23b:

- il wrapper `TerritorioMapExperience` collega il pannello a MapLibre senza
  aggiungere logica a `MapContainer.tsx` e senza alterare il popup particella;
- una azione esplicita arma il clic successivo, apre un overlay non modale e
  mostra GAIA, Catasto ufficiale e Territorio con stati sempre espliciti;
- GAIA e caricato con una richiesta senza layer remoti; i layer interrogabili
  sono poi richiesti singolarmente con concorrenza limitata, cosi ogni sorgente
  compare quando termina senza attendere la piu lenta;
- i visual-only non generano richieste.

Runtime cartografico frontend:

- il frontend usa `maplibre-gl@6.9.0`; MapLibre 6 richiede WebGL2 e le superfici
  GIS mostrano un errore governato quando il browser o la sessione GPU non
  riescono a creare il contesto;
- la build Webpack emette `maplibre-gl-worker.mjs` e il relativo
  `maplibre-gl-shared.mjs` con nomi stabili e configura esplicitamente il worker:
  senza questo passaggio `import.meta.url` risolverebbe al path del container e
  le sorgenti vettoriali resterebbero in caricamento;
- il disegno particelle usa `terra-draw` con adapter MapLibre. Il controller
  espone soltanto avvio poligono, cancellazione e teardown; la cancellazione
  programmatica non ripubblica l'evento di selezione cancellata;
- la mappa Catasto comunica l'istanza pronta al wrapper tramite `onMapReady`.
  Non modifica il namespace ESM di MapLibre e non mantiene un registry globale;
- i contorni delle particelle sono attivi per default, mentre il riempimento
  resta disattivato ma attivabile dal controllo layer; la mappa si apre a zoom
  `14`, sopra la soglia minima MVT `13`;
- il catalogo Territorio viene montato nel pannello «Cosa vedere», non sopra la mappa;
  ricerca nel comprensorio, misure geodetiche e stampa condividono la toolbar
  superiore e restano raggiungibili anche su viewport mobile. Il pannello di
  ricerca si apre sul lato sinistro della mappa; le geometrie delle particelle
  trovate pulsano in giallo/arancio e quella scelta in magenta;
- il click su una particella avvia anche l'interrogazione territoriale nelle
  coordinate selezionate; risultati GAIA, Catasto ufficiale e layer Territorio
  sono raccolti in una sezione espandibile dello stesso dettaglio particella,
  senza un secondo comando flottante. Su desktop la scheda e ancorata subito
  sotto la toolbar e lascia libera la colonna destra dei controlli MapLibre;
- la toolbar espone lo sfondo con due pulsanti sempre visibili, `Mappa` e
  `Satellite`; Google Earth compare come terzo pulsante con sola icona solo
  quando e configurata la relativa API key. Sul telefono resta un solo
  pulsante, quello dello sfondo a cui passare, per non sforare la toolbar;
- la stampa apre prima la finestra sincrona, azzera poi `window.opener` e infine
  acquisisce il canvas: passare `noopener` direttamente a `window.open` puo
  restituire un riferimento nullo e impedire la scrittura del layout;
- le mappe Catasto, catalogo layer e tracce GPS condividono la gestione degli
  errori GPU. Il CSS MapLibre e importato una sola volta dal layout applicativo;
- dopo un aggiornamento del runtime cartografico vanno verificati caricamento,
  popup particella, disegno e cancellazione poligono, misurazione, stampa del
  canvas, refresh tile Martin, ricerca unificata e viewer tracce GPS.

Catalogo incendi M26:

- il seed Territorio passa da `21` a `40` layer aggiungendo la serie CFVA
  `2005-2023` al layer `2024` gia presente;
- ogni annata ha un identificativo GAIA e remoto distinto, licenza e
  attribuzione `CC BY 4.0`, ed e interrogabile via WFS;
- il pannello raggruppa la serie nel tema `eventi` con un selettore annuale e
  mantiene al massimo una annata attiva, evitando venti toggle simultanei;
- PAI e ortofoto extra restano fuori dal seed per le esclusioni P8; il
  selettore ortofoto continua quindi a esporre la sola annata `1977-1978`.

Scheda territoriale M24:

- `backend/app/modules/gis/scheda_territoriale/` separa raccolta, resa PDF,
  orchestrazione asincrona e superficie API dal router GIS principale;
- il collector calcola centroide ed estensione della particella, riusa le
  sonde M23 con un raggio che copre la geometria e richiede l'estratto ortofoto
  attraverso il proxy governato;
- i layer senza `can_view` sono esclusi dalla raccolta ma restano elencati con
  motivazione nello snapshot e nel documento; tutte le attribuzioni non vuote
  dei layer consultabili sono deduplicate e riportate nel PDF;
- `gis_schede_territoriali` conserva richiedente, stato, artifact, checksum,
  snapshot JSON obbligatorio e timestamp; lo snapshot viene committato prima
  della resa Chromium e una failure precedente alla raccolta produce comunque
  uno snapshot diagnostico;
- il renderer genera HTML con disclaimer nella prima pagina, usa Chromium via
  Playwright e normalizza il PDF finale con `pypdf`;
- il frontend abilita la generazione solo quando M23 identifica una particella,
  esegue polling sugli stati asincroni e scarica il PDF completato tramite URL
  temporaneo revocato al cambio particella o allo smontaggio.

Superfici introdotte dal programma:

- `GET /gis/external/{layer_id}/wms` e `/wfs`, proxy governato;
- `GET /gis/territorio/layers`, catalogo tematico risolto per il client;
- `POST /gis/interroga`, intersezione puntuale su tre livelli `gaia`,
  `catasto_ufficiale`, `territorio`;
- `POST /gis/scheda-territoriale` e download PDF della scheda particella.

Il dettaglio e in `docs/GIS_PLATFORM_TERRITORIO_PLAN.md`.

## Roadmap Incrementale

1. MVP backend: catalogo, permessi layer, annotazioni, change request, export
   metadata e audit.
2. Registrazione iniziale dei layer Catasto nel catalogo centrale senza spostare
   logiche Catasto.
3. Catalogo operativo `/gis/catalogo`, governance permessi layer, annotazioni
   governate, change request workflow, export NAS reale, governance QGIS Desktop
   decisione OGC, primo onboarding multi-dominio, dashboard health catalogo,
   scheduling/retention export NAS, modulo GIS nativo, UX import/QGIS, backend
   import shapefile governato, publish catalogo staging, preview staging e
   download progetto QGIS unico.
   Completati in M1, M2, M3, M4, M5, M6, M7, M8, M9, M10, M11, M12, M13,
   M14, M15 e M16.
4. Creazione change request da import quando il target impatta layer ufficiali.
5. Eventuale hardening dei profili edit QGIS per domini non Catasto.
6. Workflow editing completo: draft, validazione, apply su layer ufficiale,
   audit geometrie/attributi e rollback/versioning.
7. Valutazione POC QGIS Server vs GeoServer per pubblicazione WMS/WFS/WMTS.
8. Programma Territorio Esterno: layer WMS/WFS di terzi nel catalogo,
   interrogazione puntuale multi-sorgente e scheda territoriale particella.
   M21-M26 implementate.

## Documenti Operativi

- `docs/GIS_PLATFORM_IMPLEMENTATION_PLAN.md`: dettaglio tecnico delle fasi.
- `docs/GIS_PLATFORM_MILESTONES.md`: milestone e criteri di uscita.
- `docs/GIS_PLATFORM_PROGRESS.md`: stato corrente, verifiche e prossima azione.
- `docs/GIS_QGIS_DESKTOP_RUNBOOK.md`: istruzioni operative QGIS Desktop.
- `docs/GIS_SHAPEFILE_IMPORT_RUNBOOK.md`: percorso import shapefile governato.
- `docs/GIS_OGC_DECISION_RECORD.md`: decisione QGIS Server vs GeoServer.
- `docs/GIS_PLATFORM_TERRITORIO_PLAN.md`: piano tecnico M21-M25 per i layer
  territoriali esterni.
- `docs/GIS_PLATFORM_TERRITORIO_CATALOGO.md`: censimento sorgenti esterne e
  definizione del catalogo seed.
- `docs/GIS_PLATFORM_TERRITORIO_PROGRESS.md`: stato del programma Territorio
  Esterno.
- `docs/GIS_PLATFORM_TERRITORIO_PROMPTS.md`: prompt operativi originari per
  M21-M25; M26 e registrata nei milestone e nel progress.
