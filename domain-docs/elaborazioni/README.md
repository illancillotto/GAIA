# GAIA Elaborazioni

Area documentale dedicata al runtime operativo delle lavorazioni catastali.

Analisi operativa: [errori SISTER, cooldown e piano di efficienza AutoSync (25 settembre 2026)](docs/SISTER_AUTOSYNC_EFFICIENCY_ANALYSIS_2026-09-25.md).

Aggiornamento: [diagnosi account, controllo autenticazione e polling progressivo (28 settembre 2026)](docs/SISTER_AUTOSYNC_RELIABILITY_2026-09-28.md).

Verifica locale 7 ottobre 2026: [501 initPortale, classificazione soft, misure e report orario](docs/SISTER_INIT_PORTALE_501_RECOVERY.md). Rilascio CED non eseguito da questo intervento.

Ambito runtime attuale:
- visure per immobile
- visure per soggetto PF/PNF
- gestione CAPTCHA
- report e artifact diagnostici batch/richiesta
- dettaglio batch con credenziale finale per riga, ordine cronologico decrescente e contatori distinti di richieste, avvii e visure completate per credenziale (vedi `docs/BATCH_MONITORING.md`)
- pool credenziali SISTER con profilo default per worker e test connessione
- calendario settimanale opzionale per ogni credenziale SISTER, con disponibilita calcolata in `Europe/Rome`: il worker usa il profilo solo nelle fasce configurate, mentre i test manuali restano sempre eseguibili
- lease globale per `sister_username`: un account SISTER puo alimentare un solo runner alla volta tra batch e worker, anche se presente sotto utenti GAIA differenti; il rinnovo ogni minuto conserva la proprieta durante richieste lente e il rilascio avviene al checkpoint di pausa, fuori fascia e fine runner
- selezione fail-closed della convenzione SISTER `idConv=1050380` Profilo A, senza flag manuali sulle credenziali multi-ruolo
- correlazione persistita richiesta locale/remota, affinità con la credenziale SISTER, retry/backoff e fencing transazionale
- download PDF atomico con validazione firma e SHA-256
- naming PDF delle visure per immobile privo di dati dell'operatore SISTER: `COMUNE_FOGLIO_PARTICELLA[_SUBALTERNO].pdf`; lo username non viene salvato nel filename ne nel campo `codice_fiscale` del documento
- attesa CAPTCHA manuale protetta dallo stesso execution token usato per cancel, release e retry; il fallback manuale è disabilitato di default (`CAPTCHA_MANUAL_ATTEMPTS=0`) perché in produzione i CAPTCHA SISTER devono essere gestiti solo tramite Agent; se Agent esaurisce i tentativi, la richiesta fallisce in modo recuperabile/diagnosticabile invece di entrare in attesa manuale
- gestione asincrona delle visure storiche/analitiche SISTER: nessun reinvio automatico di una richiesta gia inoltrata; correlazione, credenziale e primo invio persistiti, recupero entro 24 ore con ricerca per categoria e giorni disponibili; dopo il polling il browser ripristina la home autenticata prima di aprire un nuovo form
- riempimento limitato del batch AutoSync: quando restano soltanto recuperi remoti rinviati, il planner aggiunge nuovo lavoro agli slot liberi dello stesso batch, senza sessioni o batch concorrenti; contratto e limiti in `docs/CATASTO_CONTINUOUS_SYNC.md`
- diagnostica login Capacitas con dump HTML/metadata del tentativo quando il token SSO non viene estratto
- provider `Bonifica Oristanese` con pool credenziali cifrato, test login HTTP su `https://login.bonificaoristanese.it/login`, helper DataTables condiviso, bootstrap `apps/registry.py` per le entity del portale e orchestratore di sync persistito su `wc_sync_job`
- provider `Poste Online` per recupero worker-only delle raccomandate online 2022-2023 da `posta-online.it`, con credenziali cifrate, test login accodato e import verso `ruolo/tributi`
- provider `STEP riscossione` in sola lettura (contribuenti, documenti, tributi, PDF e pagamenti della riscossione coattiva 2018-2021) con worker dedicato `elaborazioni-worker-step`, import dell'archivio dello scraper e collegamento esatto a `ruolo_avvisi` tramite `codice_cnc`: vedi [STEP_SYNC](docs/STEP_SYNC.md)

