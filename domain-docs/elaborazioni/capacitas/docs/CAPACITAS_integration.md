# CAPACITAS Integration — Note operative

> Stato documento
> Documento importato e riallineato al repository GAIA il 2 aprile 2026.
> La sorgente primaria resta il codice runtime in `backend/app/...`.
> Per la guida operativa completa di recupero dati, parsing, persistenza e manutenzione continua usare anche `domain-docs/elaborazioni/capacitas/docs/CAPACITAS_DATA_RECOVERY.md`.

## Stato

- Modulo: `backend/app/modules/elaborazioni/capacitas/`
- Registry app Capacitas: `backend/app/modules/elaborazioni/capacitas/apps/registry.py`
- Macro-moduli verticali: `backend/app/modules/elaborazioni/capacitas/apps/<app>/`
- Service: `backend/app/services/elaborazioni_capacitas.py`
- Runtime services job-aware:
  - `backend/app/services/elaborazioni_capacitas_particelle_sync.py`
  - `backend/app/services/elaborazioni_capacitas_terreni.py`
  - `backend/app/services/elaborazioni_capacitas_anagrafica_history.py`
- Routes: `backend/app/modules/elaborazioni/capacitas_routes.py`
- Bootstrap recovery runtime worker: `modules/elaborazioni/worker/worker.py` -> `_recover_stuck_requests()`
- Migration: `backend/alembic/versions/20260402_0027_capacitas_credentials.py`

## Struttura runtime

- `session.py` gestisce solo login SSO, token, cookie applicativi e keep-alive
- `apps/registry.py` centralizza chiave logica app, host, alias e nomi cookie
- ogni macro-modulo Capacitas vive sotto `apps/<app>/` e contiene i client e i sottomoduli specifici del servizio
- `client.py` al root resta come shim di compatibilita per gli import esistenti di `InVoltureClient`
- il link diretto a `rptCertificato.aspx` per le schede particella restituisce al frontend solo i parametri certificato (`CCO/COM/PVC/FRA/CCS`) e usa la sessione Capacitas gia presente nel browser; l'aggiunta di `token/app/tenant` puo forzare un rientro SSO e produrre "Sessione scaduta"
- i job monitorabili Capacitas (`Terreni`, sync progressiva particelle e `Storico anagrafica`) sono record persistenti con stato su DB, avviati dalle route e schedulati come runtime task tracciati nel backend API
- il backend esegue startup recovery: marca stale/orfani, converte i job recuperabili in `queued_resume` e li rilancia automaticamente quando la policy del job lo consente
- la scadenza della sessione GAIA ferma solo il monitor frontend; non e sinonimo di stop del task backend
- per `inCass` il worker runtime:
  - recupera i job `processing` su restart marcandoli `queued_resume`
  - recupera anche i job `failed` per credenziale Capacitas temporaneamente assente/non attiva/fuori fascia,
    rimettendoli in `queued_resume` senza perdere il progresso gia salvato in `result_json`
  - non reclama job Capacitas `pending/queued_resume` finche la credenziale richiesta non e disponibile,
    evitando loop e fallimenti definitivi quando una credenziale viene disattivata
  - evita la duplicazione dei soggetti gia presenti in job `pending/processing/queued_resume`
  - applica retry automatico per errori transienti di rete/sessione sia a livello subject sia a livello job
  - gestisce in upsert anche notice duplicate nello stesso lotto, evitando `UniqueViolation` su `ana_payment_notices`

Macro-moduli registrati ad oggi:

- `involture` → host `involture1.servizicapacitas.com`, alias `visure`, `invisure`
- `incass` → host `incass3.servizicapacitas.com`
- `inbollettini` → host `inbollettini.servizicapacitas.com`

Questa struttura consente di aggiungere nuovi moduli Capacitas senza estendere `session.py` con logica applicativa dedicata.

## Ambito funzionale implementato al 23 aprile 2026

Oltre al supporto gia presente per login SSO, attivazione app e ricerca anagrafica AJAX, il runtime ora include il primo blocco operativo `Terreni`.

Implementato:

- client e parser per:
  - lookup frazioni `ajaxFrazioni.aspx`
  - lookup sezioni `ajaxSezioni.aspx`
  - lookup fogli `ajaxFogli.aspx`
  - ricerca terreni `ajaxGrid.aspx` modulo `terreni_ricerca`
  - apertura e parsing `rptCertificato.aspx`
  - apertura e parsing `dettaglioTerreno.aspx`
