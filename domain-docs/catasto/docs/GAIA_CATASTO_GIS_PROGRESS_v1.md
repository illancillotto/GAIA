# GAIA — Modulo Catasto GIS
## Progress Tracker v1

---

## Stato generale

### 15 dicembre 2026 · Accorpamenti nella verifica territoriale

- **Cosa mostra.** La scheda di una particella indica quelle che ha assorbito, con superfici a ruolo e attuale a confronto, oppure la particella in cui è confluita, con data e visura. Un filtro elenca gli accorpamenti da controllare, dalla superficie mancante maggiore. Ogni legame è «confermato da visura» o «probabile, visura da richiedere».
- **Prova locale** su una copia dei dati con le visure di produzione: 4.411 particelle con visura e 2.427 probabili, confluite in 1.158; 80 accorpamenti da controllare sul ruolo 2025. Calcolo in circa un minuto, elenco sotto il secondo.
- **Dettagli** in `VERIFICA_TERRITORIALE.md`. Tabella nuova `cat_accorpamenti`, riempita da `app.scripts.aggiorna_accorpamenti`; ruolo, avvisi e geometrie non cambiano.

### 15 dicembre 2026 · Particelle e distretti spostati di 76 metri: corretti in produzione

- **Difetto.** L'import shapefile del 28 aprile 2026 ha convertito le coordinate Gauss-Boaga (EPSG:3003) senza il cambio di datum: le geometrie sono finite circa 31 m a est e 69 m a sud. L'allineamento AdE di giugno ha corretto solo le particelle presenti nei dati AdE. Le altre, e i distretti, sono rimaste spostate e si sovrappongono alle vicine. Erano 59.126 particelle e 49 distretti.
- **Correzione.** `python -m app.scripts.fix_catasto_datum` esamina i dati senza scrivere. Un import è ammesso se le sue particelle già riallineate all'AdE, corrette allo stesso modo, coincidono con la geometria AdE entro 1 m; un distretto è ammesso se i suoi vertici corretti cadono sui confini AdE. `--apply` richiede i conteggi dell'esame e non scrive nulla se sono cambiati.
- **Ripristino.** Le geometrie precedenti restano in `cat_particelle_history` (`correzione_datum_3003`) e in `cat_distretti_geometry_versions` (`prima_correzione_datum_3003`). `--rollback` le rimette al loro posto e non tocca quelle cambiate nel frattempo.
- **Versioni dei distretti.** Quasi tutte le versioni correnti erano collassate vicino alle coordinate 0,0 per una doppia conversione. Dopo la correzione la versione corrente coincide con la geometria del distretto.
- **Applicazione sul CED.** Eseguita il 15 dicembre 2026 in 2 minuti sul backend in funzione, poi riavvio di Martin. A Tramatza le sovrapposizioni sono 3,1 ettari (115 nella copia locale prima della correzione). Copia delle tabelle, script ed esito sono in `/mnt/gaia-archive/gaia/geometrie-datum-20261215`. Le aree a ruolo da lontano le ricalcola lo script; una pagina già aperta va ricaricata.
- **Resta da fare.** 9.443 particelle corrette cadono quasi per intero su particelle AdE già presenti (soprattutto Marrubiu, San Vero Milis e Arborea). Le visure mostrano che in maggioranza sono accorpamenti catastali veri, non doppioni: vedi la voce sopra.

### 12 dicembre 2026 · Tile più leggeri e cache di Martin più grande

- **Cache.** `cache_size_mb` di Martin passa da 32 a 512 MB. Un tile delle particelle a zoom 13 pesa quasi 2 MB (circa 900 KB compresso) e la cache precedente ne teneva una ventina. Sul CED un tile a zoom 13 richiede circa 0,3-0,5 s alla prima richiesta e pochi millisecondi dalla cache.
- **Zoom massimo.** Particelle, punti di consegna, canali e DUI 2026 si fermano allo zoom 16 anche in Martin, come nella mappa: oltre, MapLibre ingrandisce i tile già scaricati. Una pagina aperta prima del rilascio del 12 dicembre che chiede tile oltre lo zoom 16 riceve 404 finché non viene ricaricata. Il catalogo GIS legge lo zoom massimo dal TileJSON di Martin e si adegua da solo.
- **Superfici fuori dai tile.** `superficie_mq` e `superficie_grafica_mq` non sono più nei tile delle particelle: servono solo alla scheda completa, che le legge dall'API. Il tile a zoom 13 scende di circa il 10%. Il resto del peso è soprattutto identificativo e codice della particella, che servono al clic e all'intestazione della scheda provvisoria.
- **HTTP/2.** La terminazione HTTPS di `gaia.lan` è nell'nginx dell'host CED (`/etc/nginx/conf.d/gaia-lan-https.conf`), fuori dal repository: con HTTP/2 i tile arrivano in parallelo su una sola connessione invece che sei alla volta. La modifica richiede i permessi di amministratore sull'host.

