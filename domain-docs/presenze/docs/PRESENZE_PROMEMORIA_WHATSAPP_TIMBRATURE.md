# Promemoria WhatsApp per timbrature incomplete

Stato al 2026-09-15: **implementato, disattivo** (provider vuoto nella configurazione GAIA).
Il motore vive in GAIA perché lavora sui dati Presenze live, sull'anagrafica di riferimento
(collegamenti utente, profilo operatore, telefono) e sullo scheduler di piattaforma. GATE non
ha logica WhatsApp.

## Chi puo inviare (dal 2026-12-18)

Il 17/12/2026 alle 13:55 tutti gli invii sono stati fermati svuotando il provider. Il
18/12/2026 si e deciso che gli avvisi WhatsApp li manda **solo HR** (ruolo `hr_manager`),
**solo dalla console GATE**:

| Origine | Regola |
|---|---|
| Promemoria automatici (scheduler) | Spenti finche `PRESENZE_WHATSAPP_AUTOMATIC_ENABLED` non e `true` nell'ambiente del platform-scheduler (default `false`) |
| Invio manuale da Giornaliere GAIA | Disattivato per tutti: la route risponde `403` "Invio WhatsApp da GAIA disattivato" |
| Richiesta da GATE (`send_whatsapp_anomaly`) | Solo se l'autore ha ruolo `hr_manager`; capi operai, capisettore e amministratori ricevono `GAIA_WHATSAPP_HR_ONLY`, non ritentabile |
| Prova avvisi da GATE (`send_notice_test`) | Invariata: HR e super admin, solo verso il numero scritto da chi prova |

Le regole valgono a provider attivo (`waha`); con provider vuoto non parte nulla.

## Canale

**Gateway non ufficiale self-hosted WAHA** (WhatsApp HTTP API), container `gaia-waha` collegato
via QR a un numero aziendale come sessione WhatsApp Web, motore `NOWEB`. Le API ufficiali Meta
sono state scartate.

| Rischio | Mitigazione |
| --- | --- |
| Blocco del numero da parte di WhatsApp | Numero **dedicato** intestato all'ente (mai quello principale), SIM attiva su un telefono, account usato a mano qualche settimana prima degli invii automatici; ritmo di invio dosato (sotto). |
| Sessione scollegata | Il dispatcher si ferma al primo 401/403/404/422 di WAHA o dopo 3 errori di fila; le giornate non notificate vengono ricalcolate all'esecuzione successiva. |
| Nessuna garanzia né supporto | Avviso di cortesia: le anomalie restano in GAIA e il riferimento resta il superiore diretto. |
| Aggiornamenti WhatsApp che rompono WAHA | Fissare la versione con `PRESENZE_WAHA_IMAGE`; `latest` solo per prove. |

Messaggio:

```text
Ciao Angelo, per queste giornate la timbratura risulta incompleta:
• lun 14/09: uscita mancante (ingresso 07:02)
• mar 15/09: nessuna timbratura

Rivolgiti al tuo capo operaio per regolarizzarla.
Messaggio automatico GAIA. Rispondi STOP per non ricevere più questi avvisi.
```

### Testo in base al ruolo (dal 2026-12-17)

Cambia solo l'indicazione finale; saluto, giornate e riga STOP restano uguali.
`services/punch_reminder_roles.py` ricava il ruolo dalla qualifica in vigore in
Organigramma (`org_assignment.position_code`, struttura `organigramma`, incarico
attivo e nelle date; con piu incarichi vale la qualifica piu alta).

| Destinatario | Qualifica | Promemoria automatico | Avviso manuale, se la correzione su INAZ non riesce |
| --- | --- | --- | --- |
| Operaio | nessuna, contratto non impiegato | Rivolgiti al tuo capo operaio per regolarizzarla. | rivolgiti al tuo capo operaio |
| Capo operaio | `capo_reparto` o `capo_operai` | Inserisci la richiesta di correzione su INAZ. Se non riesci, rivolgiti al tuo caposettore. | rivolgiti al tuo caposettore |
| Impiegato | nessuna, `contract_kind=impiegato` | come il capo operaio | rivolgiti al tuo caposettore |
| Caposettore, dirigente | `capo_settore`, `dirigente` | Inserisci la richiesta di correzione su INAZ. Se non riesci, contatta l'ufficio del personale. | contatta l'ufficio del personale |

