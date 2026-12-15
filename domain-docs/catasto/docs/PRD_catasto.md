# PRD — GAIA Catasto

> Stato documento
> Documento di dominio allineato alla struttura reale del repository al 30 luglio 2026.
> Il codice resta la fonte primaria in caso di divergenza:
> `backend/app/modules/catasto/`, `backend/app/services/catasto_*`, `frontend/src/app/catasto/`, `frontend/src/components/catasto/`.

## Scopo

`catasto` e il dominio GAIA dedicato a dati e documenti catastali.

Nel repository attuale il modulo non coincide piu con il runtime operativo delle lavorazioni massive: batch, credenziali, CAPTCHA, richieste singole e monitoraggio esecutivo sono stati spostati in `elaborazioni`.

Questo PRD descrive quindi il perimetro reale di `catasto` oggi:

- dizionario comuni catastali
- archivio documenti catastali
- consultazione e dettaglio dei documenti
- anagrafica territoriale `cat_*` per distretti, particelle, utenze irrigue e anomalie
- letture contatori irrigui collegate al dominio Catasto e consultabili dal dettaglio utente tramite API dedicate
- distinzione esplicita tra catasto catastale ufficiale e catasto consortile operativo
- import Capacitas Fase 1 e basi geospaziali PostGIS
- ricerca anagrafica da riferimenti catastali, singola e massiva
- workflow anagrafica e lookup massivo chiusi fino a Fase 5 sul perimetro corrente
- dettaglio particella arricchito con vista del catasto consortile e storico occupazioni
- registro domande irrigue Capacitas con stati, superfici, bonus/malus, anomalie e riconciliazione ruolo
- superfici frontend dedicate alla navigazione del patrimonio documentale

## Obiettivi di prodotto

Obiettivi correnti del dominio:

- offrire un archivio consultabile dei documenti catastali prodotti dalle lavorazioni
- rendere i documenti ricercabili per metadati catastali e intervallo temporale
- permettere download singolo e download multiplo in ZIP
- esporre un dizionario comuni riusabile dai flussi applicativi che producono o interrogano dati catastali
- mantenere `catasto` come dominio dati separato dal runtime esecutivo

Obiettivi non piu interni al dominio `catasto`:

- orchestrazione batch
- gestione credenziali SISTER
- gestione CAPTCHA
- monitoraggio realtime delle esecuzioni
- richieste singole o massive come workflow operativo

Queste responsabilita vivono nel dominio `elaborazioni`.

## Fonti normative e operative

Per la stagione irrigua 2025, la fonte normativa e operativa da usare per la preview dei costi irrigui e:

- `domain-docs/catasto/docs/Deliberazione_CdA_n_25_28_02_2025_stagione_irrigua.pdf`

Regola pratica:

- la logica `coltura x coefficiente territoriale IB` mostrata nel dettaglio particella deve essere allineata a questa delibera
- i gruppi territoriali `IB 0,44 / 0,72 / 1,00 / 1,24` e le tariffe `€/ha` e `€/mc` non vanno reinventati lato codice senza aggiornare prima questa fonte documentale o una sua revisione successiva

## Perimetro funzionale attuale

### 1. Dizionario comuni

Il dominio espone una base comuni catastali usata per:

- lookup applicativo
- validazione input nei workflow a monte
- gestione amministrativa dei comuni censiti

### 2. Archivio documenti catastali

Il dominio espone un archivio documentale con:

- lista documenti
- ricerca per testo libero
- filtri per comune, foglio, particella e date
- dettaglio documento
- download PDF
- download ZIP di selezioni multiple

### 3. Frontend di consultazione

Il frontend `catasto` oggi non e una dashboard operativa completa.

Le superfici attive sono:

- pagina dominio placeholder
- archivio documenti
- dettaglio documento

Le route `catasto` che puntavano ai flussi operativi sono mantenute come redirect o compatibilita verso `elaborazioni`.

## Architettura canonica

GAIA usa backend unico, frontend unico e database unico.

Superfici canoniche del dominio `catasto`:

- router backend: `backend/app/modules/catasto/router.py`
- route backend: `backend/app/modules/catasto/routes.py`
- modelli re-export: `backend/app/modules/catasto/models.py`
- schemi re-export: `backend/app/modules/catasto/schemas.py`
- servizi dominio: `backend/app/services/catasto_comuni.py`, `backend/app/services/catasto_documents.py`
- frontend dominio: `frontend/src/app/catasto/`
- componenti frontend dominio: `frontend/src/components/catasto/`

Vincoli architetturali:

- `catasto` non e il runtime operativo delle visure
- il worker `modules/elaborazioni/worker/` resta un componente tecnico condiviso ma non definisce il perimetro di questo PRD
- il runtime operativo vive nel modulo `elaborazioni`
- i dati del dominio `catasto` convivono nel database condiviso con gli altri moduli

