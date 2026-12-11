# GAIA — Modulo Catasto GIS
## Architecture v1

> Estensione del modulo `catasto` esistente — nessun nuovo modulo backend
> Base: Catasto Fase 1 🟢, Fase 2 🔴 (da completare come prerequisito)

---

## 1. Principio architetturale

Il GIS è un'**estensione del modulo catasto**, non un modulo separato. Non introduce:
- nuovi container applicativi (usa Martin come da piano Catasto Fase 2)
- nuova logica auth (usa JWT GAIA esistente)

Aggiunge:
- `backend/app/modules/catasto/routes/gis.py` — nuove route analisi spaziale
- `backend/app/modules/catasto/services/gis_service.py` — logica PostGIS
- `backend/app/modules/catasto/services/ade_wfs.py` — client WFS Agenzia Entrate per staging particelle ufficiali da bbox
- `cat_distretti_geometry_versions` — storico geometrico dei confini distrettuali importati autonomamente
- `cat_ade_sync_runs` — tracciamento perimetro, parametri e stato dei download WFS AdE
- `cat_ade_particelle` — staging vettoriale AdE, separato da `cat_particelle` e collegato al run sorgente
- `frontend/src/app/catasto/gis/` — pagina GIS (già pianificata Fase 2, da estendere)
- `frontend/src/components/catasto/gis/` — componenti GIS (DrawingTools, SelectionPanel, AnalysisPanel)

---

## 2. Stack tecnologico

| Layer | Tecnologia | Note |
|---|---|---|
| DB spaziale | PostgreSQL + PostGIS | Già presente, estensioni già abilitate in Fase 1 |
| Tile server | Martin (Rust) | Da aggiungere a docker-compose |
| Backend API | FastAPI | Estensione route catasto esistenti |
| ORM spaziale | GeoAlchemy2 + Shapely | Già in requirements.txt da Fase 1 |
| Frontend mappa | MapLibre GL JS | Da installare (`maplibre-gl`) |
| Drawing tools | MapLibre GL Draw | Da installare (`@mapbox/maplibre-gl-draw`) |
| Proxy | nginx | Da aggiungere proxy `/tiles/` |

---

## 3. Struttura repository

```
backend/app/modules/catasto/
├── models/
│   └── registry.py                  # Esistente — CatParticella, CatDistretto, ecc.
├── routes/
│   ├── distretti.py                 # Esistente
│   ├── particelle.py                # Esistente
│   ├── anomalie.py                  # Esistente
│   ├── import_routes.py             # Esistente
│   └── gis.py                       # NUOVO — analisi spaziale
├── services/
│   ├── import_shapefile.py          # Esistente
│   ├── validation.py                # Esistente
│   ├── ade_wfs.py                   # WFS AdE CP:CadastralParcel -> staging PostGIS
│   └── gis_service.py               # NUOVO — logica PostGIS
└── schemas/
    └── gis_schemas.py               # NUOVO — Pydantic request/response GIS

frontend/src/app/catasto/
├── mappa/
│   └── page.tsx                     # DA CREARE (era pianificata Fase 2)
│   └── layout.tsx                   # DA CREARE se necessario
└── ...

frontend/src/components/catasto/
├── gis/
│   ├── MapContainer.tsx             # NUOVO — wrapper MapLibre GL
│   ├── DrawingTools.tsx             # NUOVO — toolbar disegno (poligono, box, reset)
│   ├── LayerControls.tsx            # NUOVO — toggle layer (distretti, particelle)
│   ├── SelectionPanel.tsx           # NUOVO — lista particelle selezionate
│   ├── AnalysisPanel.tsx            # NUOVO — risultati aggregati
│   ├── ParticellaPopup.tsx          # NUOVO — popup click particella
│   └── FilterBar.tsx                # NUOVO — filtri alfanumerici integrati mappa
└── ...

config/
└── martin.toml                      # DA CREARE (era pianificata Fase 2)

nginx/
└── nginx.conf                       # DA MODIFICARE — aggiungere proxy /tiles/
```

---

## 4. Database — view per tiles correnti