In produzione i capi operai sono registrati come `capo_reparto`: nessun
collaboratore ha `capo_operai` (verifica del 2026-12-17). Per cambiare il testo
ricevuto da una persona si corregge la qualifica in Organigramma. La mail chiesta
da GATE (`send_email_anomaly`) resta con il testo unico.

## Flusso

```text
platform-scheduler (watcher ogni minuto; cron configurato in PostgreSQL, Europe/Rome)
  └─ punch_reminder_job.run_punch_reminder_job      advisory lock Postgres
       ├─ load_reminder_inputs        presenze_daily_records + presenze_daily_punches
       ├─ load_reminder_contacts      operator_profile.phone + application_users.is_active
       ├─ select_punch_reminders      regole sotto
       └─ dispatch_punch_reminders    check-exists → sendText → pausa casuale
            └─ record_dispatch_outcome   presenze_whatsapp_messages (+ notified_days)
gaia-waha ──webhook HMAC──▶ backend POST /presenze/whatsapp/webhook
            message.ack → SENT/DELIVERED/READ/FAILED     message "STOP" → opt-out
```

Una giornata viene registrata in `presenze_whatsapp_notified_days` dopo `SENT`
(accettazione WAHA, non prova di consegna). `NOT_ON_WHATSAPP` non e una notifica.
Un ack `FAILED` riapre la giornata, salvo che sia gia consegnata/letta.
I rinviati restano in `presenze_whatsapp_pending_days` anche oltre il lookback:
si ricalcolano sui dati correnti e vengono eliminati se corretti o giustificati.
Prima dell'invio si rileggono mapping, profilo, telefono, STOP e timbrature,
anche dopo la verifica numero; la fascia oraria viene ricontrollata dopo la pausa.

Il lock usa una transazione su connessione PostgreSQL dedicata: i commit dei
messaggi non rilasciano o trasferiscono il lock. Ogni invio viene preceduto da
un tentativo `SENDING` persistente collegato alle giornate pendenti. Un timeout,
errore server o risposta sendText senza ID produce `UNKNOWN`; un crash lascia
`SENDING`. Entrambi bloccano il retry automatico delle giornate: non esiste una
garanzia exactly-once offerta da WAHA. Un esito incerto ferma il batch corrente.
Risposte check-exists senza booleano sono errori, non numeri inesistenti.

Le ricevute sono persistite anche se arrivano prima della risposta sendText;
si riconciliano alla registrazione dell'esito e all'avvio del job successivo.
READ/DELIVERED non vengono retrocesse da callback tardive FAILED.

## Regole di selezione (`services/punch_reminders.py`)

- **Solo giornate chiuse**: nuove candidate da `oggi - PRESENZE_WHATSAPP_LOOKBACK_DAYS`
  a ieri (Europe/Rome), piu giornate gia pendenti; solo collaboratori attivi.
- **Solo errori di timbratura**: uscita mancante, ingresso mancante, due ingressi senza uscita.
  "Nessuna timbratura" solo con `PRESENZE_WHATSAPP_INCLUDE_MISSING_PUNCHES=true`, `teo_minutes > 0`
  e orario diverso da SAB/DOM/RIPTURN. Ritardi, uscite anticipate, permessi e ore mancanti non
  generano messaggi.
- **Esclusi**: giornate validate; assenze giustificate (`resolve_export_absence_code`, oppure
  `absence_minutes >= teo_minutes` se il riepilogo INAZ non lo smentisce). Dal 2026-12-10
  (`services/absence_coverage.py`) non e giustificata una giornata il cui riepilogo
  (`detail_day_summary`) riporta "Assenza da Giustificare" maggiore di zero o "Giorno
  Lavorato": `absence_minutes` conta anche le ore mancanti di una giornata senza timbrature e,
  quando INAZ indica zero ore di assenza, l'import lo valorizza da un altro campo. Prima della
  correzione queste giornate venivano scartate in silenzio, compreso l'avviso chiesto da GATE
  (es. 02/11/2026, rifiuto "Giornata non chiusa, validata o assenza gia giustificata"). Su
  1/11-9/12 la correzione rende segnalabili 573 giornate: 529 senza timbrature (inviate solo
  su richiesta manuale, il job automatico ha `include_missing_punches=false`) e 44 con
  timbrature incomplete. Festivita godute e permessi restano esclusi.