## Modello dati di riferimento

Entita di dominio oggi rilevanti per `catasto`:

- `catasto_comuni`
- `catasto_documents`
- `cat_import_batches`
- `cat_schemi_contributo`
- `cat_aliquote`
- `cat_distretti`
- `cat_distretto_coefficienti`
- `cat_particelle`
- `cat_particelle_history`
- `cat_utenze_irrigue`
- `cat_domande_irrigue`
- `cat_domanda_irrigua_particelle`
- `cat_intestatari` (legacy, non piu fonte primaria per le ricerche massime anagrafiche)
- `cat_capacitas_intestatari`
- `cat_anomalie`

Distinzione semantica obbligatoria:

- `cat_particelle` e `cat_particelle_history` rappresentano la particella catastale ufficiale proveniente da shapefile / servizi Agenzia Entrate-Territorio
- `cat_utenze_irrigue` rappresenta oggi una fotografia annuale del ruolo Capacitas 0648/0985 e identifica chi paga / usa realmente l'acqua in una specifica annualita
- `cat_domande_irrigue` rappresenta la testata normalizzata della domanda irrigua acquisita da Capacitas inVOLTURE, con stato, tipo, date, superfici aggregate, bonus/malus e contesto completo `CCO/COM/PVC/FRA/CCS`
- `cat_domanda_irrigua_particelle` rappresenta le particelle dichiarate nella domanda, collegate quando possibile a `cat_particelle`, `cat_consorzio_units`, `cat_consorzio_occupancies` e `cat_utenze_irrigue`
- `cat_capacitas_intestatari` rappresenta gli intestatari proprietari / aventi titolo estratti dallo scrape Terreni Capacitas e collegati, quando possibile, all'anagrafica GAIA
- `ana_persons` rappresenta il dato anagrafico corrente normalizzato in GAIA; `ana_person_snapshots` conserva lo storico puntuale dei cambiamenti nel tempo
- le ricerche massive `comune/foglio/particella/intestatari` devono leggere gli intestatari correnti da `ana_persons` quando il CF e collegabile, non da `cat_intestatari`
- il dominio non deve piu trattare `cat_utenze_irrigue` come semplice “appendice del ruolo”: il file Capacitas contiene gia il primo livello del catasto consortile reale
- il catasto consortile reale e distinto dal catasto catastale: una particella catastale puo essere utilizzata da un soggetto diverso dal proprietario, puo essere gestita in affitto verbale, mezzadria, divisione familiare o suddivisa in piu porzioni irrigue operative

Nota di integrazione territoriale:

- il campo applicativo `cod_comune_capacitas` usato oggi nei flussi Catasto/Capacitas contiene il codice numerico sorgente scambiato da Capacitas
- il mapping da `codice catastale comune` dello shapefile a questo codice Capacitas non deve essere hardcoded nel service, ma derivato dal dataset di riferimento del dominio
- il dataset di riferimento locale mantiene anche il `codice catastale` e il `codice comune ufficiale` per evitare derive semantiche tra naming storico e anagrafica amministrativa reale
- il valore `0` non va trattato come codice comune valido: indica un mapping mancante e va considerato anomalia tecnica o dato incompleto
- prima di aggiungere nuovi comuni o nuove sorgenti shapefile, aggiornare il dataset di riferimento e i test di integrazione, non il SQL inline
- la tabella `cat_comuni` e la sorgente canonica per l'anagrafica comuni; `cat_particelle`, `cat_particelle_history` e `cat_utenze_irrigue` referenziano il comune tramite `comune_id`
- nelle particelle territoriali `superficie_mq` mantiene il significato di superficie catastale sorgente; la superficie derivata dai poligoni viene salvata separatamente in `superficie_grafica_mq`
- `superficie_grafica_mq` viene ricalcolata da PostGIS sulla geometria normalizzata in `EPSG:4326` tramite trasformazione metrica a `EPSG:3003`, cosi da evitare ambiguita tra dato amministrativo e dato GIS
- nel catasto consortile derivato da `Capacitas Terreni`, GAIA puo correggere il comune canonico nei casi storici noti `Arborea/Terralba`, mantenendo comunque il comune sorgente Capacitas come dato tracciato e consultabile

### Catasto consortile operativo

Per il Consorzio la realta operativa non coincide sempre con la sola intestazione catastale.

Casi da supportare:

- proprietario catastale diverso dal soggetto che paga l'annualita consortile
- affitto verbale o formale
- divisione di fatto tra fratelli, parenti, aziende o soci
- mezzadria / utilizzo condiviso
- particella catastale suddivisa in piu porzioni irrigue reali con una o piu bocchette / utenze
- variazioni storiche dell'utilizzatore reale per anno o per voltura