### 12 dicembre 2026 · Mappa più reattiva al clic e al ritorno sulla scheda

- **Scheda immediata.** Al clic su una particella la scheda si apre subito con i dati già presenti nel tile (codice, foglio, particella, distretto, superficie, stato ruolo) e la scritta "Caricamento della scheda...". I dati completi la sostituiscono appena arrivano. Lo gestisce `use-parcel-click-preview.ts`, che sceglie l'elemento cliccato con gli stessi layer, lo stesso ordine e la stessa tolleranza di `MapContainer`.
- **Clic ravvicinati.** Una risposta arrivata in ritardo per una particella cliccata prima viene scartata e non sostituisce la scheda aperta.
- **Avvio.** I layer GAIA si aggiungono all'evento `style.load` e non aspettano più i tile dello sfondo OpenStreetMap.
- **Ritorno sulla scheda.** Le particelle si ricaricano solo se l'ultimo caricamento ha più di 5 minuti, una volta sola anche se arrivano insieme `focus` e `visibilitychange`. Le modifiche fatte da questo browser continuano ad aggiornare subito i tile tramite la revisione locale.
- **Zoom.** Particelle, punti di consegna, canali e DUI 2026 chiedono tile fino allo zoom 16: oltre, MapLibre ingrandisce quelli già scaricati.

### 11 dicembre 2026 · Caricamento più veloce di confini, popup e pagina

- **Confini distretto.** La vista `cat_distretti_boundaries` ricalcolava tutti i confini a ogni tile. La migration `20261212_0900` li salva in `cat_distretti_boundary_lines` (una riga per distretto) e in `cat_distretti_boundary_parts` (tratti di al massimo 256 vertici, con indice spaziale). Un trigger su `cat_distretti` li aggiorna quando cambia la geometria. Martin legge `cat_distretti_boundary_tiles`; URL e nome del layer non cambiano. In locale un tile a zoom 14 passa da circa 12,5 s a 6 ms.
- **Ruolo e anomalie nel popup.** Le righe ruolo si cercano con due query separate (collegamento diretto e chiave catastale) al posto di un `OR` fra tabelle. `cat_utenze_irrigue.particella_id` ha ora l'indice già previsto dal modello.
- **Titolare.** L'endpoint del popup restituisce solo i dati presenti in GAIA, quindi la scheda appare subito. Se il titolare manca in GAIA, `GET /catasto/gis/particella/{id}/titolare` lo cerca in Capacitas e la scheda mostra "Titolare in caricamento da Capacitas...". Le route del popup sono sincrone, quindi una ricerca lenta in Capacitas non ferma le altre richieste.
- **Report AdE.** Non parte più all'apertura della pagina: si carica con `Mostra report differenze` nel pannello AdE, oppure al termine di un run seguito dalla pagina.
- **Rilascio.** Prima la migration (circa 16 s in locale), poi `config/martin.toml` con riavvio di Martin. Con la configurazione precedente Martin continua a funzionare sulla vista, con tile più lenti. Backend e frontend vanno rilasciati insieme: una pagina già aperta, finché non viene ricaricata, non mostra i titolari presenti solo in Capacitas.

### 27 novembre 2026 · Consultazione della particella da telefono