- **Identità fail closed**: solo `presenze_collaborators.application_user_id`, con la stessa
  coerenza record/collaboratore del payload GATE (`canonical_record_gaia_user_id`). Nessun
  matching per nome, matricola o telefono.
- **Telefono**: `operator_profile.phone` normalizzato E.164; per +39 solo cellulari. Nessun
  fallback su `application_users.phone_extension` (è l'interno d'ufficio).
- **Un messaggio per collaboratore** con tutte le giornate aperte; **opt-out** vince su tutto.

Motivi di scarto: `operator_not_linked`, `operator_profile_missing`, `operator_disabled`,
`opted_out`, `phone_missing`, `phone_invalid` (restituiti nel report del job e nel log).

`operator_disabled` dipende solo da `operator_profile.is_active`. Fino al 2026-12-10 serviva
anche l'utente GAIA attivo (`application_users.is_active`): 94 dei 183 collaboratori attivi
con giornaliere da novembre hanno l'utente disattivato perché non entrano in GAIA, e nessun
promemoria o avviso li raggiungeva. L'utente resta disattivato e non può accedere; chi ha
lasciato il CBO è escluso dal collaboratore non attivo in INAZ.

## Ritmo di invio (`services/punch_reminder_dispatch.py`)

| Parametro | Variabile | Default |
| --- | --- | --- |
| Pausa casuale tra messaggi | `PRESENZE_WHATSAPP_MIN/MAX_DELAY_SECONDS` | 25–75 s |
| Messaggi per esecuzione | `PRESENZE_WHATSAPP_MAX_PER_RUN` | 40 |
| Fascia oraria (lun–ven) | `PRESENZE_WHATSAPP_SEND_START/END_HOUR` | 08–19 |
| Stop su errori consecutivi | — | 3, o subito su errore di sessione/API key |
| Verifica numero | — | `check-exists` prima di ogni invio |

## Tabelle (migration `20260915_1200`, `20260915_1300` e `20260915_1400`)

- `presenze_whatsapp_messages`: esito di ogni tentativo, testo inviato, giornate, id WAHA, ack.
- `presenze_whatsapp_notified_days`: unicità `(kind, collaborator_id, work_date)`.
- `presenze_whatsapp_opt_outs`: per `application_user_id`; `source=whatsapp_reply`.
- `presenze_whatsapp_pending_days`: chiave collaboratore/giornata e ultimo tentativo.
- `presenze_whatsapp_receipts`: ricevuta WAHA monotona per ID messaggio, per
  non perdere callback anticipate o duplicate.
- `presenze_whatsapp_config`: singleton con provider, collegamento WAHA, cron e
  limiti runtime. API key e chiave HMAC sono cifrate con `CREDENTIAL_MASTER_KEY`;
  le API restituiscono solo i flag di presenza e mai i segreti in chiaro.

## Recupero esiti incerti

Non cambiare automaticamente SENDING/UNKNOWN in FAILED. Verificare nella
sessione WAHA destinatario, testo e orario. Se l'esito non e dimostrabile,
mantenere la quarantena. Dopo verifica amministrativa, usare il servizio
`reconcile_uncertain_attempt(db, attempt_id, sent=..., evidence=...,
provider_message_id=...)`: richiede evidenza non vuota, ID WAHA se inviato,
lock esclusivo e stato ancora incerto. L'evidenza deve identificare l'autore
e la verifica svolta. Un invio confermato chiude le giornate; una mancata
spedizione confermata consente la rivalutazione automatica dei dati correnti.
La riconciliazione e disponibile nella dashboard amministrativa tramite una
route autenticata riservata ad `admin` e `super_admin`. Non esistono route
pubbliche per questa operazione.

Il ricontrollo riduce la finestra di concorrenza: uno STOP o una correzione
successivi all'ultimo controllo, con richiesta WAHA gia in partenza, non
possono annullare atomicamente l'invio esterno.