Il layer GIS continua a leggere `cat_distretti.geometry` come geometria corrente, ma il governo dei confini è separato da `cat_particelle` e versionato in `cat_distretti_geometry_versions`. Gli indici GIST critici sono:

```sql
-- Già creato in migration Fase 1
CREATE INDEX idx_cat_part_geom ON cat_particelle USING GIST (geometry) WHERE is_current;
CREATE INDEX idx_cat_distretti_geom ON cat_distretti USING GIST (geometry);
```

I batch shapefile delle particelle non devono più eseguire `ST_Union` per popolare `cat_distretti`: il ricalcolo dei confini avviene solo tramite import shapefile distretti dedicato (`/catasto/import/distretti/*`), che aggiorna `cat_distretti` e scrive una nuova versione geometrica corrente.

Per Martin è stata aggiunta una migration dedicata che crea la view `cat_particelle_current`, filtrata su `is_current = TRUE` e su chiave catastale completa (`cod_comune_capacitas`, `codice_catastale`, `foglio`, `particella`). I flag usati dai layer GIS (`ha_ruolo`, `ha_anomalie`) non vengono ricalcolati dentro la view a ogni tile: sono mantenuti nella cache `cat_particelle_gis_flags`, aggiornata da funzioni/trigger DB su `ruolo_particelle`, `cat_anomalie`, `cat_utenze_irrigue` e `cat_particelle`. La view evita di pubblicare nei tiles lo storico particelle non corrente e poligoni tecnici importati senza chiave operativa, facendo solo una join per chiave primaria verso la cache.

Guardrail operativo: se un poligono e visibile/cliccabile come particella nel GIS, deve essere una particella operativa con chiave catastale completa. I record `cat_particelle` legacy o tecnici con sola geometria (`source_type=shapefile`, chiave incompleta) non devono entrare in `cat_particelle_current`; se un tile stale li referenzia ancora, l'endpoint popup `/catasto/gis/particella/{id}/popup` deve rifiutarli con `404` invece di renderli come particelle valide.

L'unica verifica da fare è che PostGIS sia abilitato con `ST_Transform` disponibile (richiede PROJ). Questo è garantito dall'immagine Docker `postgis/postgis` già usata in GAIA.

**Nota SRID**: Le query di superficie usano `ST_Transform(geometry, 32632)` (UTM zone 32N) per ottenere aree in metri quadri accurate per la Sardegna. Il DB continua a memorizzare geometrie in EPSG:4326.

### 4.1 Staging WFS Agenzia Entrate

Il servizio WFS ufficiale Agenzia Entrate espone il layer vettoriale `CP:CadastralParcel` su:

```text
https://wfs.cartografia.agenziaentrate.gov.it/inspire/wfs/owfs01.php
```

GAIA scarica solo bbox limitate tramite `POST /catasto/gis/ade-wfs/sync-bbox` e persiste un record in `cat_ade_sync_runs` con bbox, parametri, conteggi e stato. Le geometrie sono salvate in `cat_ade_particelle` con `source_run_id`. La tabella e una fonte di confronto/staging: non aggiorna automaticamente `cat_particelle`. Il client usa tile con area massima configurabile e pagina le risposte WFS con `startIndex` per non troncare i risultati quando il server restituisce piu feature del `count` richiesto.

Il CRS remoto e `EPSG:6706` con ordine assi latitudine/longitudine nel GML. Il backend deve quindi:
- comporre la bbox WFS come `min_lat,min_lon,max_lat,max_lon,urn:ogc:def:crs:EPSG::6706`;
- convertire le coordinate GML in WKT lon/lat;
- salvare in PostGIS con `ST_Transform(ST_SetSRID(..., 6706), 4326)`.

Il campo `NATIONALCADASTRALREFERENCE` viene espanso in codice catastale, sezione, foglio, allegato/sviluppo e particella per consentire confronti con `cat_particelle` e `catasto_parcels`.