Conseguenza di modello:

- `cat_particelle` resta il layer catastale ufficiale
- va introdotto un layer dati ulteriore per il catasto consortile reale, collegato ma non sovrapposto alla particella catastale
- il file `R2025-090-IRR_Particelle_0648_0985_260416.xlsx` e da considerare sorgente primaria annuale del catasto consortile lato ruolo/acqua, non solo import contabile
- il recupero arricchito da Capacitas sezione Terreni deve integrare storico, titoli, porzioni irrigue, eventi di voltura e dati di riordino fondiario
- le domande irrigue acquisite da `domandeIrrigaz.aspx` sono fonte operativa annuale distinta dal ruolo contabile: `Ruolo` resta consumatore/riconciliazione, mentre Catasto mantiene lifecycle, superfici, colture e anomalie

Entita correlate ma governate dal runtime `elaborazioni`:

- `catasto_credentials`
- `catasto_connection_tests`
- `catasto_batches`
- `catasto_visure_requests`
- `catasto_captcha_log`

Regola pratica:

- se l'entita serve a consultazione, archivio o metadatazione del patrimonio catastale, resta nel perimetro di questo PRD
- se l'entita serve a orchestration, execution o monitoraggio runtime, va documentata in `elaborazioni`

### Dataset comuni di riferimento

Il dominio Catasto usa un dataset applicativo locale:

- `backend/app/modules/catasto/data/comuni_istat.csv`

Questo dataset contiene per ogni comune:

- `cod_istat`
  codice numerico sorgente usato oggi da Capacitas nei join applicativi del dominio
- `codice_catastale`
  codice catastale alfabetico del comune, usato tipicamente negli shapefile
- `codice_comune_formato_numerico`
  codice comune ufficiale numerico
- `codice_comune_numerico_2017_2025`
  variante numerica ufficiale ISTAT/Province usata negli estratti amministrativi recenti

Vincoli:

- non usare `codice_comune_formato_numerico` al posto di `cod_istat` senza un refactor esplicito di schema e join
- non duplicare il mapping in costanti Python o `CASE` SQL
- tutte le validazioni e i mapping shapefile devono dipendere dallo stesso dataset
- nelle response API e nel frontend preferire `cod_comune_capacitas` per evitare l'equivoco con il codice ISTAT ufficiale
- nell'import shapefile il codice catastale comune va letto prima da `CODI_FISC` o varianti equivalenti del layer sorgente; `CFM` e `NATIONALCA` restano solo fallback di compatibilita
- i confini di `cat_distretti` non devono essere derivati automaticamente dalle particelle correnti: da aprile 2026 il governo geometrico del distretto e autonomo tramite import shapefile dedicato dei distretti
- `cat_particelle.num_distretto` resta un attributo informativo di classificazione territoriale della particella, ma non e piu la sorgente di verita per la geometria di `cat_distretti`
- le modifiche dei confini distrettuali devono essere tracciate in storico geometrico dedicato, mantenendo stabile l'identita applicativa del distretto (`cat_distretti.id`)

## API di dominio correnti

### Comuni

- `GET /catasto/comuni`
- `POST /catasto/comuni`
- `PUT /catasto/comuni/{comune_id}`

Note:

- `POST` e `PUT` sono endpoint amministrativi

### Documenti

- `GET /catasto/documents`
- `GET /catasto/documents/search`
- `POST /catasto/documents/download`
- `GET /catasto/documents/{document_id}`
- `GET /catasto/documents/{document_id}/download`

### Fase 1 territoriale

- `POST /catasto/import/capacitas`
- `GET /catasto/import/history`
- `GET /catasto/import/{batch_id}/status`
- `GET /catasto/import/{batch_id}/report`
- `GET /catasto/import/{batch_id}/distretti-excel/analysis`
- `GET /catasto/distretti/`
- `GET /catasto/distretti/{distretto_id}`
- `GET /catasto/distretti/{distretto_id}/kpi`
- `GET /catasto/distretti/{distretto_id}/geojson`
- `GET /catasto/particelle/`
- `GET /catasto/particelle/{particella_id}`
- `GET /catasto/particelle/{particella_id}/history`
- `GET /catasto/particelle/{particella_id}/visura-sister`
- `GET /catasto/particelle/{particella_id}/utenze`
- `POST /catasto/gis/ade-wfs/sync-bbox-async`
- `GET /catasto/gis/ade-wfs/runs/{run_id}`
- `GET /catasto/gis/ade-wfs/runs/latest`
- `GET /catasto/anomalie/`
- `GET /catasto/anomalie/summary`
- `GET /catasto/anomalie/wizard/cf/items`
- `POST /catasto/anomalie/wizard/cf/apply`
- `GET /catasto/anomalie/wizard/comune/items`
- `POST /catasto/anomalie/wizard/comune/apply`
- `GET /catasto/anomalie/wizard/particella/items`
- `POST /catasto/anomalie/wizard/particella/apply`