- endpoint:
  - `GET /elaborazioni/capacitas/involture/frazioni`
  - `GET /elaborazioni/capacitas/involture/sezioni`
  - `GET /elaborazioni/capacitas/involture/fogli`
  - `POST /elaborazioni/capacitas/involture/terreni/search`
  - `POST /elaborazioni/capacitas/involture/terreni/sync`
  - `POST /elaborazioni/capacitas/involture/terreni/sync-batch`
  - `POST /elaborazioni/capacitas/involture/terreni/jobs`
  - `GET /elaborazioni/capacitas/involture/terreni/jobs`
  - `GET /elaborazioni/capacitas/involture/terreni/jobs/{id}`
  - `POST /elaborazioni/capacitas/involture/terreni/jobs/{id}/run`
  - `DELETE /elaborazioni/capacitas/involture/terreni/jobs/{id}`
  - `POST /elaborazioni/capacitas/involture/particelle/jobs`
  - `GET /elaborazioni/capacitas/involture/particelle/jobs`
  - `GET /elaborazioni/capacitas/involture/particelle/jobs/{id}`
  - `POST /elaborazioni/capacitas/involture/particelle/jobs/{id}/run`
  - `DELETE /elaborazioni/capacitas/involture/particelle/jobs/{id}`
  - `GET /elaborazioni/capacitas/involture/link/rpt-certificato?cco=...`
  - `POST /elaborazioni/capacitas/involture/anagrafica/storico/import`
  - `POST /elaborazioni/capacitas/involture/anagrafica/storico/import-file`
  - `POST /elaborazioni/capacitas/involture/anagrafica/storico/jobs`
  - `GET /elaborazioni/capacitas/involture/anagrafica/storico/jobs`
  - `GET /elaborazioni/capacitas/involture/anagrafica/storico/jobs/{id}`
  - `POST /elaborazioni/capacitas/involture/anagrafica/storico/jobs/{id}/run`
  - `DELETE /elaborazioni/capacitas/involture/anagrafica/storico/jobs/{id}`
  - `POST /elaborazioni/capacitas/incass/avvisi/jobs`
  - `POST /elaborazioni/capacitas/incass/avvisi/jobs/ruolo-harvest`
  - `GET /elaborazioni/capacitas/incass/avvisi/jobs`
  - `GET /elaborazioni/capacitas/incass/avvisi/jobs/{id}`
  - `POST /elaborazioni/capacitas/incass/avvisi/jobs/{id}/run`
  - `DELETE /elaborazioni/capacitas/incass/avvisi/jobs/{id}`
  - `POST /elaborazioni/capacitas/involture/certificati/refetch-empty`
  - `GET /elaborazioni/capacitas/involture/particelle/anomalie`
  - `POST /elaborazioni/capacitas/involture/particelle/{id}/resolve-frazione`
- persistenza nel layer catasto consortile:
  - `cat_consorzio_units`
  - `cat_consorzio_unit_segments`
  - `cat_consorzio_occupancies`
  - `cat_capacitas_terreni_rows`
  - `cat_capacitas_certificati`
  - `cat_capacitas_intestatari`
  - `cat_utenza_intestatari`
  - `cat_capacitas_terreno_details`
  - `capacitas_terreni_sync_jobs`
  - `capacitas_particelle_sync_jobs`
  - `capacitas_anagrafica_history_import_jobs`