`GET /catasto/gis/ade-wfs/alignment-report/{run_id}` restituisce il report differenze del run: `nuove_in_ade`, `geometrie_variate`, `match_ambiguo`, `mancanti_in_ade` nello scope bbox del run e `allineate`. La dashboard Catasto include il riepilogo `ade_alignment`: quando l'ultimo run AdE completato contiene particelle non presenti in GAIA o geometrie variate oltre soglia sui match 1:1, il frontend mostra un banner e un popup operativo. Il popup indirizza al GIS/allineamento guidato; non applica modifiche automatiche.

La console `catasto/gis` espone il pannello `Allinea comprensorio AdE` nella sidebar standard e in vista estesa. L'azione principale calcola la bbox dai distretti attivi del comprensorio, avvia `sync-bbox`, riceve il `run_id`, chiama il report e mostra i contatori principali. Le bbox manuali, da area disegnata o da singolo distretto restano disponibili come scope avanzato per test mirati.

Il report include una preview GeoJSON limitata delle differenze. La UI la carica come overlay MapLibre usando colori per feature: giallo per particelle nuove in AdE, rosso per geometrie AdE variate, blu per geometrie GAIA correnti corrispondenti e grigio per particelle GAIA mancanti nello scope AdE. Questa preview serve come passaggio obbligato prima di progettare l'apply selettivo.

`POST /catasto/gis/ade-wfs/alignment-apply-preview/{run_id}` calcola il piano dry-run di applicazione senza scrivere su `cat_particelle`. La preview accetta categorie selezionate (`nuove_in_ade`, `geometrie_variate`, `mancanti_in_ade`), esclude sempre `match_ambiguo` e restituisce conteggi di inserimenti, aggiornamenti geometria, soppressioni e impatti sui riferimenti collegati (`cat_utenze_irrigue`, `cat_consorzio_units`, selezioni GIS salvate e `ruolo_particelle` via `catasto_parcels`). Il wizard GIS espone il pulsante `Preview applicazione`, limitato per ora a nuove AdE e geometrie variate. Lo step serve come guardrail prima di introdurre un apply effettivo con policy replace/SCD.

`POST /catasto/gis/ade-wfs/alignment-apply/{run_id}` esegue l'applicazione effettiva solo se il payload contiene `confirm=true`. Per preservare i collegamenti operativi esistenti, le geometrie variate non chiudono il record corrente con SCD2 completa: il servizio scrive prima uno snapshot in `cat_particelle_history` con reason `ade_wfs_alignment`, poi aggiorna `cat_particelle.geometry` in-place e marca `source_type='ade_wfs'`. Le nuove particelle AdE vengono inserite solo se `codice_catastale` è risolvibile in `cat_comuni`, perché `cod_comune_capacitas` è obbligatorio. Le particelle GAIA mancanti nello scope AdE possono essere marcate `suppressed=true` solo includendo `mancanti_in_ade` e `allow_suppress_missing=true`. La UI GIS espone solo l'apply non soppressivo (`nuove_in_ade`, `geometrie_variate`), richiede prima il dry-run, blocca se ci sono `match_ambiguo` e richiede conferma testuale `APPLICA <run>`.

### 4.2 Layer segnalazioni WhiteCompany

Il layer `Segnalazioni WhiteCompany` del GIS Catasto non introduce una nuova tabella GIS. Riusa le segnalazioni gia normalizzate nel dominio Operazioni:

- `field_report` come tabella sorgente;
- `source_system='white'` come discriminante WhiteCompany;
- `field_report_category.name` come tipologia;
- `field_report.reporter_name` come operatore/segnalante;
- `field_report.latitude` e `field_report.longitude` come geometria puntuale EPSG:4326.

L'endpoint `GET /catasto/gis/whitecompany-reports/layer` restituisce un GeoJSON `FeatureCollection` con marker puntuali e metadati filtro. I filtri `date_from`, `date_to`, `tipologia` e `operatore` vengono applicati lato backend; le segnalazioni senza coordinate sono conteggiate in `stats.unmapped` ma non emesse nel GeoJSON.

Questa scelta mantiene la separazione dei domini: Operazioni resta owner del ciclo di vita della segnalazione, mentre Catasto GIS fornisce solo una vista spaziale read-only per orientamento e analisi sul comprensorio.