### Visura Sister della particella

`GET /catasto/particelle/{particella_id}/visura-sister` richiede un utente attivo e applica la stessa regola di lettura del dettaglio documento e del download PDF. Chi ha il modulo Catasto o Ruolo abilitato può consultare anche le visure archiviate da altri operatori. Gli altri utenti attivi possono consultare le proprie. La regola vale anche per le visure già archiviate. Gli elenchi personali e le operazioni sui batch conservano il proprio perimetro. Considera le visure per immobile del Catasto Terreni collegate a una richiesta Sister con lo stesso codice catastale del comune, sezione, foglio, particella e subalterno. La ricerca ignora maiuscole, spazi ai margini e zeri iniziali nei riferimenti di foglio, particella e subalterno. Accetta sia il codice comune breve sia il formato Sister con suffisso `#…`.

La risposta `200` contiene `id` e `created_at` del PDF archiviato più di recente e ancora disponibile sul filesystem. Se il file più recente manca, viene cercato il successivo. Restituisce `200` con `null` quando la particella esiste e manca una visura accessibile, anche se il codice catastale del comune è assente. Restituisce `404` quando la particella non esiste. Il visualizzatore `/catasto/documents/{id}` usa il download autenticato dell'archivio. La consultazione della scheda non avvia richieste al portale Sister.

### Letture contatori irrigui

- `GET /catasto/meter-readings`
- `GET /catasto/meter-readings/{reading_id}`
- `GET /catasto/meter-readings/by-subject/{subject_id}`
- `GET /catasto/meter-readings/imports`
- `GET /catasto/meter-readings/imports/{import_id}`
- `POST /catasto/meter-readings/{reading_id}/validate`
- `POST /catasto/meter-readings/import/validate`
- `POST /catasto/meter-readings/import`

Contratto operativo obbligatorio per `GET /catasto/meter-readings`:

- i filtri `record_tab`, `operational_filter` e `validation_filter` devono essere applicati lato backend, non dopo la paginazione frontend
- il campo `total` deve rappresentare il dataset completo dopo tutti i filtri applicati
- il payload deve esporre anche `record_tab_counts`, `operational_counts` e `validation_counts` per alimentare i chip UI senza ricontare la sola pagina corrente
- il conteggio `lowBattery` deve funzionare su PostgreSQL anche quando `validation_messages` e JSON nullo o vuoto, senza errori di `coalesce(json, varchar)`
- le letture in `warning` devono poter essere confermate manualmente dal drawer dettaglio tramite `POST /catasto/meter-readings/{reading_id}/validate`; l'azione forza `validation_status = valid`, rimuove i warning correnti e registra l'evento in `manual_audits`
- il payload lettura deve esporre sia `consumo_mc` sia `consumo_effettivo_mc`; quando il file sorgente non valorizza `consumo_mc` ma contiene `lettura_iniziale` e `lettura_finale` coerenti, `consumo_effettivo_mc` deve derivare dal delta e l'import deve persistere quel valore anche in `consumo_mc`

### Domande irrigue

API operative Capacitas, riservate a `super_admin`:

- `POST /elaborazioni/capacitas/involture/domande-irrigue/jobs`
- `GET /elaborazioni/capacitas/involture/domande-irrigue/jobs`
- `GET /elaborazioni/capacitas/involture/domande-irrigue/jobs/{job_id}`
- `POST /elaborazioni/capacitas/involture/domande-irrigue/jobs/{job_id}/run`
- `DELETE /elaborazioni/capacitas/involture/domande-irrigue/jobs/{job_id}`

API Catasto di consultazione:

- `GET /catasto/domande-irrigue`
- `GET /catasto/domande-irrigue/summary`
- `GET /catasto/domande-irrigue/reconciliation/ruolo`
- `GET /catasto/domande-irrigue/{domanda_id}`

Contratto operativo:

- la chiave sorgente e sempre `CCO + COM + PVC + FRA + CCS`
- il flag `Patrimonio` finale `D` e solo un hint; la sync verifica comunque tutti i record anagrafici caricati
- `cat_domande_irrigue` governa il lifecycle domanda, mentre il ruolo e solo una superficie di riconciliazione
- gli stati Capacitas, incluse domande aggiornate, rettificate, annullate, aperte o chiuse, vengono preservati nel registro
- il servizio apre anomalie Catasto dedicate per superfici incoerenti e domande fuori termine