- frontend workspace in `frontend/src/components/elaborazioni/capacitas-workspace.tsx` con:
  - ricerca anagrafica
  - sync progressiva delle particelle GAIA con progress bar e monitor job
  - monitor `Storico anagrafica` con job persistenti, rerun, delete e auto-resume
  - dashboard `/elaborazioni` con vista aggregata delle esecuzioni attive, inclusi i job aperti della sync progressiva particelle
  - lookup guidato `frazioni -> sezioni -> fogli`
  - preview risultati Terreni
  - avvio job Terreni in background
  - tab `Massiva da file` con import `.xlsx/.csv` locale e creazione job batch
  - tab `Avvisi pagamenti` con monitor `inCass`, sync puntuale e `harvest ruolo` massivo a chunk
  - template scaricabile `Excel` / `CSV` con colonne umane `comune, sezione, foglio, particella, sub`
  - risoluzione backend `comune -> frazione_id Capacitas` durante il batch
  - se un comune ha piu frazioni candidate con match sul nome (`Arborea`, `Santa Giusta`, ecc.), il batch prova prima tutte le frazioni con una ricerca leggera (probe) e:
    - se una sola frazione ha risultati → sync automatico su quella
    - se piu frazioni hanno risultati → anomalia `frazione_ambigua` salvata sulla particella, nessun dato scritto
  - le particelle in anomalia compaiono nel tab **Anomalie** del workspace Capacitas; l'operatore sceglie la frazione corretta tramite modal e avvia il sync manuale
  - flag globali di avvio job per `fetch_certificati` e `fetch_details`, non piu richiesti per ogni riga file
  - monitor job con refresh, avanzamento incrementale in `result_json`, rerun manuale, eliminazione dei job terminati e segnalazione esplicita di sessione frontend scaduta

Limitazioni deliberate di questo step:

- i job massivi sono persistiti ma non usano ancora una coda esterna; l'esecuzione vive nel processo backend tramite runtime task tracciati e recovery su restart
- la risoluzione `comune testuale -> frazione Capacitas` resta separata tramite endpoint lookup
- il matching automatico con `ana_subjects` e ora introdotto solo per gli intestatari proprietari con `codice_fiscale` disponibile
- quando e disponibile lo storico anagrafico Capacitas, il sync usa il dettaglio storico come fonte per aggiornare `ana_persons` e scrivere `ana_person_snapshots`
- non e ancora presente una deduplica multi-sorgente avanzata oltre al match su CF e al fallback su `IDXANA`
- `inCass` non usa ancora una coda esterna dedicata: la presa in carico resta sul runtime worker applicativo, con recovery su riavvio e retry transiente lato codice
- se durante la presa in carico inCASS non ci sono credenziali Capacitas disponibili, il job resta riprendibile
  (`queued_resume`) e il worker lo rilancia automaticamente appena una credenziale attiva torna nella fascia valida

### Nota operativa 2026-06-30 - partitario `inCass`

- corretto il parser del dialog `dlgPartitarioKUI.aspx` per i casi in cui una singola riga particella viene spezzata su due righe HTML consecutive
- caso reale verificato: `020250006633370` (`PRCGNN65M02D947W`, Porcu Giovanni)
  - prima del fix il parser produceva una riga falsa con `distretto=1598`, `foglio=7`, `particella=6`, `sup_irrigata_ha=186086`
  - dopo il fix la riga corretta torna ad avere `domanda_irrigua=1598`, `distretto=7`, `foglio=6`, `particella=1349`, `sup_irrigata_ha=1000`, `coltura=FRUTTETO`
- validazione live pre-deploy eseguita su `200` utenti `a ruolo` 2025:
  - `200/200` notice rilette senza errori
  - righe partitario sospette ridotte da `200` a `196`
  - il fix elimina i casi di wrapping, ma restano anomalie numeriche residue su `SUP.IRR.` che richiedono un'analisi separata
- lato `catasto/indici` il frontend non espone più aggregati ruolo derivati quando il backend rileva un set di righe non affidabile; in quel caso mostra un warning operativo invece di numeri fuorvianti

Regola speciale implementata:

- se Capacitas restituisce una particella su `Arborea` o `Terralba` ma in GAIA la stessa combinazione `foglio/particella/sub` esiste sull'altro comune, il sistema mantiene come comune canonico quello reale di GAIA
- il comune sorgente Capacitas viene comunque salvato in `cat_consorzio_units` (`source_*`, `comune_resolution_mode`) per mostrare all'utente che la particella era storicamente censita su un comune diverso

### Nota operativa 2026-07-03 - riscrittura parser partitario `inCass`

Supera la nota del 2026-06-30: il parser del dialog `dlgPartitarioKUI.aspx` e stato
riscritto con parse posizionale a colonne fisse (header monospace) + fallback a token,
eliminando le "anomalie numeriche residue" citate sopra. Dettaglio completo in
`docs/INCASS_PARTITARIO_PARSER_FIX_2026-07-03.md` (repo root). In sintesi:

- le righe "spezzate" erano in realta due tipi di riga distinti (riepilogo con
  Manut./Ist. e domanda irrigua con solo Irrig.): ora vengono fuse per particella