---

## 5. Martin tile server

### 5.1 Aggiunta a docker-compose.yml

```yaml
martin:
  image: ghcr.io/maplibre/martin:latest
  restart: unless-stopped
  environment:
    - DATABASE_URL=postgresql://gaia:${POSTGRES_PASSWORD}@postgres/gaia
  volumes:
    - ./config/martin.toml:/config.toml:ro
  command: ["--config", "/config.toml"]
  depends_on:
    - postgres
  networks:
    - gaia-network
```

Martin non espone porte pubbliche: le tiles transitano esclusivamente via nginx.

### 5.2 config/martin.toml

Nota implementativa: Martin v1.7 legge il file di configurazione in formato YAML anche se il mount mantiene il nome `config/martin.toml` previsto dal piano.

```toml
[postgres]
connection_string = "postgresql://gaia:${POSTGRES_PASSWORD}@postgres/gaia"

# Tabella distretti
[[postgres.tables]]
schema = "public"
table = "cat_distretti"
srid = 4326
geometry_column = "geometry"
# Colonne da includere nei tiles
properties = ["id", "num_distretto", "nome_distretto", "attivo"]

# Tabella particelle (300k+ righe — Martin gestisce automaticamente la semplificazione MVT)
[[postgres.tables]]
schema = "public"
table = "cat_particelle"
srid = 4326
geometry_column = "geometry"
# Filtro: solo record correnti
# Martin non supporta WHERE clause nella config — filtrare via view
source_id = "cat_particelle_current"
properties = ["id", "cfm", "foglio", "particella", "subalterno",
              "cod_comune_istat", "num_distretto", "superficie_mq"]

[cache]
# Cache in-memory per tiles frequenti
size_mb = 512
```

**Nota**: Per il filtro `is_current = TRUE` creare una view PostgreSQL:

```sql
CREATE OR REPLACE VIEW cat_particelle_current AS
SELECT * FROM cat_particelle WHERE is_current = TRUE;
```

E referenziare `cat_particelle_current` nel `martin.toml` invece di `cat_particelle`.

### 5.3 Proxy nginx

Aggiungere a `nginx/nginx.conf` dentro il blocco `server`:

```nginx
# Martin tile server
location /tiles/ {
    proxy_pass http://martin:3000/;
    proxy_set_header Host $host;
    proxy_cache_valid 200 10m;
    add_header Cache-Control "public, max-age=600";
}
```

---

## 6. API Backend — nuove route GIS

### 6.1 Schema Pydantic — `gis_schemas.py`

```python
from pydantic import BaseModel, Field
from typing import Optional, List

class GisSelectRequest(BaseModel):
    """Geometria di selezione in formato GeoJSON Geometry (non Feature)."""
    geometry: dict  # GeoJSON Geometry object (Polygon o MultiPolygon)
    filters: Optional[GisFilters] = None

class GisFilters(BaseModel):
    comune: Optional[str] = None        # cod_comune_istat
    foglio: Optional[str] = None
    num_distretto: Optional[str] = None
    solo_anomalie: Optional[bool] = False

class GisSelectResult(BaseModel):
    n_particelle: int
    superficie_ha: float
    per_foglio: List[FoglioAggr]
    per_distretto: List[DistrettoAggr]
    particelle: List[ParticellaGisSummary]  # max 200 in preview
    truncated: bool  # True se > 200 risultati

class FoglioAggr(BaseModel):
    foglio: str
    n_particelle: int
    superficie_ha: float

class DistrettoAggr(BaseModel):
    num_distretto: str
    nome_distretto: Optional[str]
    n_particelle: int
    superficie_ha: float

class ParticellaGisSummary(BaseModel):
    id: str
    cfm: Optional[str]
    comune: Optional[str]
    foglio: Optional[str]
    particella: Optional[str]
    superficie_mq: Optional[float]
    num_distretto: Optional[str]
    ha_anomalie: bool

class GisExportFormat(str, Enum):
    geojson = "geojson"
    csv = "csv"
```

### 6.2 Route — `gis.py`