Nota UI obbligatoria per `Distretti Excel`:

- l'API di analisi batch usa esiti canonici stabili (`ALREADY_ALIGNED`, `MATCHED`, `NOT_FOUND`, `COMUNE_NOT_FOUND`, `INVALID_ROW`, `DUPLICATE_CONFLICT`)
- questi valori sono contratti tecnici backend e non sono testo UX finale
- il frontend deve sempre tradurli in etichette parlanti e descrizioni brevi per gli operatori, mantenendo i codici raw solo a fini diagnostici o test

### Fase 4 anagrafica

- `POST /catasto/elaborazioni-massive/particelle`

Note:

- la funzionalità è solo in modalità massiva: accetta file `.xlsx` o `.csv` lato frontend, normalizza il payload e crea un job persistito
- il browser non chunka più le richieste né salva lo storico localmente: il progresso vive in `catasto_elaborazioni_massive_jobs` e l'esecuzione viene prelevata dal worker `gaia-elaborazioni-worker-visure`
- anche l'export dei risultati è backend-driven: il frontend richiama un endpoint download del job e non costruisce più il file `.csv/.xlsx` con logica locale
- il frontend può fare solo una pre-validazione delle intestazioni per UX; il parsing reale del file e la costruzione delle righe input avvengono su `POST /catasto/elaborazioni-massive/particelle/jobs/upload`
- gli export "intestatari per distretto" e "intestatari per comune" di `/catasto/elaborazioni-massive` non vengono preparati nella richiesta HTTP: `POST /catasto/elaborazioni-massive/particelle/exports` (body `{kind: "distretti"|"comuni", values: [...], format: "csv"|"xlsx"}`) crea un record in `catasto_distretto_export_jobs`, il worker lo esegue e il frontend fa polling fino al download. Un job puo coprire piu distretti o piu comuni e produce un unico file; i valori sono deduplicati (case-insensitive). Il vecchio `POST .../distretti/{num_distretto}/exports` resta come alias per un solo distretto. Refresh o chiusura tab non interrompono il job.
- il job persiste `scope_kind` (`distretti`/`comuni`) e `scope_values` (lista); `num_distretto`/`nome_distretto` contengono le etichette leggibili (elenco separato da virgole). Per i comuni ogni valore e un codice Capacitas numerico oppure un nome comune. Nomi file: singolo distretto/comune `catasto-intestatari-distretto-<n>[-<nome>]` / `catasto-intestatari-comune-<nome>`, fino a 4 valori `catasto-intestatari-distretti-01-02`, oltre `catasto-intestatari-<N>-distretti|comuni`.
- l'export comune sincrono `GET .../comuni/{comune}/export` resta usato solo per un singolo comune, perche e l'unico caso che permette la fonte `live` (Capacitas); con piu comuni la UI usa il job asincrono con dato GAIA.
- i file prodotti da questi job sono salvati sul backend in `CATASTO_DISTRETTO_EXPORT_STORAGE_PATH` e scaricati da `/catasto/elaborazioni-massive/particelle/distretti/exports/{job_id}/download`.
- le liste distretti e comuni del blocco export (checkbox con filtro, "Seleziona tutti"/"Deseleziona") devono caricarsi indipendentemente dallo storico degli export: un errore su `/distretti/exports` non deve disabilitare la selezione.

### UX AdE

- In `/catasto/gis` il tocco su una particella apre il riepilogo con riferimento catastale, stato del ruolo e intestazione disponibile. Su telefono si può espandere per consultare tutte le informazioni e aprire il dettaglio. La ricerca si richiude alla selezione di un risultato particella.
- L’intestazione distingue l’intestatario dall’utenza irrigua. Per un certificato Capacitas il popup verifica comune, foglio, particella e subalterno. Se il certificato appartiene a un altro terreno, il servizio cerca un’altra intestazione valida. In mancanza di un riscontro mostra l’utenza collegata, se disponibile.
- `catasto/gis` non governa più direttamente il run comprensorio AdE: mostra stato ultimo run, report differenze e preview mappa dell'ultimo allineamento disponibile.
- `elaborazioni/ade-alignment` è il workspace operativo per il comprensorio AdE: avvio `sync-bbox-async`, polling stato, dry-run apply e apply reale.
- Lo stato run AdE esposto dalle API deve includere anche progresso leggibile: `progress_phase`, `progress_message`, `tiles_completed` e percentuale derivata, oltre ai contatori live `features / with_geometry` durante il download.
- il match restituisce dati catastali, entrambe le superfici (`superficie_mq` catastale e `superficie_grafica_mq` GIS), ultima utenza, intestatari disponibili e top anomalie
- la vista risultati anagrafica espone anche `CCO` e `denominazione` dell'ultima utenza quando disponibili
- il filtro per nome comune usa l'anagrafica canonica `cat_comuni` come fallback applicativo e non dipende solo dal campo denormalizzato `cat_particelle.nome_comune`
- la risoluzione intestatari e `locale-first`: legge prima `ana_persons` / `ana_subjects`
- se l'intestatario manca localmente ma la particella ha riferimenti Capacitas ricostruibili, il backend usa un fallback live su `rptCertificato.aspx` e `dettaglioAnagrafica.aspx`
- nel perimetro Capacitas il solo `CCO` non e chiave sufficiente: link certificato, snapshot intestatari e refetch devono usare sempre il contesto `COM/PVC/FRA/CCS` quando disponibile; per il collegamento a `cat_utenze_irrigue` il minimo accettabile e `CCO + COM + FRA`
- se un `CCO` risulta presente localmente su piu contesti diversi e il chiamante non specifica abbastanza parametri per disambiguare, GAIA deve preferire un errore esplicito (`409`) a un match arbitrario verso il certificato sbagliato
- il fallback live aggiorna o crea l'anagrafica corrente locale dell'intestatario
- il flusso massivo non recupera lo storico remoto completo Capacitas: quello resta nel modulo `elaborazioni/capacitas`