- l'importo delle righe domanda va in `importo_irrig_euro` (0668), non piu in
  `importo_ist_euro`, e la classe coltura ("MAIS 1 I") non genera piu `manut=1`
- il blocco `Consumi da contatore` e saltato con una macchina a stati indipendente
  dall'anno (il vecchio filtro era hardcoded su `2025`)
- riconciliazione verificata: 26/28 partite delle fixture tornano al centesimo su
  0648 e 0985
- ripopolamento storico: `scripts/materialize_ruolo_from_incass.py --reparse-partitario`
  (impatto misurato su 400 avvisi 2025: 400/400 cambiano, manut gonfiato di ~1,92 M€
  nei dati pre-fix)

## Ambito funzionale da estendere

Questo non e sufficiente per il dominio Catasto del Consorzio.

Estensione ulteriore richiesta:

- navigazione e scrape della sezione `Ricerche -> Terreni`
- recupero storico risultati per `comune/frazione/sezione/foglio/particella`
- apertura e parsing delle schede `rptCertificato.aspx`
- apertura e parsing del dettaglio terreno `dettaglioTerreno.aspx`
- acquisizione dei dati di riordino fondiario e delle porzioni irrigue operative

Obiettivo applicativo:

- alimentare il catasto consortile reale, distinto dalla sola particella catastale ufficiale

## Decoder risposta

Le risposte di `ajaxRicerca.aspx` (e altri endpoint AJAX) sono Base64 + compressione
custom decodificata lato browser da:

```
/script/js-deflate/jquery.base64.min.js
/script/js-deflate/rawinflate.js
/script/custom.js   ← funzione Ajax() e Grid.LoadV2()
```

Lo step di decoder non e piu bloccante: il decoder e stato portato nel progetto in:

`backend/app/modules/elaborazioni/capacitas/decoder.py`

### Payload di test

```
SZ7VLLbtswEPwV3nwJYfEhkepNlptCgGMbihMEKAqUIlcpAVsMaLmHFP2yHvpJ/YVyHdvpNUWP3YM0uzucXSzm14+fH8m3Zv6OTLiShQPGqAGlqOz6nppOldQJ6wxnrtCynFyRZv5QLavEz/qyE6UD6nTeU6nyjHagLe1sntnCaa7AJP7taMaA9ITXZox+FwaPBfoSK0qxEx9TSSQ09wnIBDbrBPCPwwiOXt/XKFSqhOvVDe6s8Uldr7BeZbrgRYmDrqN5Rj2OC9gvgG2MlM5g2/sQsfS+VEiow+4wYH5Tte3drLnDLWAIOz+YZx+OrXWI9kCqLez3ZnAxIMWMZmn21o/meL0py6as1Ki4OITH8Nqrqw+Lpmqb4yznLVz7vTXbo25bL26XmrdczUQuZ0iBOFab08XmYMEd/jhgHJNm8xVlyWvgmfwYtoGhZgxP0cNoPhM2lZfWwnfsdNFzzl/y5QZihAEPP/l+RU5+kHkOwDOgQjhGpbZAu1L2NNdCFpmUJn3/pR829BwXP/CzH/hf+kHlgov/frj4gU/FW/1APv0G
```

Ricerca effettuata: CF `PRCLSN82R27B354B` (tipo=2), risultato atteso: 2 righe (Porcu Alessandro).

## Flusso SSO — riepilogo

```
GET  sso.servizicapacitas.com/pages/login.aspx?op=&codCons=<CODCONS>&app=&tenant=
  → estrai __VIEWSTATE, __EVENTVALIDATION

POST sso.servizicapacitas.com/pages/login.aspx?op=&codCons=<CODCONS>&app=&tenant=
  body: username + password + viewstate
  → redirect a /pages/v3/main.aspx?token=<UUID>, poi /home (portale v3 dal 2 dicembre 2026)

POST sso.servizicapacitas.com/pages/v3/ajax/xhrSSOPublic.ashx
  body: op=get-tiles
  → JSON {"results": [{"strID", "strApp", ...}]}

GET  sso.servizicapacitas.com/pages/v3/avviaTile.aspx?id=<strID>
  → il portale aggiunge token, consorzio e idRun e reindirizza al login dell'app
  → redirect a involture1/.../pages/main.aspx?token=<UUID>&app=involture&tenant=
  → imposta cookie/sessione validi per l'app

GET involture1.servizicapacitas.com/pages/ajax/ajaxRicerca.aspx
  query: q=<CF_urlenc>&tipo=ricanag&soloConBeni=false&opz=2
  headers: X-Requested-With: XMLHttpRequest
  → risposta Base64+compress

POST */pages/handler/handlerKeepSessionAlive.ashx  ogni 25s
```