## Dashboard operativa

La pagina `/elaborazioni` espone il catalogo dei 15 servizi di sincronizzazione,
ricerca per nome/ambito, stati e pianificazioni. Contratto, sorgenti e verifiche
sono descritti in [Dashboard sincronizzazioni](docs/SYNC_DASHBOARD.md).

Superfici operative del modulo:
- il workspace canonico `/elaborazioni/sister` riunisce `Operativita visure` e `Stato portale` in due viste distinte; la prima apre in alto il blocco `Sincronizzazione catastale continua` (ON/OFF, credenziali, intervalli), poi il monitor operativo e le campagne permanenti **Particelle a ruolo** e **Anagrafiche a ruolo** come elenchi distinti, completi e paginati; entrambe considerano soltanto l'ultimo Ruolo completato, mentre il caricamento progressivo non mescola gli scope e resta owner-scoped;
- `/elaborazioni/visure` e `/elaborazioni/autosync` reindirizzano alla vista operativa canonica; `/elaborazioni/portal-health` reindirizza a `/elaborazioni/sister?view=health`;
- testata dashboard con accesso in modale a pianificazioni, credenziali e richieste; filtri con conteggi per tutti i servizi, attivi e da verificare
- card responsive di dimensioni uniformi con stato e ultimo avvio; dettagli, contatori, errori e monitor dedicato si aprono in modale conservando ricerca e filtro
- provider `Bonifica Oristanese` gestito nello stesso workspace `Credenziali`, con CRUD account e test autenticazione Laravel
- il provider `Bonifica Oristanese` espone anche `POST /elaborazioni/bonifica/sync/run` e `GET /elaborazioni/bonifica/sync/status`; sul runtime attuale sono abilitate le entity `report_types`, `reports`, `vehicles`, `refuels`, `taken_charge`, `users` (solo ruoli operativi), `areas`, `warehouse_requests`, `org_charts` e `consorziati`
- `GET /elaborazioni/bonifica/sync/status` restituisce anche il `params_json` dell'ultimo job per entity, usato dal frontend per mostrare range data e `source_total` letto dalla sorgente White
- i job Bonifica rimasti in stato `running` oltre la soglia `WC_SYNC_STALE_JOB_MINUTES` vengono marcati automaticamente come `failed` alla successiva lettura stato o al successivo avvio sync
- per `users` e `consorziati` il runtime applica una soglia stale dedicata (`WC_SYNC_USER_STALE_JOB_MINUTES`) e fetch dettagli concorrente controllato (`WC_SYNC_USER_DETAIL_CONCURRENCY`), cosi la sincronizzazione dei volumi piu alti non viene chiusa prematuramente come `failed`; `users` usa una query role-based sui ruoli configurati in `WC_SYNC_USERS_ROLE_IDS` invece del full scan globale e `consorziati` usa `WC_SYNC_CONSORZIATI_ROLE_ID`, con deduplica per `wc_id`, default a `16` richieste dettaglio concorrenti, timeout stale a `360` minuti e delay ridotti (`WC_SYNC_REQUEST_DELAY_MS=100`, `WC_SYNC_DETAIL_DELAY_MS=25`) per smaltire piu velocemente i dataset utenti ad alto volume
- se il backend viene riavviato mentre una sync WhiteCompany e in corso, i job rimasti `running` vengono marcati automaticamente come `failed` alla prima lettura dello stato, con dettaglio di job orfano; in questo modo la UI puo usare subito il pulsante `Rilancia` senza aspettare la scadenza stale
- il runtime blocca l'avvio di `refuels` e `taken_charge` se non esiste una base mezzi locale e il run non include anche `vehicles`, cosi evita import a cascata con errori prevedibili sui riferimenti veicolo
- la sync `vehicles` riallinea anche record gia presenti per `plate_number` o `wc_vehicle_id`, e isola gli errori per-record con savepoint per non lasciare la sessione SQLAlchemy in stato `PendingRollback`
- la sync `refuels` risolve prima l'id mezzo White via `GET /vehicles/search`, poi interroga `GET /vehicles/refuel/datatable` con `filter_code[]` per ogni mezzo locale gia sincronizzato; il runtime evita cosi il fetch massivo dei dettagli `edit/{id}` che faceva scadere i job piu lunghi
- la datatable WhiteCompany dei rifornimenti espone solo mezzo, operatore, data e km: la sync salva quindi eventi operativi parziali in `wc_refuel_event` invece di creare `vehicle_fuel_log` incompleti
- il completamento dei campi carburante mancanti passa dal dominio Operazioni tramite `POST /api/operazioni/vehicles/fuel-logs/import-fleet-transactions`, che importa il file Excel transazioni flotte, risolve la carta su `fuel_card.codice` (`Identificativo`) e riconcilia evento White, carta e fuel log GAIA
- il runtime Bonifica usa ora bootstrap test-safe in `backend/tests/conftest.py`: se l'ambiente locale contiene placeholder (`change_me`) per `DATABASE_URL` o `JWT_SECRET_KEY`, la suite pytest forza default sicuri di sessione senza richiedere override manuali per i test del provider
- il workspace `WhiteCompany Sync` in `/elaborazioni` espone progress bar e log operativo locale della run corrente, costruiti sui job restituiti da `sync/run` e sul polling di `sync/status`, per rendere leggibile l'avanzamento entity per entity durante l'esecuzione
- il workspace `GAIA Mobile Sync` in `/elaborazioni/gaia-mobile-sync` monitora il canale outbound GAIA -> gateway pubblico `gaia-mobile`, mostrando configurazione, ultimo run e storico audit dei push operatori senza toccare il contratto LAN `/api/mobile-sync/*`
- il workspace `Poste Online` in `/elaborazioni/posta-online` gestisce username/password del portale Poste, test login e job di recupero raccomandate; il backend salva e accoda, mentre il browser Playwright gira solo nel worker elaborazioni
- i job Poste vengono persistiti in `posta_online_registered_mail_sync_jobs` con `mode='credential_test'` per la verifica login e `mode='registered_mails'` per l'import raccomandate; gli esiti restano nella stessa cronologia operativa mostrata dalla UI
- l'import raccomandate Poste usa annualita fisse `2022` e `2023`, recupera contatti, id archivio e dettagli HTML con delay randomizzati configurabili (`min_delay_ms`/`max_delay_ms`), poi passa il payload al modulo `ruolo/tributi` per parsing, match indirizzo e anomalie
- per il portale Poste il flusso di ingresso valido parte da `https://corrispondenza.poste.it/`, apre `https://corrispondenza.poste.it/col/archivio.do?callback_url=https://corrispondenza.poste.it:443/col/archivio.do`, lascia che Poste reindirizzi verso `https://idp-business.poste.it/jod-idp-business/cas/login.html`, compila il form IdP e rientra sull'archivio `corrispondenza.poste.it/col/archivio.do`; il login diretto su IdP o da `www.posta-online.it` puo perdere payload/sessione e in caso di errore puo rientrare su `business.poste.it`
- `max_pages` e `max_details` non sono parametri anti-rate-limit: `null` significa sync completa di tutte le pagine archivio e tutti gli invii trovati; valori numerici servono solo per debug, test o recuperi parziali controllati
- la protezione anti-rate-limit e temporale: il worker aspetta tra contatti, pagine archivio e dettagli, inserisce una pausa lunga dopo blocchi di richieste e applica retry con backoff esponenziale e jitter su `429`, `500`, `502`, `503` e `504`; gli errori permanenti come `403` non vengono mascherati
- il dettaglio raccomandata viene scaricato con `POST https://corrispondenza.poste.it/col/dettaglio.do` e payload multipart `idInvio`, `numrows=""`, `controller="archivio.do"`; l'HTML di risposta viene decodificato rispettando il charset, con fallback `iso-8859-1`
- con `numrows=""` il dettaglio restituisce solo la prima pagina di 50 destinatari: se la tabella sembra piena il worker ripete la lettura con `numrows` esplicito e, se resta parziale, registra l'errore `truncated:<idInvio>` e chiude il job `completed_with_errors`; dettagli in `docs/POSTE_REGISTERED_MAIL_RECOVERY.md`
- `POSTA_ONLINE_STORAGE_STATE_PATH` puo salvare cookie/sessione Playwright tra run e `POSTA_ONLINE_CDP_URL` puo collegare il worker a un Chromium gia aperto per debug; in produzione il percorso normale resta headless con nuovo context Playwright, user-agent Chrome desktop, locale `it-IT` e viewport desktop
- il worker Poste non usa codice fiscale dal portale Poste: il collegamento all'utenza viene demandato alla logica Tributi tramite normalizzazione nominativo/indirizzo e classificazione `matched`, `ambiguous`, `unmatched` o `error`
- il workspace `Allineamento AdE` in `/elaborazioni/ade-alignment` governa il run comprensorio Agenzia Entrate fuori dal GIS; il backend accoda il run in `cat_ade_sync_runs` e il container `gaia-elaborazioni-worker-visure` esegue il download WFS aggiornando fase, messaggio operativo, `tiles_completed` e contatori live delle particelle/geometrie rilevate
- la dashboard mostra solo l'ultimo job per flusso Capacitas, incluso inCass; storico batch e documenti restano nei workspace dedicati
- WhiteCompany mantiene uno stato distinto per ogni entity restituita dall'API, con contatori di record sincronizzati, saltati ed errori
- l'ingresso `Visure` sostituisce i due accessi separati `Visura singola` e `Import batch`: apre il workspace unico `ElaborazioneRequestWorkspace`, che gestisce entrambe le modalità
- in `Scelta del flusso` le card sono in questo ordine: `AutoSync a ruolo`, `Batch recenti`, `Import batch`, `Visura singola`; la vista `/elaborazioni/sister` si apre su `AutoSync a ruolo`
- spazio riservato all'aggiunta futura di altri provider/processi senza rimescolare i flussi esistenti
- i link `Apri monitor` della dashboard navigano alla pagina dedicata, anche alla scheda inCass tramite `?section=incass`
- anche i punti di uscita frequenti nei workspace interni (`archivio batch/documenti`, `Capacitas`) riusano il pattern modale per ridurre i salti di pagina
- i workspace principali (`nuova richiesta`, `archivio batch`, `dettaglio batch`, `Capacitas`) sono renderizzati nativamente in overlay React; l'`iframe` resta solo come fallback per percorsi non ancora convertiti
- anche `Credenziali` e il viewer dei documenti catastali sono ora componenti nativi riusabili, quindi l'overlay non dipende piu dall'`iframe` nei percorsi operativi principali del modulo
- nel workspace `Credenziali` i blocchi `SISTER` e `Capacitas` sono collassabili, cosi la modale puo comprimere i pannelli non necessari senza perdere il contesto operativo
- la pagina completa `/elaborazioni/settings` nel tab SISTER usa pool e form a tutta larghezza: il riepilogo laterale `Dettagli SISTER` e il box `Flusso consigliato` sono stati rimossi perche duplicavano stato gia visibile nel pool, nell'header e nel form
- il workspace `Credenziali` gestisce ora piu credenziali SISTER per utente: ogni profilo puo essere attivo/disattivo, editabile e impostato come `default`; il worker usa il profilo default attivo, oppure il primo profilo attivo disponibile
- ogni card SISTER espone `Pausa e libera`: l'azione salva subito `active=false` e il worker, al checkpoint precedente il claim o successivo alla richiesta corrente, esegue il logout e chiude soltanto la sessione browser di quella credenziale; le altre sessioni continuano a lavorare e la riattivazione resta un'operazione esplicita dal form credenziale
- ogni card SISTER puo attivare `Usa solo fuori dall'orario dell'operatore` e configurare una o piu fasce per giorno; il preset propone lunedi-venerdi `15:00-07:30`, sabato-domenica tutto il giorno e il primo sabato del mese dalle `14:00`, con stato corrente e prossima disponibilita leggibili direttamente nella card
- il pool SISTER in `/elaborazioni/settings` usa card responsive senza tabella orizzontale e offre `Testa tutte`: la verifica include anche i profili disattivati, ma procede sempre in sequenza (avvio, polling fino all'esito terminale, account successivo) per non aprire sessioni SISTER concorrenti; avanzamento, esito per account, timeout e interruzione restano visibili nella stessa sezione
- le credenziali SISTER sono isolate per utente GAIA: `GET /elaborazioni/credentials` restituisce solo il pool del `current_user`; il vincolo DB e `UNIQUE (user_id, sister_username)`, quindi lo stesso username SISTER puo esistere su utenti GAIA diversi ma non due volte nello stesso pool utente
- il retry dei batch falliti rimette in coda solo le richieste `failed` e aggiorna il riferimento temporale del lotto, evitando che un batch rilanciato venga marcato subito come scaduto dalla pulizia dei `pending` orfani
- il worker visure usa tutte le credenziali SISTER attive dell'utente come pool concorrente: una sessione browser per credenziale, claim atomico delle richieste e prosecuzione del batch anche quando una singola utenza entra in cooldown
- per i batch condivisi del `super_admin` il pool concorrente comprende tutte le credenziali SISTER attive e disponibili per fascia, indipendentemente dal proprietario; gli altri ruoli restano limitati al proprio pool e i batch vincolati continuano a usare solo la credenziale selezionata
- il worker filtra il pool prima di aprire nuove sessioni usando il calendario della singola credenziale; gli intervalli con inizio successivo alla fine attraversano la mezzanotte e una sessione gia avviata completa la richiesta corrente senza essere interrotta
- durante un batch con pool condiviso il worker rilegge periodicamente le credenziali: un nuovo profilo attivo e disponibile entra nel lotto in corso con una nuova sessione browser, senza riavviare o interrompere i runner gia operativi
- i batch esplicitamente vincolati a una `credential_id` non espandono il pool; inoltre una credenziale rifiutata o messa in pausa non viene riavviata nello stesso lotto
- se tutte le credenziali attive sono temporaneamente fuori fascia, il batch resta `processing`, espone il messaggio di attesa e viene rivalutato almeno una volta al minuto; non viene marcato `failed` e riparte automaticamente al primo profilo disponibile
- la pausa di una singola credenziale non trasferisce a un altro account le richieste remote gia correlate: l'affinita SISTER resta vincolante e tali richieste vengono marcate non disponibili; se non restano credenziali attive o autenticabili, il batch viene rilasciato e puo essere ripreso dopo la riattivazione o l'aggiornamento del pool
- gli errori transitori `SISTER_SESSION_LOCKED`, timeout login/menu e `HTTP 500` del portale non falliscono subito il lotto: la richiesta viene differita, la credenziale entra in cooldown e il runner passa alla richiesta successiva disponibile
- un rifiuto esplicito `Credenziali SISTER rifiutate` / `Autenticazione fallita` segue la stessa protezione recuperabile: non deve produrre fallimenti in sequenza sulle particelle; per batch grandi si aggiorna e testa la password, quindi si riprende la batch rilasciata senza ricrearla
- la vista `/elaborazioni/sister?view=health`, disponibile agli admin e agli utenti con accesso Catasto, espone telemetria SISTER per utente: stato sintetico, tempi medi e P95 per fase, risposte HTTP 5xx, retry, cooldown, confronto tra credenziali, alert e ultimi eventi sanitizzati; ogni evento recente mostra anche l'etichetta della credenziale operativa, senza esporre username o password
- accanto al KPI `Esecuzioni`, Portal Health mostra il totale delle visure scaricate nella finestra selezionata, ripartito per formato (`Sintetica`, `Analitica`, `Completa` o valore osservato) e temporalita (`ATTUALITA`, `STORICA` o valore osservato)
- la testata mostra inoltre `Credenziali attive`, cioe le credenziali distinte con almeno un'esecuzione attribuita nella finestra, e `Media operazioni`, calcolata come esecuzioni uniche per credenziale attiva; gli eventi senza credenziale non entrano nel denominatore. Entrambi rispettano la finestra selezionata di 24 ore, 7 giorni o 30 giorni
- il riquadro `Pool credenziali` attribuisce a ogni profilo anche il numero di visure effettivamente persistite nella finestra, collegando `catasto_documents.request_id` alla credenziale della richiesta; i documenti privi di associazione restano nel totale generale ma non vengono assegnati a un profilo
- `GET /elaborazioni/portal-health` restituisce gli aggregati per finestre da 1 a 720 ore; `GET /elaborazioni/portal-health/events` espone fino a 200 eventi recenti e applica lo stesso filtro sul `current_user`
- gli eventi SISTER sono fail-open: un errore di persistenza della telemetria non interrompe il worker; URL completi, query string, password, CAPTCHA e dati catastali non vengono memorizzati
- la dashboard riepiloga gli stati dei servizi; i KPI di throughput e la diagnostica SISTER si consultano nei monitor dedicati, mentre `GET /elaborazioni/metrics` resta disponibile senza variazioni di contratto
- il polling della dashboard avviene ogni 30 secondi quando la pagina e visibile, anche senza job attivi; una lettura fallita non oscura gli altri servizi
- il catalogo e filtrabile per nome, descrizione e stato; `Aggiorna ora` rilegge gli stati senza avviare sincronizzazioni
- la modale `Pianificazioni automatiche` mantiene i toggle restituiti da `GET /elaborazioni/auto-job-controls` e apre le rispettive configurazioni in modale; il monitor catastale continuo resta raggiungibile dalla scheda `SISTER autosync`
- il workspace visure espone la sincronizzazione catastale continua: due campagne permanenti e separate per particelle a ruolo e anagrafiche a ruolo, elaborate in sequenza e con retry manuale dei fallimenti; il limite per ciclo resta un dettaglio tecnico di throughput, mentre la copertura secondaria di patrimonio consortile/anagrafe mantiene configurazione e priorità distinte
- `GET /elaborazioni/auto-job-controls` restituisce l’elenco aggregato dei controlli automatici mostrati in dashboard, mentre `PUT /elaborazioni/auto-job-controls/{control_key}` permette agli admin di attivare o disattivare ogni job dalla stessa sezione
- per `Visure NAS`, `WhiteCompany daily` e `WhiteCompany Operazioni live` il toggle dashboard viene persistito su tabella `elaborazione_auto_job_configs` e prevale sul default ambiente dopo il primo salvataggio, cosi il backend puo fermare o riattivare il job senza cambiare `.env`
- `WhiteCompany Operazioni live` sincronizza automaticamente `reports`, `taken_charge`, `warehouse_requests` e `refuels` ogni 60 minuti nella finestra `06:00`-`21:00` locale di default; la schedulazione usa `WC_SYNC_OPERAZIONI_LIVE_START_HOUR`, `WC_SYNC_OPERAZIONI_LIVE_END_HOUR`, `WC_SYNC_OPERAZIONI_LIVE_TIMEZONE` e `WC_SYNC_OPERAZIONI_LIVE_LOOKBACK_DAYS`
- gli scheduler `ANPR`, `Visure NAS`, `WhiteCompany daily` e `WhiteCompany Operazioni live` restano registrati al boot ma verificano il flag effettivo a runtime: il cambio stato da dashboard ha quindi effetto diretto sul giro successivo dello scheduler senza richiedere restart del backend

## Struttura

- `docs/`: documentazione canonica del modulo `elaborazioni`
- `docs/SYNC_DASHBOARD.md`: catalogo, selezione ultimo sync, stati, refresh e verifica della dashboard
- `docs/RUOLO_VISURE_AUTOSYNC_PLAN.md`: piano di implementazione dell'autosync visure per le particelle presenti a ruolo
- `docs/CATASTO_CONTINUOUS_SYNC.md`: contratto runtime, SLA, pool SISTER, API e rollback del planner perpetuo
- `docs/SISTER_DOWNLOAD_STALL_DEBUG_2026-09-06.md`: diagnosi dello stallo, correzioni locali, test e procedura di verifica del rilascio
- `capacitas/docs/CAPACITAS_DATA_RECOVERY.md`: guida operativa completa per recupero dati, storico anagrafico, Terreni e persistenza Capacitas
- `docs/CAPACITAS_POLITE_SYNC_2026-10-07.md`: limiti HTTP condivisi, cooldown, keep-alive e heartbeat dei sync Capacitas
- `GAIA_VISURE_PROMPT_1_ANALISI.md`
- `GAIA_VISURE_PROMPT_2_IMPLEMENTAZIONE.md`
- `GAIA_VISURE_PROMPT_3_REVIEW.md`

## Nota operativa

I tre file `GAIA_VISURE_PROMPT_*` restano volutamente nella root di `domain-docs/elaborazioni/`:

- non sono ancora consolidati come documentazione canonica
- restano input di lavoro e implementazione ancora da completare
- non devono essere spostati o riscritti finché la relativa implementazione non è chiusa

La documentazione stabile del modulo vive invece in `domain-docs/elaborazioni/docs/`.

## Configurazione operativa

Variabili principali del runtime visure:

- `ELABORAZIONI_PENDING_START_TIMEOUT_MINUTES`: scadenza dei batch `pending` mai avviati
- `ELABORAZIONI_CREDENTIAL_LOCK_COOLDOWN_SEC`: cooldown base dopo lock/sessione bloccata
- `ELABORAZIONI_REQUEST_RETRY_DEFER_SEC`: defer della richiesta quando viene rimessa in coda
- `ELABORAZIONI_MAX_REQUEST_ATTEMPTS`: budget massimo di retry worker per errori recuperabili SISTER; default operativo `50`, cosi blackout/ambiguità transitorie del portale non consumano subito una richiesta sana
- `ELABORAZIONI_INITIAL_REMOTE_POLL_ATTEMPTS`: numero di poll iniziali su `ConsultazioneRichieste` dopo che anche l'unico reinvio immediato della stessa visura ha restituito il documento in elaborazione; default `2`. Se il PDF non è pronto entro questi tentativi, la richiesta non fallisce e non blocca il runner: viene salvata come coda SISTER (`sister_remote_state=pending`) e ripresa più tardi con il polling completo
- `CAPTCHA_MANUAL_ATTEMPTS`: numero massimo di CAPTCHA manuali successivi sulla stessa richiesta; default produzione `0`, quindi il fallback manuale è disabilitato e i CAPTCHA sono gestiti solo tramite Agent/solver automatici
- `CAPTCHA_MANUAL_TIMEOUT_SEC`: finestra di attesa per ogni CAPTCHA manuale prima di fallire la richiesta; default operativo `900`
- `ELABORAZIONI_SISTER_500_COOLDOWN_SEC`: cooldown base per `HTTP 500` SISTER
- `ELABORAZIONI_SISTER_500_MAX_COOLDOWN_SEC`: tetto massimo del cooldown progressivo sui `500`
- `ELABORAZIONI_SISTER_500_GLOBAL_PAUSE_SEC`: pausa globale breve quando tutte le credenziali stanno colpendo `500`
- `ELABORAZIONI_SISTER_TELEMETRY_ENABLED`: abilita la registrazione strutturata degli eventi nel worker visure
- `ELABORAZIONI_SISTER_EVENT_RETENTION_DAYS`: giorni di conservazione degli eventi DB; default `30`
- `ELABORAZIONI_SISTER_ARTIFACT_RETENTION_DAYS`: giorni di conservazione di debug artifact e report; default `14`
- `ELABORAZIONI_SISTER_RETENTION_DRY_RUN`: calcola file, directory e byte eliminabili senza cancellare artifact o eventi
- `ELABORAZIONI_OPERATION_WINDOW_ENABLED`: abilita la finestra operativa oraria
- `ELABORAZIONI_OPERATION_START_HOUR`: ora locale di inizio finestra
- `ELABORAZIONI_OPERATION_END_HOUR`: ora locale di fine finestra
- `ELABORAZIONI_OPERATION_TIMEZONE`: timezone usata per finestra e KPI giornalieri
- `ELABORAZIONI_WORKER_FAMILIES_RUNTIME`: famiglie gestite dal worker runtime; default compose `runtime,poste`, necessario per processare i job Poste Online
- `ELABORAZIONI_WORKER_FAMILIES_VISURE`: famiglie gestite dal worker visure; default `visure`
- `ELABORAZIONI_WORKER_FAMILIES_AUTODOC`: famiglie gestite dal worker AUTODOC; default `autodoc`
- `POSTA_ONLINE_STORAGE_STATE_PATH`: path opzionale dove il worker salva/riusa lo storage state Playwright per Poste Online
- `POSTA_ONLINE_CDP_URL`: URL opzionale di Chrome DevTools Protocol per collegare il worker a un Chromium gia aperto durante debug operativo

Comportamento finestra operativa:

- un batch puo essere creato e avviato anche fuori fascia
- se il worker trova la finestra chiusa mentre il batch e `processing`, aggiorna `current_operation` con il messaggio di pausa automatica
- i runner non prendono nuove richieste finche la finestra non riapre
- alla riapertura la lavorazione riparte senza intervento manuale e senza perdere lo stato persistito del batch

Significato KPI runtime:

- `processed_requests`: richieste arrivate a stato terminale (`completed`, `failed`, `skipped`, `not_found`)
- `throughput_per_hour`: media `processed_requests / ore_finestra_analizzata`
- `success_rate`: percentuale `completed / processed_requests`
- `average_request_duration_seconds`: media tra `created_at` e `processed_at` delle richieste terminali
- `average_batch_duration_minutes`: media tra `started_at` e `completed_at` dei batch completati nella finestra analizzata

## Poste Online

Superfici principali:

- UI: `/elaborazioni/posta-online`
- credenziali: `POST/GET/PATCH/DELETE /elaborazioni/posta-online/credentials`
- test login: `POST /elaborazioni/posta-online/credentials/{credential_id}/test`
- job raccomandate: `POST/GET /elaborazioni/posta-online/raccomandate/jobs`
- rilancio job: `POST /elaborazioni/posta-online/raccomandate/jobs/{job_id}/run`

Regole operative:

- le credenziali Poste richiedono solo `username` e `password`; la password e cifrata con `CREDENTIAL_MASTER_KEY`
- il test login viene accodato come job worker e non scarica contatti, archivio o dettagli
- lo scraping non gira mai nel backend FastAPI: `posta_online_client.py` viene caricato dal worker elaborazioni tramite Playwright
- il client applica delay randomizzato tra richieste, backoff su `429/5xx` e limiti `max_pages`/`max_details`
- se il portale richiede OTP o autenticazione interattiva, il job fallisce in modo esplicito per intervento operativo
- i risultati del recupero vengono importati nei Tributi, dove sono gestite associazioni alle utenze e anomalie da indirizzo