```python
router = APIRouter(prefix="/catasto/gis", tags=["catasto-gis"])

@router.post("/select", response_model=GisSelectResult)
async def select_by_geometry(
    body: GisSelectRequest,
    db: AsyncSession = Depends(get_db),
    current_user: ApplicationUser = Depends(get_current_user)
):
    """
    Riceve una geometria GeoJSON, esegue query spaziale su cat_particelle,
    restituisce aggregazioni e lista particelle selezionate.
    """
    return await gis_service.select_by_geometry(db, body.geometry, body.filters)

@router.get("/export")
async def export_selection(
    ids: str,  # comma-separated UUIDs
    format: GisExportFormat = GisExportFormat.csv,
    db: AsyncSession = Depends(get_db),
    current_user: ApplicationUser = Depends(get_current_user)
):
    """Export GeoJSON o CSV delle particelle selezionate per ID."""
    id_list = [i.strip() for i in ids.split(",") if i.strip()]
    return await gis_service.export_particelle(db, id_list, format)

@router.get("/particella/{id}/popup")
async def get_particella_popup(
    id: str,
    db: AsyncSession = Depends(get_db),
    current_user: ApplicationUser = Depends(get_current_user)
):
    """Dati rapidi per popup mappa — ottimizzato, senza relazioni pesanti."""
    return await gis_service.get_popup_data(db, id)
```

### 6.3 Service — `gis_service.py`

```python
async def select_by_geometry(
    db: AsyncSession,
    geojson_geometry: dict,
    filters: Optional[GisFilters]
) -> GisSelectResult:
    """
    1. Valida il GeoJSON in input (deve essere Polygon o MultiPolygon)
    2. Costruisce query con ST_Intersects + filtri alfanumerici opzionali
    3. Calcola aggregazioni in un'unica query SQL
    4. Ritorna struttura GisSelectResult
    """

    # Serializza geometria per PostGIS
    geojson_str = json.dumps(geojson_geometry)

    # Query principale — un solo round-trip al DB
    sql = text("""
        WITH selected AS (
            SELECT
                p.id,
                p.cfm,
                p.cod_comune_istat,
                p.foglio,
                p.particella,
                p.subalterno,
                p.superficie_mq,
                p.num_distretto,
                p.nome_distretto,
                ST_Area(ST_Transform(p.geometry, 32632)) / 10000 AS sup_ha,
                EXISTS(
                    SELECT 1 FROM cat_anomalie a
                    WHERE a.particella_id = p.id AND a.status = 'aperta'
                ) AS ha_anomalie
            FROM cat_particelle p
            WHERE p.is_current = TRUE
              AND ST_Intersects(p.geometry, ST_GeomFromGeoJSON(:geojson))
              -- filtri opzionali aggiunti dinamicamente
        )
        SELECT
            COUNT(*) as n_particelle,
            COALESCE(SUM(sup_ha), 0) as superficie_ha,
            json_agg(json_build_object(
                'foglio', foglio,
                'n_particelle', cnt_f,
                'superficie_ha', sup_f
            )) FILTER (WHERE foglio IS NOT NULL) as per_foglio,
            json_agg(json_build_object(
                'num_distretto', num_distretto,
                'nome_distretto', nome_distretto,
                'n_particelle', cnt_d,
                'superficie_ha', sup_d
            )) FILTER (WHERE num_distretto IS NOT NULL) as per_distretto,
            -- lista particelle (max 200)
            (SELECT json_agg(sub) FROM (
                SELECT id, cfm, cod_comune_istat, foglio, particella,
                       superficie_mq, num_distretto, ha_anomalie
                FROM selected LIMIT 200
            ) sub) as particelle_preview,
            (SELECT COUNT(*) FROM selected) > 200 as truncated
        FROM (
            SELECT *,
                COUNT(*) OVER (PARTITION BY foglio) as cnt_f,
                SUM(sup_ha) OVER (PARTITION BY foglio) as sup_f,
                COUNT(*) OVER (PARTITION BY num_distretto) as cnt_d,
                SUM(sup_ha) OVER (PARTITION BY num_distretto) as sup_d
            FROM selected
        ) agg
    """)
    # Nota: i filtri alfanumerici vengono aggiunti come WHERE clause dinamiche
    # prima dell'esecuzione usando SQLAlchemy text() con parametri bindati.
```