Vincoli infrastrutturali:

- la Fase 1 richiede PostgreSQL con estensione PostGIS disponibile
- nello stack locale Docker il servizio `postgres` usa un'immagine `postgis/postgis`
- le migration `cat_*` non sono compatibili con SQLite e vanno validate su PostgreSQL reale

## Evoluzione pianificata

Linea di evoluzione approvata e realizzata progressivamente per il dominio:

1. mantenere `cat_particelle` come anagrafica catastale ufficiale immutata nel suo significato
2. introdurre entita dedicate al catasto consortile reale e alle sue porzioni irrigue
3. usare il file Capacitas 0648/0985 come seed annuale del rapporto tra particella catastale e utilizzatore reale
4. mantenere in `elaborazioni/capacitas` il recupero automatico dalla sezione Terreni di inVOLTURE per acquisire:
   - storico righe per foglio/particella
   - schede `rptCertificato`
   - dettaglio terreno `dettaglioTerreno`
   - dati di riordino (`R.F.`, `Maglia`, `Lotto`)
   - segnali di porzione irrigua e operazioni di frazionamento/affitto/voltura
5. consolidare questi dati in un modello storico consultabile lato Catasto/Consorzio
6. stabilizzare progressivamente la matrice colture/periodi per ridurre le anomalie prudenziali sulle domande irrigue

Riferimento tecnico dedicato:

- `domain-docs/catasto/docs/CATASTO_CONSORTILE.md`

## Frontend corrente

Route `catasto` realmente utili al dominio:

- `/catasto`
- `/catasto/archive`
- `/catasto/documents`
- `/catasto/documents/[id]`
- `/catasto/import`
- `/catasto/distretti`
- `/catasto/distretti/[id]`
- `/catasto/particelle`
- `/catasto/particelle/[id]`
- `/catasto/anomalie`
- `/catasto/ricerca-anagrafica`
- `/catasto/domande-irrigue`

Comportamento attuale:

- le pagine Fase 1 usano un wrapper frontend condiviso con navigazione di dominio uniforme
- `/catasto` e la dashboard Fase 1 del dominio
- `/catasto/archive?view=documents` e la superficie principale per l'archivio
- `/catasto/documents` reindirizza all'archivio documenti
- `/catasto/documents/[id]` mostra il dettaglio documento
- `/catasto/import` espone il wizard upload -> polling -> report anomalie
- nella UI di `/catasto/import` gli operatori vedono `Capacitas`, `Particelle (ZIP)` e `Aggiorna distretti`; il solo import ZIP dei distretti resta supportato dal backend ma non e presentato nel frontend operativo
- il wizard import gestisce sia il completamento positivo sia il fallimento del batch con esposizione dell'errore applicativo
- il report import espone anche una sintesi batch da `report_json` con anno campagna, righe, distretti e comuni rilevati
- il flusso `Aggiorna distretti` accetta un Excel con colonne `ANNO`, `N_DISTRETTO`, `DISTRETTO`, `COMUNE`, `SEZIONE`, `FOGLIO`, `PARTIC`, `SUB` e aggiorna `cat_particelle` sul match `comune + sezione + foglio + particella`, ignorando `SUB`; righe Excel che differiscono solo per `SUB` non devono duplicare la particella canonica
- per `Aggiorna distretti`, il backend normalizza anche alias locali del campo `COMUNE` che incorporano la sezione catastale, in particolare sui gruppi `Oristano`, `Cabras`, `Simaxis` e sul nome storico `San Nicolo Arcidano`
- per i batch `distretti_excel`, il dettaglio import espone anche export XLSX ricalcolato dal file sorgente salvato e un'azione `Apri nel GIS` che crea una selezione GIS salvata con le particelle correnti mappabili del batch
- la pagina import espone anche uno storico dei batch recenti con filtro per stato, limite risultati, contatori e riapertura del report
- la pagina import espone inoltre un audit summary dei batch Capacitas con conteggi per stato e timestamp dell'ultimo completato
- `/catasto/import/[id]` espone il dettaglio dedicato di un batch con metadati, preview, contatori e lista anomalie
- il segmento frontend `/catasto` monta la navigation shell di dominio nel layout dedicato, non nel singolo wrapper pagina
- `/catasto/distretti` e `/catasto/distretti/[id]` coprono KPI e drill-down per distretto
- dalla dashboard `/catasto` il click su un distretto apre un workspace rapido in modale; da li i dettagli particella restano embedded senza sidebar completa e con navigazione indietro interna
- la modale di dettaglio particella usata dalla ricerca anagrafica espone anche il blocco di catasto consortile per consultazione rapida
- la quick view soggetto riusata dentro il dettaglio particella eredita le azioni operative del modulo utenze, inclusa la richiesta rapida di `visura per soggetto` su runtime `elaborazioni` con ricerca SISTER per `CF/P.IVA`
- `/catasto/particelle` e `/catasto/particelle/[id]` coprono lookup e dettaglio con utenze/anomalie
- la scheda `/catasto/particelle/[id]` presenta superfici, coltura, IB, tariffa e costo in un riepilogo compatto. La testata raggruppa `Sincronizza con Capacitas`, `Apri visura PDF` quando disponibile e `Genera scheda territoriale` per gli utenti con accesso GIS. `Apri visura PDF` mostra la visura Sister in una finestra sopra la scheda (chiusura con `Chiudi`, `Esc` o clic fuori), con `Scarica` e `Apri in una nuova scheda` verso `/catasto/documents/[id]`. I collegamenti rapidi portano a Catasto consortile, Mappa GIS, Utenze, Anomalie e Storico. La sezione `Mappa GIS` mostra la particella evidenziata su foto satellitare con i confini dei distretti, centrata sulla sua geometria (`GET /catasto/particelle/{id}/geojson`), e si apre a schermo intero; se la particella non ha geometria lo dice esplicitamente. In modalità embedded il comando `Indietro` torna alla vista precedente.
- nella sezione `Utenze irrigue`, la tabella di utilizzatori e pagatori per anno espone la `partita` Capacitas `CCO/FRA/CCS` e usare il contesto completo `COM/PVC/FRA/CCS` per il link `Visualizza su Capacitas`
- la stessa tabella puo rendere cliccabili codice fiscale e nominativo verso la quick view utenze solo quando il backend restituisce un `subject_id` univoco; in caso di match ambiguo il link va omesso
- `/catasto/anomalie` espone la console operativa anomalie con summary per famiglia, sezione `Code di lavoro`, lista generale paginata su backend e wizard dedicati paginati per `VAL-02-cf_invalido`, `VAL-03-cf_mancante`, `VAL-04-comune_invalido` e `VAL-05-particella_assente`
- nel registro manuale di `/catasto/anomalie`, il click su una riga apre un dettaglio persistente della singola anomalia con metadati, note operatore, payload tecnico e accesso rapido alla particella collegata
- lo stesso registro manuale supporta quick filter locali sulla pagina corrente e aggiornamento diretto della `nota operatore` dal dettaglio selezionato
- filtri, workspace e stato del registro manuale devono riflettersi nella querystring della pagina; ricerca testuale e ordinamento del registro devono essere eseguiti lato backend
- il pannello dettaglio del registro manuale consente anche l'assegnazione inline dell'anomalia e, quando presente, il salto diretto alla segnalazione operativa collegata
- se `segnalazione_id` manca, lo stesso pannello crea inline una segnalazione Operazioni (`field_report`) con categoria, gravita, titolo e descrizione, poi salva il collegamento sulla `cat_anomalia` senza cambiare pagina
- `/catasto/ricerca-anagrafica` espone ricerca singola e bulk da riferimenti catastali con preview dei match
- `/catasto/domande-irrigue` espone il registro importato da Capacitas, KPI di copertura, filtri anno/stato/testo e riconciliazione sintetica con le particelle a ruolo
- nelle liste e nei dettagli particella il frontend distingue esplicitamente `Sup. catastale` e `Sup. grafica` per evitare di sovraccaricare l'unico dato storico `superficie_mq`
- il dettaglio distretto embedded espone export diretti `CSV`, `XLS`, `PDF` sulla vista corrente e usa righe particella cliccabili per il drill-down
- `/catasto/ricerca-anagrafica` include export CSV/XLSX dell'elaborazione massiva
- `/catasto/elaborazioni-massive` separa visivamente `File ricerca anagrafica` da `Export intestatari per distretto` ed `Export intestatari per comune` (entrambi a selezione multipla): il pulsante `Elabora righe file` resta nel blocco del file, mentre gli export mostrano stato job, spinner e un elenco unico `Ultimi export distretti e comuni` con i download disponibili.
- Gli export intestatari per distretto/comune sono prelevati dal worker `elaborazioni-worker-exports`, indipendentemente dai batch SISTER e dalle ricerche massive del worker visure; gli export gia in coda restano persistiti e vengono prelevati all'avvio del servizio.
- l'intera console `/catasto/anomalie` è riservata ad admin/super_admin anche lato API: lista, summary, workspace wizard, `ade-scan/*` e workflow mutativi (`PATCH` + `wizard/cf/apply` + `wizard/comune/apply` + `wizard/particella/apply`)
- il flusso anagrafica e coperto anche da E2E browser dedicato oltre che da test backend e smoke frontend