Nota implementativa:

- l'attivazione di un'app non usa piu host hardcoded in `session.py`
- `CapacitasSessionManager.activate_app()` risolve la configurazione tramite registry e tile SSO
- dal portale SSO v3 (2 dicembre 2026) `ajaxTiles.aspx` e `/pages/main.aspx` del SSO rispondono 404: l'app si apre solo da `avviaTile.aspx?id=<strID>`, e anche `main.aspx?...&app=<app>` diretto finisce su `errore.aspx`
- alias applicativi come `visure` o `invisure` vengono normalizzati alla chiave canonica `involture`

## Flusso Terreni da supportare

Sequenza osservata dai file HTML di riferimento:

1. login SSO su `https://sso.servizicapacitas.com/pages/login.aspx?op=&codCons=...&app=&tenant=`
2. redirect su `main.aspx?token=...`
3. lookup tile SSO `involture` via `xhrSSOPublic.ashx` (`op=get-tiles`)
4. attivazione app da `avviaTile.aspx?id=...`, che reindirizza a `login.aspx?token=...&codConsApp=...&idRun=...`
5. apertura:
   - `https://involture1.servizicapacitas.com/pages/ricerche.aspx?...`
   - `https://involture1.servizicapacitas.com/pages/ricercaTerreni.aspx?...`
5. ricerca per:
   - comune/frazione
   - sezione
   - foglio
   - particella
6. acquisizione griglia risultati
7. drill-down:
   - su `CCO` -> `rptCertificato.aspx`
   - su `ID terreno` -> `dettaglioTerreno.aspx`
8. dal dettaglio anagrafica:
   - pulsante `Storico`
   - lista storica `dialog/dlgStoricoAnag.aspx`
   - dettaglio storico `dialog/dlgNuovaAnagrafica.aspx?ID=<history_id>&storica=1`

## Storico anagrafico Capacitas

Flusso osservato in `dettaglioAnagrafica.aspx`:

- il menu `Storico` chiama `StoricoAnagrafiche()`
- il portale verifica prima se esistono righe via `ajax/ajaxStorico.aspx?op=n_ana&IDXAna=...`
- se non c'e storico, mostra un toast e non apre nessuna modal
- se esiste una sola riga apre direttamente `dlgNuovaAnagrafica.aspx?ID=...&storica=1`
- se esistono piu righe apre `dlgStoricoAnag.aspx?IDXana=...`, da cui poi si apre il dettaglio storico selezionato

Uso in GAIA:

- il client Terreni recupera lo storico via `ajaxStorico.aspx?op=ana&IDXAna=...`
- per ogni riga storica rilevante per l'annualita apre `dlgNuovaAnagrafica.aspx?ID=...&storica=1`
- il dettaglio storico alimenta:
  - `ana_persons` come anagrafica corrente consolidata
  - `ana_person_snapshots` quando il profilo cambia
  - `cat_utenza_intestatari` per collegare tutti gli intestatari proprietari alla singola `cat_utenze_irrigue` dell'anno
- se Capacitas non espone storico per quel soggetto, il sync usa il dato sintetico del certificato come fallback e non fallisce
- gli snapshot `cat_capacitas_intestatari` non crescono piu su sync identiche dello stesso certificato: se il payload dell'ultimo snapshot per lo stesso contesto (`CCO`, `COM`, `PVC`, `FRA`, `CCS`) non cambia, GAIA riusa quello esistente
- i link annuali `cat_utenza_intestatari` usano policy `replace` per `utenza_id + anno_riferimento`, cosi i residui di sync precedenti vengono rimossi prima di inserire il set ricostruito
- il matching verso `cat_utenze_irrigue` non usa mai il solo `CCO`: senza `COM` Capacitas valido non viene risolta alcuna utenza target
- se il certificato non individua una sola utenza target nel contesto corrente, GAIA conserva lo snapshot del certificato ma non persiste link annuali verso `cat_utenze_irrigue`

Workflow batch aggiuntivo disponibile nel modulo `elaborazioni`:

- input:
  - body JSON con lista di `subject_id` e/o `idxana`
  - upload `.csv` / `.xlsx` con colonne `subject_id` e/o `idxana`
- comportamento:
  - se parte da `subject_id`, GAIA tenta prima `subject.source_external_id`, poi fallback `search_by_cf`
  - per ogni `IDXANA` recupera la lista storico e il dettaglio di ogni `history_id`
  - importa in modo idempotente gli snapshot remoti in `ana_person_snapshots`
  - se il soggetto GAIA non esiste ancora ma Capacitas espone un CF valido, crea automaticamente `ana_subjects` + `ana_persons`
- output:
  - report con `processed`, `imported`, `skipped`, `failed`
  - contatore `snapshot_records_imported`
  - dettaglio riga per riga con soggetto risolto e numero di record storici importati
- modalita runtime attuale:
  - oltre alla route sincrona storica esiste un job persistente dedicato in `capacitas_anagrafica_history_import_jobs`
  - il monitor frontend mostra progress percent, ultimi item processati, rerun, delete e stato `queued_resume`
  - dopo restart backend i job con `auto_resume=true` vengono riconciliati e rilanciati automaticamente

## Sync progressiva particelle GAIA

Flusso applicativo aggiunto nel workspace `Elaborazioni / Capacitas`:

- il job legge `cat_particelle` correnti (`is_current = true`, non soppresse)
- ordina le particelle per `capacitas_last_sync_at` crescente, quindi aggiorna prima quelle mai sincronizzate o piu vecchie
- usa la stessa logica Terreni gia presente per:
  - risolvere `comune -> frazione Capacitas`
  - interrogare `ricercaTerreni.aspx`
  - aprire eventuali `rptCertificato.aspx`
  - aprire eventuali `dettaglioTerreno.aspx`
- salva su `cat_particelle` i metadati di tracking:
  - `capacitas_last_sync_at`
  - `capacitas_last_sync_status`
  - `capacitas_last_sync_error`
  - `capacitas_last_sync_job_id`
- persiste il job in `capacitas_particelle_sync_jobs` con progressi incrementali in `result_json`
- la lista `GET /involture/particelle/jobs` legge dal database al massimo i `50` job piu recenti e include comunque tutti i job ancora attivi (`pending`, `processing`, `queued_resume`, `cancelling`); il dettaglio di uno storico escluso dalla finestra resta disponibile tramite `GET /involture/particelle/jobs/{id}`
- i job progressivi sono recoverable di default (`auto_resume=true`) e al restart backend vengono rimessi in coda come `queued_resume`

Politica anti-aggressiva:

- fascia diurna: throttle di default `900 ms` tra particelle e riesame dei record solo se non sincronizzati nelle ultime `24h`
- fascia serale dopo le `19:00` Europe/Rome: throttle ridotto a `350 ms` e riesame delle particelle gia dopo `6h`
- il workspace espone un pulsante `Doppia velocita` per il singolo job: il payload salva `double_speed=true` e dimezza la pausa calcolata (`450 ms` di giorno, `175 ms` in fascia serale)
- il workspace espone anche `Parallelo x2`: il payload salva `parallel_workers=2`, il backend apre due sessioni Capacitas dedicate e divide la coda particelle tra due worker con progresso condiviso sul job
- il job puo comunque essere lanciato manualmente dall'operatore, con `only_due=true` come default per evitare re-scrape inutili

## Policy runtime job

- tutti i processi Capacitas monitorabili da frontend devono usare job persistenti con stato su DB
- evitare `BackgroundTasks` o thread daemon come scheduler principale per processi lunghi
- ogni job monitorabile deve prevedere:
  - progress persistito in `result_json`
  - cleanup stale/orfani dopo restart o inattivita prolungata
  - distinzione esplicita tra stop del monitor frontend e stop del task backend
  - lista frontend compatta quando la coda e lunga: nel monitor `Avvisi pagamenti` la vista iniziale
    mostra al massimo 15 job, dando priorita a `processing` e `queued_resume`, con azione esplicita
    per espandere/nascondere il resto della coda
  - policy di recovery coerente con il dominio:
    - `avvisi pagamenti inCASS`: auto-resume attivo; errori credenziali temporanei non sono terminali
    - `particelle`: auto-resume attivo di default
    - `terreni`: auto-resume opzionale via payload job
    - `storico anagrafica`: auto-resume attivo di default