## Verifica correzioni review (2026-09-15)

56 test mirati passati, inclusi PostgreSQL 16 temporaneo per lock con commit,
rilascio su eccezione, upsert ricevute, upgrade/downgrade delle due migration
e vincolo giornate duplicate. Coverage full-file dei sei runtime corretti:
513/513 statement e 104/104 branch, 100%. Ruff e ratchet contro `2507f223`
passano; nessuna nuova violation error-level. Nessun commit, deploy o invio
reale; provider invariato e disattivo.

## Dashboard amministrativa

### Compatibilita risposta sendText NOWEB

La versione WAHA NOWEB installata puo restituire il messaggio Baileys grezzo:
`key.id`, `key.remoteJid`, `key.fromMe` e opzionalmente `key.participant`, senza
`id` al primo livello. Il sender accetta questo formato oltre a `id` stringa
e `id._serialized`, ricostruendo lo stesso ID delle ricevute WAHA (inclusa
normalizzazione JID telefono/device e LID). Un ID normalizzato ha precedenza.
Chiavi incomplete o non riferite a un messaggio uscente restano `UNKNOWN`:
nessun reinvio automatico e nessuna conferma inventata.

Un tentativo gia registrato come `UNKNOWN` non viene corretto retroattivamente
dal parser. Se il testo e arrivato, non reinviarlo: verificare il messaggio
nella sessione WAHA e riconciliare l'invio con ID provider ed evidenza usando
la funzione dello storico. La sola etichetta `invalid_response` non significa
che la consegna sia fallita.

### Invio manuale da Giornaliere

Dal dettaglio di una giornata passata non validata, gli amministratori con
accesso Presenze possono usare **Prepara messaggio WhatsApp**. Il comando e
disponibile anche nel dettaglio Anomalie tramite il componente condiviso.

1. Aprire il collaboratore e la giornata interessata.
2. Premere **Prepara messaggio WhatsApp**: l'anteprima mostra destinatario,
   numero canonico, data, motivo e testo completo. Questa operazione non invia.
3. Verificare e, se necessario, chiarire il **Motivo dell'anomalia**. Il testo
   invita ad aprire quella giornata su INAZ, verificare timbrature e
   giustificativi e inserire la richiesta di correzione appropriata alle ore
   effettivamente lavorate o all'assenza. Non inserire dati sanitari o altri
   dettagli sensibili nel motivo.
4. Per inviare fuori fascia o nel weekend, selezionare **Invia anche fuori
   fascia oraria e nel weekend (solo questo messaggio)**. La casella e
   disattivata inizialmente e si azzera quando si riapre l'anteprima o si cambia
   giornata. Non cambia la configurazione degli invii automatici.
5. Premere **Conferma e invia WhatsApp**, oppure **Conferma simulazione** se il
   provider e `dry_run`. Annullare o cambiare giornata non invia nulla.
6. Controllare esito, consegna e lettura nello storico WhatsApp. `SENT` indica
   l'accettazione del provider, non dimostra lettura o correzione in INAZ.

Se manca il profilo operatore o il numero e assente/non valido, il riquadro
mostra **Aggiungi numero WhatsApp**. Inserire il telefono del collaboratore
(preferibilmente con prefisso `+39`) e scegliere **Salva numero e prepara
messaggio**: viene aggiornato `operator_profile.phone` dell'utente GAIA
canonico, creando il profilo se assente, e ricaricata l'anteprima. Il salvataggio
non invia messaggi: serve ancora la conferma dell'anteprima. Senza mapping
canonico non viene offerta questa azione; non e un modo per aggirare STOP o
gli altri controlli di idoneita.

Il manuale seleziona una sola giornata e ignora il lookback automatico, senza
ampliarlo per gli altri collaboratori. Sono supportate timbrature incomplete,
giornate lavorative attese senza timbrature e descrizioni INAZ disponibili
nelle colonne `anomaliagiornata`, `Anomalia giornata` o `col_1`. Un errore
tecnico di acquisizione o un generico stato rosso non viene trasformato in una
causa inventata: senza motivo comunicabile l'anteprima viene rifiutata.

