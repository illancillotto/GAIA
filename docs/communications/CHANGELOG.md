# Changelog
## 14 dicembre 2026 · PEC aggiuntive degli avvisi scarichi

- Nuovo `purpose = "pec_additional"`, ammesso solo per `source_module = "scarichi"`: un messaggio PEC per ogni PEC aggiuntiva del contribuente, con `active_key` `<numero avviso> P<sha256(indirizzo)[:12]>`, indipendente dalla PEC principale. Prima dell'invio il worker verifica che l'indirizzo sia ancora attivo in `ruolo_scarichi_extra_pecs` (nuovo `SELECT` in `worker-grants.sql`). Le evidenze riportano `recipient` e `purpose`. [Regole](../../domain-docs/ruolo/docs/scarichi/INVII.md#pec-aggiuntive).
- Il trigger `gaia_comm_cross_channel` non fa più bloccare a vicenda PEC e raccomandata dello stesso avviso scarichi (migrazione `20261214_1100`); i ruoli non cambiano.

## 14 dicembre 2026 · Permessi del worker per le PEC scarichi

- `worker-grants.sql` concede al ruolo `communications_worker` la lettura di avvisi, posizioni, paganti, allegati e allegati congelati degli scarichi, oltre alle PEC di prova, e `UPDATE (id)` su `ruolo_scarichi_notices`: PostgreSQL lo richiede per il `FOR SHARE` con cui il worker blocca l'avviso prima dell'invio; `id` è referenziato da quattro chiavi esterne e non può cambiare.
- In produzione gli stessi permessi sono stati concessi il 14/12/2026 su autorizzazione esplicita. Prima il worker si sarebbe fermato con `permission denied` su ogni PEC scarichi.

## 9 dicembre 2026 · PEC ed email sempre inviabili con conferma

- I blocchi gestionali di PEC ed email diventano avvisi: ogni operatore con la gestione dei tributi li vede in un riquadro arancione e invia dopo una conferma esplicita, con nota facoltativa. Non serve più la deroga del super admin.
- Restano bloccanti destinatario discordante o non verificato, annualità discordante, collegamenti mancanti e i controlli su documento e PDF. [Procedura per l'operatore](../../domain-docs/ruolo/docs/COMMUNICATIONS_SOLLECITI_2021.md#invio-con-avvisi-da-confermare), [contratto API](API_CONTRACT.md#avvisi-da-confermare-prima-dellinvio).

## 7 dicembre 2026 · Scorrimento continuo degli elenchi PEC ed Email

- Gli elenchi caricano altri 25 avvisi avvicinandosi al fondo del riquadro. **Carica altri** resta disponibile da tastiera e diventa **Riprova** dopo un errore. Il conteggio mostra gli avvisi caricati e il totale.
- L’aggiornamento degli stati ricarica tutte le righe già mostrate e mantiene la posizione. Se il totale cambia o una riga si ripete, l’elenco caricato viene riletto dall’inizio. Il cambio di filtro riparte dal primo avviso.
- Il controllo automatico segue al massimo 25 invii in coda o in corso, a partire dal messaggio aperto. API invariata; il Registro invii resta a pagine.

## 1 dicembre 2026 · Modifica avviso

Il flusso crea copie per eredi o coobbligati di avvisi GAIA definitivi,
ritira l’originale dalle code e conserva le evidenze pregresse. Poste
usa una prenotazione per destinatario. PEC ed email del 2021 usano
l’identità della copia e i recapiti di Utenze.
[Procedura e stati](../../domain-docs/ruolo/docs/EREDI_AVVISI_2021_2026-11-06.md#modifica-avviso).


## Ricevute nella scheda dell’avviso

- La scheda mostra esiti PEC, rapporti email, eventuale motivo di mancata consegna e download degli originali associati. Le PEC con verifica pendente compaiono con un’etichetta dedicata. Il registro può aprirsi sulla vista Ricevute dell’avviso selezionato.

## 1 dicembre 2026 · Composizione dei solleciti

- L’elenco e il compositore mostrano quando PEC ed email sono già state trasmesse al gestore. La revisione usa un comando unico di approvazione. I nuovi allegati principali PEC riportano intestatario e numero avviso nel nome.

## 1 dicembre 2026 · Registro invii e test delle caselle

- Il registro riunisce spedizioni, tentativi e ricevute. Per una spedizione fallita con esito certo si può preparare una nuova bozza e sottoporla a revisione. [Procedura per l’operatore](../../domain-docs/ruolo/docs/COMMUNICATIONS_SOLLECITI_2021.md).
- Il monitor mostra l’avanzamento e l’esito del test SMTP e IMAP di ogni casella. Il worker archivia una copia dei messaggi trasmessi in Inviati e cerca le ricevute anche nelle sottocartelle supportate. Il backend controlla l’accesso del worker al PDF locale prima della spedizione. [Manuale operativo](OPERATIONS.md).

## 30 novembre 2026 · Anteprima della coda

- Il monitor amministrativo distingue gli invii PEC/email dai test SMTP/IMAP e dalle acquisizioni di ricevute. Mostra fino a 50 operazioni con il totale completo e i riferimenti della spedizione. [Manuale operativo](OPERATIONS.md).
- Il compositore presenta la deroga individuale sotto il motivo del blocco e prima della scelta del mittente.
- Il frontend fissa a `7.30.1` la dipendenza di sviluppo `undici` usata da `jsdom`.

## 30 novembre 2026 · Solleciti e facsimili

- Il compositore PEC ed email mostra subito l’anteprima del modello grafico a tutta larghezza. L’operatore può richiuderla per consultare il PDF.
- Aggiunti filtro rapido e indicatore di gestione STEP nelle pagine Invio PEC ed Email.
- Abilitate copie digitali per canale dopo spedizione postale verificata, con protezione del PDF originale e migrazione `20261130_1100`.
- Pubblicate le pagine di prova per generare, rivedere e spedire un facsimile a un recapito inserito dall’operatore. [Guida dell’ufficio](../../domain-docs/ruolo/docs/COMMUNICATIONS_SOLLECITI_2021.md).

## 2026-11-17 — Amministrazione comunicazioni nel modulo Ruolo

- Corretto il menu NAS mostrato aprendo l’amministrazione dai solleciti PEC/email.
- Sidebar, indicatore del modulo e navigazione superiore mantengono Ruolo.
- Regressione coperta anche con menu mobile e ricaricamento della pagina.
- [Verifiche e rilascio](NAVIGATION_FIX_2026-11-17.md).

## 2026-11-17 — Sezione ICATASTO facoltativa

- Paragrafo e pulsante omessi se manca codice utenza o PIN dello snapshot PDF.
- Condizione selezionabile per blocco; anteprima valutata prima dei segnaposto.
- Conversione esplicita dei modelli ufficio, senza riscrivere lo storico.
- Righe vuote incollate non creano blocchi vuoti; limiti e controlli invariati.
- [Verifiche e stato del rilascio](CONDITIONAL_TEMPLATES_2026-11-17.md).

## 2026-11-12 — Editor dei template grafici

- Logo ufficiale CBO incorporato, titoli, paragrafi, elenchi, link HTTPS e pulsanti.
- Blocchi riordinabili, campi dell’avviso e anteprima; modello di partenza ancora modificabile.
- Corpo strutturato versionato, compatibile con i testi precedenti; MIME HTML e testo semplice.
- Anteprima/modifica del messaggio raccolte in pannelli apribili per lasciare spazio al PDF.
- Salvataggio bozza, approvazione e controlli individuali invariati; nessun invio reale.
- [Template grafici e verifica finale](RICH_TEMPLATES_2026-11-12.md). Lo stato del rilascio è registrato lì, separato dai risultati locali.


## 2026-11-07 — Modelli ufficio PEC/email (locale)

- Catalogo amministrativo e modelli modificabili, senza salvataggio/approvazione impliciti.
- Campi Ruolo specifici, importo complessivo e termine PDF, utenza/PIN univoci dallo snapshot; blocchi sui dati mancanti o non validi.
- Bonifico, rateizzazione e termine del 31 dicembre 2026 confermati dall'operatore; email esplicitamente di cortesia.
- 268 backend, 67 unit frontend, 18 smoke e otto E2E sintetici PASS; coverage runtime del ciclo 100% con branch.
- Audit sola lettura concluso su 1.195 PDF reali: 138 con PIN coincidente, zero discordanti; 1.057 senza PIN nel testo. Nessun rilascio, nuova migrazione/dipendenza, invio o modifica tributaria.

## 2026-11-07 — Eliminazione singola versione template

- Pulsante Elimina con conferma nativa che identifica template, canale e versione.
- DELETE amministrativo con confirmed=true; cancellazione logica, audit e idempotenza sotto lock PostgreSQL.
- Eliminati non riapprovabili/utilizzabili; messaggi/PDF, altre versioni e numerazione conservati.
- 197 backend, 63 unit frontend, 18 smoke e sei E2E PASS; runtime modificati coperti al 100% con branch.
- Rilascio mirato autorizzato alle 09:42:21 CET, backend `b259894c1ad4` e frontend `bf73b599a3e8`. Sei E2E candidata e sei live PASS; worker e dati invariati.
- Nessuna nuova migrazione, dipendenza, cancellazione reale o commit. Report sviluppo: TEMPLATE_DELETION_2026-11-07.md; rilascio: TEMPLATE_DELETION_RELEASE_2026-11-07.md.

## 2026-11-06 — Apertura del compositore dalla riga PEC/email

- Rimossi Componi/Apri comunicazione e la relativa colonna azioni; clic sulla riga o Invio/Spazio apre lo stesso workflow.
- Checkbox e Nuova revisione restano indipendenti; permessi, blocco durante caricamento e anteprima PDF preservati.
- Tre test aggiunti per tastiera/propagazione, lettore con storico e caricamento fallito; quindici test della workspace PASS, coverage del runtime 100%.
- Nessun cambiamento a API, DB, worker o dipendenze. Rilascio frontend autorizzato insieme alla schermata Solleciti semplificata; evidenze nel report Ruolo del 6 novembre.

## 2026-11-04 — Presenza recapito iniziale per canale

- Invio PEC apre con Presenza PEC=Presente; Invio Email con Presenza email=Presente.
- Prima richiesta server già filtrata, altro canale non vincolato; selezioni modificabili.
- Due test unitari parametrizzati verificano default e passaggi a Tutti/Assente; E2E verifica query e dropdown.
- Nessun cambiamento API, backend, database, dipendenza o logica di invio.
- Commit `2df77b43`, frontend `1318fd5bdc5c` pubblicato alle 12:13 CET; quattro E2E live sintetici PASS.
- Primo tentativo ripristinato per rilascio backend/Poste concorrente; secondo concluso preservando le nuove versioni.
- Verifiche e rollback della sola UI: CONTACT_FILTERS_2026-11-04.md.

## 2026-11-04 — Risoluzione gate sidebar e rilascio autorizzato

- Eliminati otto incrementi senza eccezioni o modifiche al gate.
- Ridotte duplicazioni dello stato vuoto, struttura DOM e indicazioni ripetute.
- Cleanup busy con finally e nuovo test di richiesta fallita con documento precedente.
- Ratchet, sincronizzazione ordinaria e baseline riproducibile PASS.
- 35 test mirati/coverage100%, regressione5470, smoke18, build/lint/types e 4+4 E2E PASS.
- Commit correzione `9ee72287`; frontend CED `6218c83aa7da` pubblicato alle 11:50 CET.
- Sei URL200, tre API401 e quattro E2E live con API simulate PASS; 49 container preservati.
- Nessun invio reale, migrazione o modifica dei worker. Stato e rollback in SIDEBAR_RELEASE_2026-11-04.md.

## 2026-11-04 — Sidebar composizione PEC/email (locale)

- Elenco a sinistra e compositore a destra in colonne uguali su desktop.
- Campi sopra PDF, poi checklist; composizione verticale su mobile.
- Componi aggiorna il pannello; il cambio avviso pulisce la selezione precedente.
- Tabella con scroll e azioni visibili; viewer e autorizzazione esistenti preservati.
- Test, coverage e build verificati; nessun nuovo rilascio o invio reale.
- Lint esteso ai test: corretto un prefer-const preesistente; otto test composer ripetuti PASS.
- Sincronizzazione baseline rifiutata per otto incrementi UI; quality gate completo FAIL, baseline e soglie preservate.
- Evidenze in SIDEBAR_REVIEW_2026-11-04.md.

## 2026-11-04 — Hardening e rilascio mirato CED autorizzato

- Query approvatore limitata a quattro colonne; il ruolo worker non legge
  hash delle password, username o recapiti degli utenti.
- Sei test RBAC e una prova PostgreSQL effettiva sui grant aggiunti; immagine
  candidata 132 PASS, coverage statement/branch 100%, nessuno skip/esclusione.
- Baseline del solo worker sincronizzata dopo ratchet e verificata in
  checkout isolato, senza includere le modifiche concorrenti.
- Artefatti CED, configurazione congelata e rollback compatibile preparati.
  Backup/checksum/restore integrale e migrazione/RBAC sul clone PASS; nove
  GET autenticati sul clone PASS. Regressione backend 8.030 PASS/472 SKIP.
- Hardening committato in `e39cbafc`. Migrazione `20261103_1200`, ruolo ristretto
  e backend/frontend/worker distribuiti su nuova autorizzazione.
- Pagine PEC/email/admin pubblicate; nove GET autenticati e tre 401 PASS,
  sette pagine/health e asset PDF.js HTTP 200. Altri 33 container preservati.
- Pausa globale attiva, trasporti false, zero account/messaggi/job e due template
  draft. Configurazione caselle e collaudo reale restano necessari.
- Stato e residui, inclusa la rotazione delle credenziali esposte nell'output
  preparatorio, in DEPLOYMENT_REPORT_2026-11-04.md. Nessun invio reale.

## 2026-11-03 — Implementazione iniziale e collaudo isolato

- Audit del checkout e individuazione dei contratti Ruolo/Registro/Poste.
- Outbox Communications, account e template versionati, snapshot binari privati.
- Autorizzazioni individuali, ricevute di rendering, API protette e job persistenti.
- Worker indipendente con trasporti TLS, IMAP readonly, parsing PEC/DSN e audit.
- Nuove pagine PEC/email e amministrazione; viewer PDF.js e checklist.
- Suite sintetiche e regressioni descritte in TEST_REPORT; nessun invio reale o rilascio.

- Recovery: tentativi e Registro coerenti con uncertain dopo crash/eccezione;
  lease token mai restituito da dispatch.
- Health per processo, overlay senza privilegi/root filesystem scrivibile,
  grants allowlist e configurazioni prive di credenziali.
- Backend123PASS,100% statement/branch; frontend89PASS nel perimetro,100%;
  regressione frontend5468PASS e Ruolo1090PASS/407SKIP.
- Chromium reale: quattro flussi PEC/email desktop/mobile con PDF tre pagine.
- Guide provider ufficiali consultate; nessun test su casella reale.
- Documentazione completa: configurazione, operatore, collaudo, rilascio/rollback,
  decisioni esterne, integrazione Registro/Poste e limiti della conservazione.
- Fingerprint include tutti i metadati sorgente; errori PDF NAS normalizzati.
- Failed prima di effetti irreversibili annullabili con audit per nuova revisione;
  evidenze sending/submitted/uncertain impediscono comunque annullamento.
- Suite backend completa:8015PASS/471SKIP, nessuna failure; skip mantenuti visibili.
- Regressione worker Posta Online:166PASS su12file, incluse6 prove PG reali isolate.
- Ripetuti quattro flussi Chromium sull'ultima build; ESLint mirato senza errori.
- Fixture PDF classificata binaria con attributo Git specifico, senza modificarne i byte.
- Ratchet finale PASS; sincronizzazione baseline rifiutata per metriche Poste
  preesistenti fuori perimetro, senza modificare baseline o soglie.

## Commit locali

- 40b324ac: backend, migrazione, outbox, trasporti, worker e test sintetici.
- 599e1ccf: interfaccia PEC/email/amministrazione, PDF.js, test e documentazione.
- Chiusura: report finali, attributo binario fixture e limite baseline documentato.

Nessun push, PR, merge o deployment eseguito.

## Verifica finale del ciclo

- Nessuna nuova feature o modifica runtime. Nessun deployment.
- Due test reali aggiunti: roundtrip SQLite della migrazione e pagamento
  persistito dopo review attraverso il repository Ruolo reale.
- Coverage backend esteso ad Alembic:125PASS,1639statement/336branch100%.
- Frontend89PASS con coverage100%, suite5468PASS, smoke18PASS, E2E4PASS;
  ripetuti build:clean, type-check e lint.
- Worker Poste166PASS e strumenti qualità270PASS.
- Riparazione baseline già committata, verificata e revisionata separatamente
  nel commit d826c904; nessuna soglia/esclusione/engine alterato.
- Matrice e stato conclusivo in FINAL_REVIEW.md, avanzamento in PROGRESS.md.
- Regressione backend generale ripetuta:8022PASS/471SKIP,0failure/error;
  ragioni degli skip aggregate da JUnit e distinte dalle125prove dedicate.
- npm audit produzione:0vulnerabilità note; hash runtime/migrazione invariati.
- Gate finale complessivo FAIL: setup PG collettivo fallito anche sul commit
  di partenza; prove legacy/PostGIS/GIS non interamente verificabili.
- Recuperate428prove PG in38processi isolati;9skip SQLite intenzionali.
 32prove schema/PostGIS e2GIS restano non verificate.

## 2026-11-04 — Registro recapiti tipizzati (non rilasciato)

PEC/email per aziende e persone tramite registro Utenze condiviso, selezione
univoca e filtri coerenti, stati attivo/revisione/revocato, audit e versione.
Migrazione `20261104_1400`, API admin e valutazione delle fonti senza inferenze
dal dominio. Audit reale dei solleciti 2021 con report privato. Nessun backfill
in produzione o invio; 14 discordanti preservati. Dettagli e limite del gate
preesistente in CONTACT_CLASSIFICATION_2026-11-04.md.

## Anteprima immediata — 4 novembre 2026

Anteprima sorgente autenticata immediata; PDF multipagina prima della bozza, hash alla creazione, gestione risposte obsolete, SHA-256 compatibile con HTTP intranet. Nessuna modifica ai trasporti, al database o alle prenotazioni Poste nel rilascio preview.

Dettagli: [SOURCE_PREVIEW_2026-11-04](SOURCE_PREVIEW_2026-11-04.md).

Pubblicazione preview completata alle 16:32:01 CET: PDF reale 2021 verificato, quattro E2E live con API simulate PASS. Registro recapiti/migrazione ancora non pubblicati; elenco PEC legacy ancora 17. Vedere SOURCE_PREVIEW_2026-11-04.md per rollback, matrice e limiti del gate.

## 2026-11-05 — Registro recapiti pubblicato sul CED

- Migrazione additiva e resolver PEC/email per persone e aziende.
- 252 classificazioni e quattro valori storici invalidi in quarantena, 256 audit.
- Liste verificate: 47 righe PEC, una email; nessun invio reale.
- Report ufficio per 14 soggetti discordanti e 191 ulteriori recapiti da verificare.
- Snapshot configurazioni, rollback e backup mirato verificato; frontend/Poste preservati.
- Test di quarantena per persone/aziende; documentazione in [CONTACT_RELEASE_2026-11-05](CONTACT_RELEASE_2026-11-05.md).