---

## 7. Frontend — struttura componenti

### 7.1 Pagina GIS — `/catasto/gis`

```
frontend/src/app/catasto/gis/
└── page.tsx
```

Layout operativo:
- **Canvas mappa full-height**: `MapContainer` occupa tutta l'altezza utile della pagina, senza card gestionale intermedia.
- La barra GIS raccoglie ricerca, misure, stampa, sfondo, vista estesa e console. In modalità compatta condivide 52 px di altezza con il pulsante di navigazione.
- La console si apre su richiesta. Da 1024 px affianca la mappa. Sul telefono si apre dal basso e, in orizzontale compatto, sul lato destro.
- **Pannello distretti**: accordion `Distretti irrigui` alimentato da `/catasto/distretti`; include ricerca per numero/nome, applica il filtro `num_distretto`, centra la geometria via `/catasto/distretti/{id}/geojson` e usa la stessa palette colore del layer MVT.
- In vista estesa compatta la mappa occupa il viewport. Gli strumenti e il comando di chiusura sono sovrapposti al canvas.
- Il layout compatto si attiva fino a 639 px di larghezza, oppure in orizzontale fino a 1023 px di larghezza e 500 px di altezza. La selezione di un risultato particella centra la mappa e chiude la ricerca. Un tocco sulla particella apre il riepilogo. `ParcelPopupPanel` conserva aperta la scheda durante lo scorrimento e riparte dal riepilogo quando cambia particella.

### 7.2 MapContainer.tsx

Responsabilità:
- Inizializza MapLibre GL JS con basemap OSM
- Aggiunge sorgente MVT distretti (`/tiles/cat_distretti/{z}/{x}/{y}`)
- Aggiunge sorgente MVT confini distretti (`/tiles/cat_distretti_boundaries/{z}/{x}/{y}`), derivata da una view PostGIS `MULTILINESTRING` dissolta Dalla migration `20261212_0900` i confini sono precalcolati: Martin pubblica la vista a tratti `cat_distretti_boundary_tiles`, mentre `cat_distretti_boundaries` mantiene una riga per distretto per catalogo e QGIS.
- Aggiunge sorgente MVT particelle (`/tiles/cat_particelle_current/{z}/{x}/{y}`)
- Gestisce click su particella → fetch `/catasto/gis/particella/{id}/popup` → aggiorna una scheda React contestuale con CTA per `ParticellaDetailDialog`
- La pagina GIS registra un secondo ascoltatore del clic (`use-parcel-click-preview.ts`): apre subito una scheda provvisoria con le proprietà del tile `particelle-hitbox` e scarta le risposte del popup che arrivano per un clic precedente. `ParcelPopupPanel` mostra "Caricamento della scheda..." finché la scheda è provvisoria; per una scheda provvisoria non parte la ricerca del titolare.
- I layer GAIA vengono aggiunti a `style.load`, non a `load`, che aspetterebbe anche i tile dello sfondo. Le sorgenti vettoriali delle particelle e dei layer collegati hanno `maxzoom: 16`. Al ritorno sulla scheda i tile delle particelle si ricaricano solo se più vecchi di 5 minuti (`createStaleTileRefresher` in `map-interaction.ts`).
- `gis_popup_owner.load_popup_titolare` esamina gli intestatari annuali delle 25 utenze più recenti collegate alla particella. Scarta le righe senza identificativi o nominativo e i titoli con quota 0/0. Per una riga associata a uno snapshot Capacitas tramite istante di raccolta, CCO e identificativo soggetto, verifica comune e presenza di foglio, particella e subalterno tra i terreni del certificato. Per i numeri ignora gli zeri iniziali e per il subalterno considera equivalenti zero e valore assente.
- Una riga annuale collegata direttamente all’utenza può essere usata anche senza snapshot associato. In assenza di un intestatario utilizzabile viene mostrata l’utenza più recente con il suo nominativo o codice fiscale, se presente. In questo caso il popup riporta `Utenza` e omette il collegamento Capacitas. Se manca anche questo dato, interroga il certificato live quando dispone del contesto necessario e applica la stessa verifica catastale. Se non trova un riscontro, restituisce `titolare: null`.
- Il popup GIS e il dettaglio particella mostrano il motivo delle anomalie ruolo aperte, leggendo `descrizione` e `dati_json` da `cat_anomalie`.
- Il popup particella espone anche `swapped_capacitas` quando la particella GAIA e stata collegata a una riga Ruolo/Capacitas storicamente scambiata Arborea/Terralba, cosi l'operatore vede insieme comune reale GAIA e comune sorgente Capacitas/Ruolo.
- Gestisce click su distretto → emette evento verso SelectionPanel
- Mantiene un layer hitbox particelle sempre visibile e quasi trasparente, separato da fill/bordi, per consentire il click anche quando il riempimento particelle e nascosto.
- Riceve geometria disegnata da DrawingTools → chiama `POST /catasto/gis/select`
- Evidenzia le particelle a ruolo direttamente nel fill MVT usando la property booleana `ha_ruolo` esposta dalla view `cat_particelle_current`; la property deriva dalla cache `cat_particelle_gis_flags` e usa `ruolo_particelle.cat_particella_id` come collegamento canonico verso `cat_particelle`, evitando fallback dinamici per tile.
- Filtra rapidamente le particelle su `Tutte`, `A ruolo` e `Ruolo inferito`, combinando `ha_ruolo`, `ha_ruolo_inferito` e l'eventuale filtro distretto anche sull'hitbox di click; le particelle a ruolo con anomalie restano evidenziate dal colore rosso.
- Quando un filtro rapido particelle viene attivato sotto il livello minimo dei tile particelle, la mappa porta automaticamente lo zoom a 13 per rendere visibili i risultati.
- Permette di cambiare sfondo tra OpenStreetMap, imagery satellite raster e Google Map Tiles API; Google resta disabilitato finche non e disponibile `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`
- Stile layer: particelle colorate per `ha_anomalie` (rosso/grigio), distretto per status