Restano obbligatori mapping canonico, collaboratore e contatto attivi, numero
valido, assenza di STOP, giornata chiusa non validata e non gia giustificata.
Giornate gia notificate o con tentativi `SENDING`/`UNKNOWN` sono bloccate.
Il manuale rispetta normalmente la fascia oraria lun-ven; la scelta esplicita
nell'anteprima permette di ignorare soltanto il vincolo di ora e giorno della
settimana per quel messaggio. Pausa minima e tutti gli altri controlli restano
obbligatori. Il manuale condivide il lock PostgreSQL con il job automatico.
I dati vengono ricontrollati dopo
il preflight del numero; un'anteprima divenuta obsoleta richiede riapertura.
Non ci sono retry automatici. Un esito incerto richiede verifica dello storico
e riconciliazione prima di ogni nuovo invio.

API, entrambe riservate ad `admin`/`super_admin` con modulo Presenze:

- `GET /presenze/whatsapp/daily/{record_id}/preview`: anteprima read-only.
- `POST /presenze/whatsapp/daily/{record_id}/send`: conferma con `fingerprint`
  dell'anteprima, `reason` (5-1500 caratteri) e `allow_outside_window`
  (booleano opzionale, default `false`); restituisce `message_id` e
  `status`. Nessun numero o identificativo destinatario e accettato dal client.

Lo storico conserva il testo effettivo e una sola giornata; `days_json`
registra anche `source=manual`, `record_id` e `requested_by_user_id`.
Nessuna modifica al template o alla selezione del job automatico.

Per il rilascio aggiornare sia backend sia frontend: distribuire solo uno dei
due non rende disponibile il flusso completo. Il deploy non abilita il
provider: se la console indica modalita di prova, anche il manuale rimane una
simulazione. Per invii reali serve la scelta esplicita **Invio attivo** nella
configurazione super_admin, con sessione WAHA collegata.

### Invio richiesto dalla console GATE (dal 2026-12-10)