### Evidenze dai file locali

- `ricercaTerreni.aspx` usa `ajax/ajaxRicerca.aspx` per popolare la griglia risultati
- i risultati contengono gia campi strutturati utili:
  - `ID`
  - `PVC`
  - `COM`
  - `CCO`
  - `FRA`
  - `CCS`
  - `Foglio`
  - `Partic`
  - `Sub`
  - `Superficie`
  - `Anno`
  - `Voltura`
  - `Opcode`
  - `DataReg`
  - `BacDescr`
- la pagina `rptCertificato.aspx` contiene:
  - partita/scheda
  - utenza
  - soggetti/anagrafica
  - titoli (`Proprieta 1/1`, `1/9`, ecc.)
  - elenco terreni
  - riferimenti `Riordino`, `Maglia`, `Lotto`
- `dettaglioTerreno.aspx` espone:
  - estremi del terreno
  - parametri tecnici
  - dati di riordino (`RIORDINO_F`, `MAGLIA_RF`, `LOTTO_RF`)
  - segnali e azioni di porzione irrigua
  - operazioni di voltura/frazionamento/affitto

## Gestione comuni e frazioni

La ricerca Terreni non usa solo il comune amministrativo “piatto”.

Nei casi osservati:

- lo stesso comune puo avere voci multiple in autocomplete, ad esempio:
  - `04 DONIGALA FENUGHEDU*ORISTANO`
  - `05 MASSAMA*ORISTANO`
- casi simili sono attesi anche per Cabras e Simaxis

Regola implementativa:

- non usare il solo testo comune come chiave di ricerca
- salvare sia il valore scelto nella combo/autocomplete sia i codici tecnici correlati (`COM`, `FRA`, eventuale voce completa mostrata)
- distinguere sempre:
  - comune amministrativo
  - frazione/localita Capacitas
  - codice Capacitas della ricerca selezionata

## Casi di risposta da modellare

### Caso A — singola riga

Esempio osservato:

- comune `URAS`
- foglio `14`
- particella `1695`
- una sola riga risultato

Flusso:

- la griglia identifica un solo `CCO`
- il click su `Contrib.` apre la scheda `rptCertificato.aspx`
- tutti i dati della scheda vanno persistiti

### Caso B — piu righe storiche

Esempio osservato:

- comune `URAS`
- foglio `1`
- particella `680`
- cinque record per anni/volture differenti

Interpretazione:

- i record rappresentano storico consortile del terreno
- possono esserci piu righe per lo stesso anno
- possono esserci variazioni di scheda, voltura o utilizzatore reale
- il record “corrente” tende a essere la riga nera; le righe rosse rappresentano stati precedenti o storicizzati

Regola implementativa:

- non tenere solo la riga “attuale”
- salvare tutte le righe restituite dalla ricerca Terreni
- aprire e persistere le schede correlate per tutte le righe ritenute rilevanti
- salvare attributi di ordinamento/stato visuale per ricostruire il “current snapshot” senza perdere lo storico

## Modello tecnico minimo da supportare

La pipeline Capacitas Terreni deve produrre almeno tre livelli di dato:

1. `search result snapshot`
   - ogni riga della griglia ricerca Terreni
   - chiave naturale: `COM/FRA/PVC/CCO/CCS/ID/Anno/Voltura`
2. `scheda certificato snapshot`
   - contenuto completo di `rptCertificato.aspx`
   - soggetti, titoli, terreni, utenza, stato ruolo
   - per ogni intestatario: `IDXANA`, `IDXESA`, CF, dati di nascita, residenza, titoli, flag `deceduto`
3. `terreno detail snapshot`
   - contenuto completo di `dettaglioTerreno.aspx`
   - riordino, parametri, porzione irrigua, metadati terreno

Persistenza consigliata:

- salvare sia campi normalizzati sia `raw_html`/`raw_json` di audit
- usare snapshot storicizzati, non semplice overwrite
- per gli intestatari proprietari rilevati in Capacitas usare `cat_capacitas_intestatari` come snapshot sorgente e `cat_utenza_intestatari` come legame annuale verso `cat_utenze_irrigue`
- il link verso `ana_subjects` deve essere opzionale e derivare da match su `codice_fiscale` o fallback `source_external_id=IDXANA`
- il primo scrape valido costituisce la baseline iniziale del profilo in GAIA; gli scrape successivi aggiornano `ana_persons` solo dopo aver scritto uno snapshot in `ana_person_snapshots` quando i dati cambiano