Su schermi compatti, la navigazione e i sei comandi GIS condividono una barra di 52 px. Il tocco su una particella apre una scheda riducibile. La suite touch verifica ricerca, intestazione, accesso al dettaglio e rotazione in quattro viewport. Il backend controlla il terreno prima di usare il certificato Capacitas. La regola per le utenze e i certificati è descritta nella [sezione MapContainer dell’architettura GIS](GAIA_CATASTO_GIS_ARCHITECTURE_v1.md#72-mapcontainertsx).

### Aggiornamento 2026-10-07 - Scroll console GIS e regressione browser

- Correzione circoscritta al CSS del workspace: i blocchi diretti della console
  mantengono altezza naturale e usano lo scroll esterno gia presente. A
  1280×720 i controlli non comprimono piu a zero l'area layer, rendendo
  raggiungibile `Salva permanentemente` senza click forzati.
- Stato React, query, payload e persistenza invariati. Test browser aggiornati
  ai controlli correnti, preservando import Excel, archivio e dettaglio ruolo.
- Evidenze e limiti della verifica isolata:
  `docs/code-quality/ANPR_E2E_FOLLOWUP_2026-10-07.md` dalla root repository.

### Aggiornamento 2026-08-21 - Ricerca GIS per coordinate

- La ricerca globale riconosce coordinate decimali e DMS solo per utenti con accesso al modulo Catasto.
- L'apertura usa la route dedicata `/catasto/gis/coordinate?coordinate=...`; la pagina legacy `/catasto/gis` e il relativo `MapContainer` restano invariati.
- La route costruisce un overlay GeoJSON con il punto esatto e un waypoint poligonale di circa `90 m`, sufficiente per il focus bounds e leggibile anche su viewport mobile.
- Sono accettati decimali con punto o virgola e DMS con direzioni `N/S/E/W`; input fuori intervallo o con direzioni incoerenti non producono una scorciatoia GIS.
- Coverage della route e del parser: `100%` di statement, branch, funzioni e righe; regressione frontend completa: `149` file e `1447` test verdi.
- La build production Next e verde e genera `/catasto/gis/coordinate`; il builder dell'overlay vive nel helper GIS per mantenere validi gli export della route `page.tsx`.

### Aggiornamento 2026-07-15 — Layer segnalazioni WhiteCompany

Implementata una superficie operativa nel GIS Catasto per visualizzare le segnalazioni importate da WhiteCompany come layer puntuale filtrabile.

- Backend: aggiunto endpoint `GET /catasto/gis/whitecompany-reports/layer`.
- Service: il layer legge `field_report` con `source_system='white'`, arricchito con `field_report_category.name` per la tipologia.
- Filtri: `date_from`, `date_to`, `tipologia`, `operatore`, `limit`.
- Output: GeoJSON `FeatureCollection`, opzioni filtro `tipologie`/`operatori`, contatori `total`, `mapped`, `unmapped`, `truncated`.
- Frontend: aggiunto pannello `Segnalazioni WhiteCompany` in `/catasto/gis`, con toggle visibilita, filtri data/tipologia/operatore, contatori GPS e popup marker.
- MapLibre: esteso il renderer overlay per supportare feature `Point`/`MultiPoint` e click mode `overlay`, mantenendo il comportamento esistente dei layer particellari.
- Verifiche: test backend `backend/tests/test_catasto_gis_service.py`, test client `frontend/tests/unit/catasto-gis-whitecompany-api-client.test.ts`, typecheck frontend e coverage mirata.

| Fase | Descrizione | Status | Note |
|---|---|---|---|
| **GIS-1** | Infrastruttura: Martin + nginx + view DB | 🔴 Non iniziato | |
| **GIS-2** | Backend API GIS: route + service + schemas | 🔴 Non iniziato | Dipende da GIS-1 |
| **GIS-3** | Frontend base: mappa + layer MVT + popup | 🔴 Non iniziato | Dipende da GIS-1, GIS-2 |
| **GIS-4** | Drawing tools + selezione + analisi live | 🔴 Non iniziato | Dipende da GIS-3 |
| **GIS-5** | Export + filtri + rifinitura navigazione | 🔴 Non iniziato | Dipende da GIS-4 |

Legend: 🔴 Non iniziato · 🟡 In corso · 🟢 Completato · ⚫ Bloccato

---

## GIS-1 — Infrastruttura

| # | Task | Status | File | Note |
|---|---|---|---|---|
| 1.1 | View `cat_particelle_current` (migration Alembic) | 🔴 | `backend/alembic/versions/xxxx_catasto_gis_view.py` | |
| 1.2 | Servizio Martin in `docker-compose.yml` | 🔴 | `docker-compose.yml` | |
| 1.3 | `config/martin.toml` | 🔴 | `config/martin.toml` | |
| 1.4 | Proxy nginx `/tiles/` | 🔴 | `nginx/nginx.conf` | |
| 1.5 | Verifica Martin avviato e tile endpoint raggiungibile | 🔴 | — | Test manuale |

---

## GIS-2 — Backend API GIS

| # | Task | Status | File | Note |
|---|---|---|---|---|
| 2.1 | `gis_schemas.py` — Pydantic schemas | 🔴 | `backend/app/modules/catasto/schemas/gis_schemas.py` | |
| 2.2 | `gis_service.py` — logica PostGIS | 🔴 | `backend/app/modules/catasto/services/gis_service.py` | |
| 2.3 | `gis.py` — route FastAPI | 🔴 | `backend/app/modules/catasto/routes/gis.py` | |
| 2.4 | Registrazione router GIS nel modulo | 🔴 | File router aggregatore catasto | |
| 2.5 | Verifica endpoint in Swagger UI | 🔴 | — | Test manuale |

---

## GIS-3 — Frontend base

| # | Task | Status | File | Note |
|---|---|---|---|---|
| 3.1 | `npm install maplibre-gl @mapbox/maplibre-gl-draw` | 🔴 | `frontend/package.json` | |
| 3.2 | CSS import MapLibre + Draw | 🔴 | `globals.css` o `layout.tsx` | |
| 3.3 | `next.config.js` update (se necessario) | 🔴 | `frontend/next.config.js` | Solo se SSR errori |
| 3.4 | `frontend/src/types/gis.ts` | 🔴 | `frontend/src/types/gis.ts` | |
| 3.5 | `useGisSelection.ts` hook | 🔴 | `frontend/src/hooks/useGisSelection.ts` | |
| 3.6 | `MapContainer.tsx` | 🔴 | `frontend/src/components/catasto/gis/MapContainer.tsx` | |
| 3.7 | Pagina `/catasto/mappa` (base, senza draw) | 🔴 | `frontend/src/app/catasto/mappa/page.tsx` | |
| 3.8 | Verifica mappa carica e layer visibili | 🔴 | — | Test manuale |

---

## GIS-4 — Drawing + Analisi

| # | Task | Status | File | Note |
|---|---|---|---|---|
| 4.1 | `DrawingTools.tsx` | 🔴 | `frontend/src/components/catasto/gis/DrawingTools.tsx` | |
| 4.2 | `AnalysisPanel.tsx` | 🔴 | `frontend/src/components/catasto/gis/AnalysisPanel.tsx` | |
| 4.3 | `SelectionPanel.tsx` | 🔴 | `frontend/src/components/catasto/gis/SelectionPanel.tsx` | |
| 4.4 | Integrazione draw → POST /catasto/gis/select → risultati | 🔴 | `page.tsx` + `MapContainer.tsx` | |
| 4.5 | Highlight particelle selezionate su mappa | 🔴 | `MapContainer.tsx` | |
| 4.6 | Popup particella con fetch popup endpoint | 🔴 | `MapContainer.tsx` | |
| 4.7 | Test E2E: draw → analisi → popup | 🔴 | — | Test manuale |

---

## GIS-5 — Export + Rifinitura

| # | Task | Status | File | Note |
|---|---|---|---|---|
| 5.1 | Export CSV da `AnalysisPanel` | 🔴 | `AnalysisPanel.tsx` + `gis_service.py` | |
| 5.2 | Export GeoJSON da `AnalysisPanel` | 🔴 | `AnalysisPanel.tsx` + `gis_service.py` | |
| 5.3 | Link "Mappa GIS" nella sidebar catasto | 🔴 | Sidebar catasto | |
| 5.4 | Verifica sezione in catalogo permessi GAIA | 🔴 | Bootstrap backend | Solo se necessario |
| 5.5 | Test performance: selezione distretto < 1s | 🔴 | — | Test con DB popolato |
| 5.6 | `npm run build` pulito | 🔴 | — | Nessun errore TS/ESLint |

---

## Domande aperte

| ID | Domanda | Status | Risposta |
|---|---|---|---|
| GIS-OQ-01 | Shapefile particelle è già stato importato in produzione? | ❓ Aperto | — |
| GIS-OQ-02 | La view `geometry_columns` è necessaria per Martin o Martin usa info_schema? | ❓ Aperto | Da verificare con Martin |
| GIS-OQ-03 | Il proxy Next.js per le API usa `/api/` come prefisso? | ❓ Aperto | Adattare path nel hook |
| GIS-OQ-04 | Come viene recuperato il JWT nel frontend? (cookie httpOnly, localStorage, Zustand?) | ❓ Aperto | Adattare hook auth |

---

## Note tecniche

- Martin rileva automaticamente tabelle e view con colonna `geometry` — non richiede dichiarazione esplicita in `geometry_columns`
- `ST_Transform(geometry, 32632)` per aree in ha usa UTM zone 32N (corretto per Sardegna)
- `@mapbox/maplibre-gl-draw` richiede alias webpack `'mapbox-gl': 'maplibre-gl'` in alcuni ambienti Next.js — testare prima di aggiungere
- La view `cat_particelle_current` include `ha_anomalie` come subquery: aggiungere indice su `cat_anomalie(particella_id, status)` se le performance popup sono lente
- Se DB vuoto in sviluppo, Martin risponde 204 (No Content) per tile senza dati — comportamento atteso, non errore