```typescript
// Sorgenti tiles
map.addSource('distretti', {
  type: 'vector',
  tiles: [`${window.location.origin}/tiles/cat_distretti/{z}/{x}/{y}`],
  minzoom: 7,
  maxzoom: 16
});

map.addSource('particelle', {
  type: 'vector',
  tiles: [`${window.location.origin}/tiles/cat_particelle_current/{z}/{x}/{y}`],
  minzoom: 13,  // particelle visibili solo da zoom 13 in su
  maxzoom: 16   // oltre, MapLibre ingrandisce i tile già scaricati (Martin si ferma a 16)
});

// Layer particelle
map.addLayer({
  id: 'particelle-fill',
  type: 'fill',
  source: 'particelle',
  'source-layer': 'cat_particelle_current',
  minzoom: 13,
  paint: {
    'fill-color': ['case',
      ['get', 'ha_anomalie'], '#EF4444',  // rosso se anomalie
      '#6366F1'                            // viola default
    ],
    'fill-opacity': 0.4
  }
});
```

### 7.3 DrawingTools.tsx

Toolbar con:
- Pulsante "Disegna poligono" (attiva MapLibre Draw in modalità polygon)
- Pulsante "Disegna rettangolo" (modalità draw_rectangle)
- Pulsante "Cancella selezione" (reset draw + reset risultati)
- Indicatore stato: "Nessuna selezione" / "Selezione in corso..." / "N particelle selezionate"

Quando MapLibre Draw emette `draw.create` o `draw.update`:
1. Estrae la geometria dal feature GeoJSON
2. Chiama `POST /catasto/gis/select` con la geometria + filtri attivi
3. Propaga risultati a `SelectionPanel` e `AnalysisPanel`
4. Aggiorna highlight su mappa per le particelle selezionate

### 7.4 AnalysisPanel.tsx