## Script di verifica manuale

`backend/test_fix_verification.py` — tool operativo per testare sync e persistenza su una singola particella direttamente nel container backend.

```bash
docker exec -w /app gaia-backend python test_fix_verification.py <comune> <foglio> <particella>
# es: docker exec -w /app gaia-backend python test_fix_verification.py Cabras 24 37
```

Mostra stato DB pre/post sync, report sync (righe, certificati, unità, occupancies), intestatari con flag `deceduto` e collegamento `utenza_id` sulle occupancies.

Documentazione completa in `domain-docs/elaborazioni/capacitas/docs/CAPACITAS_DATA_RECOVERY.md` sezione 15.1.

## TODO successivi

## Credenziali — gestione

- Tabella: `capacitas_credentials`
- Cifratura: `CREDENTIAL_MASTER_KEY` (stessa del vault SISTER)
- Rotazione: `pick_credential()` seleziona la meno usata di recente, attiva, nella fascia oraria
- Fascia oraria: `allowed_hours_start`–`allowed_hours_end` (ora locale server)
- Auto-disable: dopo `_MAX_CONSECUTIVE_FAILURES` (default 5) fallimenti consecutivi

## Endpoints esposti

```
POST   /elaborazioni/capacitas/credentials
GET    /elaborazioni/capacitas/credentials
GET    /elaborazioni/capacitas/credentials/{id}
PATCH  /elaborazioni/capacitas/credentials/{id}
DELETE /elaborazioni/capacitas/credentials/{id}
POST   /elaborazioni/capacitas/credentials/{id}/test

POST   /elaborazioni/capacitas/involture/search
GET    /elaborazioni/capacitas/involture/frazioni?q=...
GET    /elaborazioni/capacitas/involture/sezioni?frazione_id=...
GET    /elaborazioni/capacitas/involture/fogli?frazione_id=...&sezione=...
POST   /elaborazioni/capacitas/involture/terreni/search
POST   /elaborazioni/capacitas/involture/terreni/sync
POST   /elaborazioni/capacitas/involture/terreni/sync-batch
POST   /elaborazioni/capacitas/involture/terreni/jobs         -> crea il job e avvia subito il background run
GET    /elaborazioni/capacitas/involture/terreni/jobs
GET    /elaborazioni/capacitas/involture/terreni/jobs/{id}
POST   /elaborazioni/capacitas/involture/terreni/jobs/{id}/run -> rerun manuale esplicito
```

## Mount in router.py

In `backend/app/modules/elaborazioni/router.py` aggiungere:

```python
from app.modules.elaborazioni.capacitas_routes import router as capacitas_router
router.include_router(capacitas_router)
```

## TODO successivi

- [ ] Verificare nomi campi form login (`Capacitas$ContentMain$txtUsername` ecc.)
- [ ] Estrarre i client di `incass` in `apps/incass/`
- [ ] Estrarre i client di `inbollettini` in `apps/inbollettini/`
- [ ] Organizzare ogni macro-modulo in sottopackage per servizi AJAX, parser e mapping risposta
- [ ] Aggiungere endpoint `/involture/search` con paginazione/cache opzionale
- [ ] Frontend: pagina `/elaborazioni/settings` → sezione "Capacitas" con gestione credenziali
- [x] Aggiungere client `TerreniClient` per `ricercaTerreni.aspx`, `rptCertificato.aspx`, `dettaglioTerreno.aspx`
- [x] Parser HTML strutturati per:
  - griglia ricerca terreni
  - scheda certificato
  - dettaglio terreno / riordino
- [x] Persistenza dei dati grezzi e normalizzati per il catasto consortile
- [x] Sync batch applicativo su piu particelle con report per-item
- [x] Job persistito e rilanciabile per batch Terreni
- [ ] Job di acquisizione massiva “Terreni Capacitas” in `elaborazioni`
- [ ] Lookup guidato `frazioni -> sezioni -> fogli` lato frontend
- [~] Matching automatico con `ana_subjects` e deduplica snapshot
  stato attuale: match su CF/fallback `IDXANA` per intestatari proprietari, con update di `ana_persons` storicizzato tramite `ana_person_snapshots`