## Stato fasi

Stato sintetico del modulo `catasto` sul perimetro oggi presente nel repository:

- Fase 1
  completata: import Capacitas, distretti, particelle, anomalie, wizard import e basi geospaziali PostGIS
  nota evolutiva: l'import shapefile particelle e l'import shapefile distretti sono ora due flussi distinti; il secondo governa in autonomia `cat_distretti` e lo storico dei confini
- Fase 2
  completata sul perimetro attuale: hardening tecnico, integrazione shapefile/PostGIS, fixture workbook e smoke frontend
- Fase 3
  completata sul perimetro attuale: audit import, summary batch, dettaglio batch e permessi piu stretti sul workflow anomalie
- Fase 4
  completata: ricerca anagrafica singola e massiva con router backend, pagina frontend e test backend dedicati
- Fase 5
  completata sul perimetro corrente: E2E browser della ricerca anagrafica, affinamento stati UI, accessibilita input file e chiusura del workflow anagrafica end-to-end
- Domande irrigue Capacitas
  implementate sul perimetro corrente: scraper `domandeIrrigaz.aspx`, job persistente nel runtime Elaborazioni, persistenza Catasto, anomalie dedicate, API di lettura, reconciliation ruolo e pagina `/catasto/domande-irrigue`

Backlog residuo oltre la Fase 5 attuale:

- osservabilita piu ricca del dominio Catasto/Anagrafica
- eventuale reporting massivo piu strutturato
- ulteriori fixture territoriali e casi edge se il dominio si espande oltre il perimetro oggi modellato

Route `catasto` mantenute per compatibilita ma non piu canoniche:

- `/catasto/new`
- `/catasto/new-batch`
- `/catasto/new-single`
- `/catasto/batches`
- `/catasto/batches/[id]`
- `/catasto/settings`
- `/catasto/capacitas`

Queste route reindirizzano o riusano componenti del runtime `elaborazioni`.

## Integrazione con Elaborazioni

`catasto` dipende dal fatto che il runtime `elaborazioni` produca documenti e metadata compatibili con l'archivio.

Interazioni principali:

- `elaborazioni` usa `catasto_comuni` per lookup e validazione
- i documenti generati dalle lavorazioni vengono esposti dal dominio `catasto`
- il frontend operativo e in `frontend/src/app/elaborazioni/`, ma l'output documentale resta consultabile da `catasto`

Documentazione correlata:

- `domain-docs/elaborazioni/docs/ELABORAZIONI_REFACTOR_PLAN.md`
- `domain-docs/elaborazioni/docs/SISTER_debug_runbook.md`

## Stato attuale del modulo

Il modulo `catasto` oggi non e vuoto, ma e ridotto a un perimetro di dominio dati e consultazione piu stretto rispetto allo storico:

- backend attivo per comuni, documenti, catasto consortile, domande irrigue, anomalie e letture collegate
- frontend attivo per archivio, dettaglio documenti, particelle, anomalie, ricerca anagrafica e domande irrigue
- dashboard principale focalizzata su consultazione e accesso ai dati di dominio
- workflow operativi runtime, credenziali e job live Capacitas demandati a `elaborazioni`

## Regole di manutenzione documentale

- usare questo PRD per cambi a comuni, documenti, archivio e superfici di consultazione `catasto`
- non usare questo PRD per descrivere batch, credenziali, CAPTCHA o richieste runtime
- per cambi ai workflow operativi aggiornare la documentazione in `domain-docs/elaborazioni/docs/`
- se una route `catasto` esiste solo come compatibilita o redirect, dichiararlo esplicitamente nei documenti