Mostra i risultati di `GisSelectResult`:
```
Selezione attiva
────────────────
Particelle: 1.247
Superficie: 3.841,2 ha

Per foglio
foglio  n.part  sup.ha
──────────────────────
  12     341    987,3
  13     211    654,1
  ...

Per distretto
distretto  n.part  sup.ha
──────────────────────────
  D01       712   2.104,5
  ...

[Esporta GeoJSON] [Esporta CSV]
```

### 7.5 SelectionPanel.tsx

Lista paginata delle particelle selezionate (max 200 in preview):
- Tabella con: CFM, Comune, Foglio, Superficie, Distretto, Badge anomalie
- Link → `/catasto/particelle/{id}`
- Indicatore "e altri N..." se `truncated = true`

### 7.6 ParticellaPopup.tsx

Popup MapLibre che appare on click:
```
CFM: A357-12-45
Comune: Oristano
Foglio: 12 — Particella: 45
Superficie: 2.340 mq
Distretto: D01 — Distretto Nord
● 2 anomalie aperte
[Apri scheda completa →]
```

---

## 8. Flusso dati completo

```
Utente disegna poligono
        │
        ▼
DrawingTools (frontend)
  → Emette geometria GeoJSON
        │
        ▼
MapContainer
  → POST /catasto/gis/select
    { geometry: {...}, filters: {...} }
        │
        ▼
gis.py route (FastAPI)
  → gis_service.select_by_geometry()
        │
        ▼
gis_service.py
  → Query PostGIS con ST_Intersects
  → Aggregazioni SQL (foglio, distretto)
  → Lista preview (max 200)
        │
        ▼
GisSelectResult (JSON)
        │
        ▼
Frontend
  → AnalysisPanel: mostra KPI aggregati
  → SelectionPanel: lista particelle
  → MapContainer: highlight particelle selezionate
        │
        ▼ (opzionale)
Utente clicca "Esporta"
  → GET /catasto/gis/export?ids=...&format=csv
  → Download file
```

---

## 9. Dipendenze Python aggiuntive

Verificare in `backend/requirements.txt`:
```
geoalchemy2>=0.14      # già presente da Fase 1
shapely>=2.0           # per manipolazione geometrie server-side
```

Nessun altro pacchetto Python è necessario. La serializzazione GeoJSON delle geometrie avviene via `geoalchemy2.shape.to_shape()` + `shapely.geometry.mapping()` (già usato nelle route distretti esistenti).

---

## 10. Dipendenze npm aggiuntive

```bash
npm install maplibre-gl @mapbox/maplibre-gl-draw
npm install -D @types/mapbox__maplibre-gl-draw
```

Da aggiungere a `frontend/package.json`.

**Compatibilità Next.js 14**: MapLibre GL richiede `ssr: false` con `next/dynamic` — il componente `MapContainer` deve essere importato con dynamic import per evitare errori SSR.

```typescript
// In page.tsx
const MapContainer = dynamic(() => import('@/components/catasto/gis/MapContainer'), {
  ssr: false,
  loading: () => <div className="animate-pulse bg-gray-200 w-full h-full" />
});
```

---

## 11. Considerazioni performance su 300k+ particelle

### Lato DB
- Indice GIST già presente → `ST_Intersects` usa l'indice automaticamente
- `ST_Transform` in query superficie: eseguito solo sulle righe già filtrate da `ST_Intersects`
- Query con CTE `selected` + window functions: singolo round-trip al DB
- Timeout query: impostare `statement_timeout = 10s` sulla connessione GIS per evitare query runaway

### Lato tiles
- Martin serve MVT con semplificazione geometrica automatica per zoom level
- Zoom ≤ 12: solo distretti visibili (poche decine di geometrie)
- Zoom 13-15: particelle con semplificazione aggressiva
- Zoom ≥ 16: geometrie complete
- Martin mantiene cache in-memory (configurata a 512MB)

### Lato frontend
- MapLibre GL renderizza con WebGL: 300k tile features sono gestibili (test su dataset simili confermano fluidità)
- Selezione highlight: aggiornare solo la paint property del layer, non ricaricare sorgente
- SelectionPanel: paginazione client-side sui 200 risultati in preview (nessuna ulteriore fetch)