Dal 2026-12-18 la richiesta e accettata solo da HR (vedi "Chi puo inviare").
In origine, dal dettaglio anomalia o giornaliera della console GATE, HR, capi operai e
responsabili potevano chiedere l'invio dello stesso avviso manuale. GATE accoda
la pending action `send_whatsapp_anomaly` (payload `record_id`, `reason`,
`gaia_user_id` dell'autore); il poller degli avvisi di GAIA
(`app/scripts/gate_notice_polling.py`, ogni 30 secondi, thread separato da
quello dei refresh collaboratore che resta a 3 secondi) la legge con
`?action_type=send_whatsapp_anomaly` e `?action_type=send_email_anomaly`
(`services/gate_notice_commands.py`) ed esegue
`services/gate_whatsapp_command.py` o `services/gate_email_command.py`.

- L'autore deve vedere la giornata in GAIA come per le altre pending action
  GATE: ruoli con visibilita completa, oppure capo squadra della squadra del
  collaboratore in quella data. Il resto dei controlli e quello dell'invio
  manuale (mapping, numero, STOP, giornata chiusa non validata, gia notificata).
- Invio gia in corso, pausa tra messaggi e fascia oraria non fanno fallire il
  comando: resta in coda e parte al primo controllo utile. Non esiste la
  casella "fuori fascia" per gli invii da GATE.
- Ogni altro rifiuto completa il comando come fallito, con il motivo leggibile
  mostrato in GATE.
- La ricevuta `gate_mobile_action_receipt` viene salvata prima dell'invio. Se
  il poller si ferma durante un invio, il comando viene chiuso con
  `GAIA_WHATSAPP_OUTCOME_UNCERTAIN` e non viene ripetuto: verificare lo storico.
- L'esito (`SENT`, `DRY_RUN`, `FAILED`, `UNKNOWN`) torna a GATE
  nell'acknowledgement (`details.status`); lo storico GAIA registra
  `requested_by_user_id` dell'autore GATE.

Con il provider in `dry_run` anche gli invii da GATE restano simulazioni.
Una simulazione non segna la giornata come avvisata: l'invio reale resta possibile.

**Numero mancante.** Se GAIA non ha il numero, il comando fallisce con
`GAIA_CONTACT_PHONE_MISSING`. Chi vede la giornata in GATE (HR o capo
squadra) puo reinviare con `payload.phone`: GAIA lo normalizza (prefisso
internazionale) e lo salva su `operator_profile.phone` prima dell'anteprima.

**Mail (`send_email_anomaly`).** Stesso payload e stessa verifica dell'autore.
GAIA invia con l'SMTP notifiche (`app/services/email.py`) e registra ogni
invio in `presenze_anomaly_emails`. Regole:
- una sola mail `SENT` o `UNKNOWN` per collaboratore e giornata, `FAILED` no;
- destinatario: `presenze_notice_contacts.email` se presente, altrimenti
  l'email dell'account. L'email inserita da GATE (`payload.email`) va solo in
  `presenze_notice_contacts`: l'email dell'account, usata per inviti e
  accesso, non viene mai modificata da GATE;
- email mancante o non valida: `GAIA_CONTACT_EMAIL_MISSING`;
- SMTP disattivato o rifiuto del server: `GAIA_EMAIL_FAILED`, la mail si puo
  richiedere di nuovo;
- connessione caduta durante l'invio: riga `UNKNOWN` e comando chiuso con
  `GAIA_EMAIL_OUTCOME_UNCERTAIN`, mai ripetuto in automatico.

### Prova avvisi dalla console GATE (dal 2026-12-10)

HR e super admin GATE hanno il pulsante "Prova avvisi" nella barra delle
Giornaliere. Scrivono un numero o una mail e GATE accoda `send_notice_test`
(`payload.channel` = `whatsapp` o `email`, con `phone` o `email`). Il poller
degli avvisi lo esegue in `gate_notice_test_command.py`:

- WhatsApp parte sempre via WAHA, anche con il provider in `dry_run`: serve a
  provare il canale prima di accenderlo per i collaboratori. Gli avvisi veri
  restano simulati finche il provider e `dry_run`;
- numero e mail non vengono salvati su nessun collaboratore e la prova non
  entra nello storico WhatsApp;
- con un invio di promemoria in corso la prova resta in coda;
- numero senza WhatsApp, WAHA non configurato o rifiuto: `GAIA_WHATSAPP_REFUSED`;
  SMTP disattivato: `GAIA_EMAIL_FAILED`; dati non validi: `GAIA_TEST_INVALID`;
- invio interrotto: `GAIA_WHATSAPP_OUTCOME_UNCERTAIN` o
  `GAIA_EMAIL_OUTCOME_UNCERTAIN`, mai ripetuto.

### Console WhatsApp

#### Modificare la fascia oraria

Come `super_admin`, aprire **Presenze > Promemoria WhatsApp > Configura
WhatsApp > 2. Fascia oraria e limiti di invio**. Impostare **Non inviare prima
delle** e **Non inviare dopo le**, quindi **Salva configurazione**. Sono ore
intere nel fuso `Europe/Rome`: inizio incluso (0-23), fine esclusa (1-24), con
inizio strettamente precedente alla fine. Per esempio 8 e 19 consentono gli
invii dalle 08:00 alle 18:59, dal lunedi al venerdi.

La scheda Configurazione canale mostra anche la fascia impostata. Il cron
in **Impostazioni avanzate** stabilisce quando parte il controllo automatico;
non sostituisce la fascia consentita. Per un singolo invio manuale fuori
fascia non occorre cambiare questi orari: usare la casella nell'anteprima.
Il ruolo `admin` puo usare l'invio manuale, ma la modifica della configurazione
rimane riservata a `super_admin`.

#### Funzioni della console

La pagina `/presenze/whatsapp`, disponibile dal menu Presenze ai soli ruoli
`admin` e `super_admin`, e una console di controllo: non contiene un comando di
invio immediato e l'anteprima non scrive sul database.

- Stato del provider, stato live della sessione WAHA, prossima esecuzione,
  finestra oraria e limite per batch.
- Anteprima dei destinatari pronti e dei messaggi completi, calcolata con le
  stesse regole del job.
- Elenco delle esclusioni con motivo leggibile; per telefono mancante o non
  valido consente di aggiornare esclusivamente `operator_profile.phone`.
- Storico paginato e filtrabile per persona, username, telefono e stato. Ogni
  tentativo mostra utente canonico, numero usato, testo, giornate, ID provider,
  errore, creazione, consegna e lettura.
- Gestione degli utenti che hanno risposto STOP e ripristino esplicito dei
  promemoria.
- Riconciliazione dei soli tentativi `SENDING`/`UNKNOWN`, con evidenza
  obbligatoria e ID WAHA obbligatorio quando l'invio viene confermato.
- Configurazione completa del runtime dalla modal dedicata: provider spento,
  `dry_run` o WAHA, URL e sessione, segreti, cron, lookback, anomalie senza
  timbrature, batch, pause e fascia oraria. La sezione e le relative API sono
  visibili esclusivamente al ruolo `super_admin`; gli `admin` mantengono le
  funzioni operative e lo storico. Le modifiche sono lette dal watcher entro un
  minuto e non richiedono il riavvio dello scheduler.

La modal presenta prima le tre scelte operative con descrizioni esplicite:
**Disattivato**, **Modalita di prova** (consigliata per iniziare, registra senza
inviare) e **Invio attivo**. Nella vista principale restano soltanto periodo da
controllare, limite per esecuzione, fascia oraria e inclusione delle giornate
senza timbrature. Collegamento WAHA, segreti, cron e pause sono raccolti nella
sezione richiudibile **Impostazioni avanzate**. Salvare non esegue un invio
immediato: la nuova configurazione vale dal controllo successivo.

| Metodo | Route | Uso |
| --- | --- | --- |
| `GET` | `/presenze/whatsapp/dashboard` | KPI, configurazione e stato sessione |
| `GET` | `/presenze/whatsapp/configuration` | configurazione senza segreti (`super_admin`) |
| `PUT` | `/presenze/whatsapp/configuration` | aggiorna configurazione e segreti (`super_admin`) |
| `GET` | `/presenze/whatsapp/messages` | storico paginato e filtrabile |
| `GET` | `/presenze/whatsapp/preview` | anteprima read-only |
| `GET` | `/presenze/whatsapp/opt-outs` | elenco STOP |
| `DELETE` | `/presenze/whatsapp/opt-outs/{user_id}` | riattivazione esplicita |
| `PATCH` | `/presenze/whatsapp/users/{user_id}/phone` | telefono profilo operatore |
| `POST` | `/presenze/whatsapp/messages/{message_id}/reconcile` | esito incerto |

Il legame mostrato nello storico resta quello persistito al momento del
tentativo: `application_user_id` identifica l'utente GAIA, mentre il nome del
collaboratore e il numero E.164 documentano destinatario e contatto effettivi.

## Attivazione

1. Numero dedicato + telefono, account riscaldato.
2. Verificare che `CREDENTIAL_MASTER_KEY` sia configurata. Il deploy standard
   avvia WAHA e, se assenti, genera nel file produzione API key, chiave HMAC e
   password dashboard. Fissare `PRESENZE_WAHA_IMAGE` prima dell'uso reale.
3. `alembic upgrade head`.
4. Come `super_admin`, aprire `/presenze/whatsapp` → `Gestisci collegamento`,
   avviare la sessione `default` e scansionare il QR mostrato nella modal GAIA.
   Stato, QR e logout passano dal backend: API key e password WAHA non sono mai
   inviate al browser. Il tunnel SSH resta solo per diagnostica straordinaria.
5. Aprire `Configura WhatsApp`,
   verificare che API key e HMAC risultino configurate, lasciare URL
   `http://waha:3000` e sessione `default`, quindi scegliere `Prova senza invio`.
6. Per una settimana i messaggi finiscono nello storico con stato `DRY_RUN`
   senza essere inviati. Dopo la verifica a campione selezionare `WAHA, invio reale`.

La UI configura il runtime applicativo e gestisce la sessione tramite le API
WAHA strettamente necessarie. Creazione del container e aggiornamento
dell'immagine restano operazioni infrastrutturali; GAIA non accede al socket
Docker e non espone la console WAHA.

### Recupero della sessione dopo la scadenza del QR

Se il QR non viene scansionato entro i tentativi consentiti da WAHA, il motore
NOWEB puo registrare `QR refs attempts ended` e lasciare la sessione `FAILED`
("In errore" nella modal). Il container puo restare sano e le API rispondere
HTTP 200: questo non implica che la sessione WhatsApp sia utilizzabile.

Dal 2026-09-16, `Avvia e genera QR` legge lo stato corrente e usa
`POST /api/sessions/{session}/restart` soltanto per `FAILED`. Il normale
`/start` in quello stato restituisce "sessione gia in esecuzione" senza
recuperarla. Per sessioni assenti resta la creazione, per gli altri stati
resta l'avvio ordinario. Il recupero non esegue logout e non cambia provider.

Aprire `Gestisci collegamento`, premere `Avvia e genera QR` e scansionare il
nuovo QR da WhatsApp, `Dispositivi collegati`. Il polling mostra il QR quando
disponibile. La scadenza resta possibile; ripetere l'azione se necessario.
Gli errori del gateway vengono restituiti senza cicli automatici di riavvio.

Verifica in produzione: `FAILED -> STARTING -> SCAN_QR_CODE`, PNG disponibile,
backend healthy e provider ancora `dry_run`, senza invii reali.

### Avviso al CED se la sessione si scollega (dal 2026-12-10)

Lo scheduler di piattaforma controlla la sessione ogni 5 minuti
(`presenze_whatsapp_session_watch`, `services/whatsapp_session_alert.py`). Se il
provider e `waha` e la sessione non e `WORKING` da almeno 10 minuti, invia una sola
mail con lo stato, l'ora del guasto e i passi per ricollegare il telefono; quando la
sessione torna `WORKING` invia una seconda mail. Riavvii brevi di WAHA non generano
mail; con provider vuoto o `dry_run` non viene inviato nulla. Destinatario:
`PRESENZE_WHATSAPP_ALERT_EMAIL`, altrimenti `SMTP_FROM_EMAIL` (casella del CED). Lo
stato vive nel processo dello scheduler: dopo un suo riavvio un guasto ancora aperto
viene segnalato di nuovo. Se l'invio della mail fallisce, si riprova al controllo
successivo.

Caso reale: la sessione e rimasta scollegata dal 2026-10-15 al 2026-12-10 senza che
nessuno se ne accorgesse. WhatsApp rifiutava la versione della vecchia immagine WAHA
(`Connection Failure` al login, anche dopo il logout): il QR e ricomparso solo dopo
`docker compose pull waha && docker compose up -d waha` in `/opt/gaia`.

## Copertura anagrafica (verifica 2026-09-15)

196 collaboratori attivi, 184 collegati a un utente GAIA, 12 senza collegamento; 15 collegati
senza profilo operatore. Il limite principale è `operator_profile.phone`: va compilato in GAIA e
arriva anche a GATE con il sync operatori. La dashboard WhatsApp permette ora di compilarlo per
gli utenti scartati per numero mancante o non valido.

## Privacy

Uso del cellulare personale per comunicazioni di servizio da inserire nell'informativa
dipendenti; valutare con DPO/RSU (art. 4 Statuto dei lavoratori). Il messaggio contiene solo
giornata e timbratura mancante.

## Prima dell'attivazione reale

Le pagine operative `/presenze/giornaliere` e `/presenze/anomalie` mostrano nel
dettaglio un avviso per le giornate passate non validate con punch incompleti e
collegano alla dashboard WhatsApp. E un'indicazione potenziale: la selezione
definitiva resta nel job e applica provider, mapping, telefono, STOP, validazione
e assenza giustificata.

La gestione della sessione e riservata al ruolo `super_admin`. La modal usa le
route GAIA `GET /presenze/whatsapp/session`, `POST /session/start`,
`GET /session/qr` e `POST /session/logout`; il QR usa `Cache-Control: no-store`.
L'associazione della sessione non abilita il provider e non avvia invii.

- Procurare il numero dedicato e scansionare il QR della sessione WAHA.
- Eseguire una settimana con `PRESENZE_WHATSAPP_PROVIDER=dry_run` e revisionare
  anteprime e storico dalla dashboard.
- Formalizzare informativa privacy e autorizzazione del canale.
