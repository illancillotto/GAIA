# Contratto API
## Copie di avviso per destinatario

- `GET /ruolo/tributi/solleciti/items/{item_id}/modifica` restituisce
  `number` e `name` dell’intestatario originario.
- `POST /ruolo/tributi/solleciti/items/{item_id}/modifica/anteprima` accetta
  `subject_id` di Utenze e `role` (`heir` o `coobligor`). Restituisce
  il PDF con `Cache-Control: private, no-store` e `X-Notice-SHA256`.
- `POST /ruolo/tributi/solleciti/items/{item_id}/modifica` richiede gli
  stessi campi e `sha256` dell’anteprima. Restituisce `item_id` della
  copia e `original_poste_pending`. Un’anteprima superata, una seconda
  intestazione per la stessa persona o un esito originale ancora incerto
  producono un conflitto. Ripetere la conferma della stessa copia riusa
  il documento già salvato.
- `GET /communications/register` nella vista `dispatches` restituisce
  `editable_notice_id` agli operatori con accesso alla modifica. Nei candidati
  PEC/email del 2021 le copie espongono l’identità e i recapiti del
  destinatario. L’approvazione ricontrolla recapito, impronta, eleggibilità e
  prenotazione.

Il nome dell’allegato principale PEC riprende il nominativo del destinatario della copia.

Le tre route Ruolo richiedono entrambi i moduli Ruolo e Utenze oltre a
`ruolo.tributi.view` e `ruolo.tributi.manage_status`.
[Procedura operatore](../../domain-docs/ruolo/docs/EREDI_AVVISI_2021_2026-11-06.md#modifica-avviso).


## Candidati e comandi di collaudo · 30 novembre 2026

`GET /communications/ruolo/candidates` restituisce `step_assigned` booleano per ogni riga. Il parametro opzionale omonimo seleziona gli avvisi con almeno una posizione in gestione STEP (`true`) oppure quelli senza (`false`). Con `false` sono incluse anche le copie cumulative con posizioni in gestione STEP, che mantengono il valore `true` nella risposta. Se omesso, include entrambi. Le pagine operative inviano `false` all’apertura. Totale, paginazione e stato della comunicazione si riferiscono ai filtri applicati e al canale richiesto.

`payment_state=not_settled` filtra i candidati prima del conteggio e della paginazione. Esclude un avviso se ha almeno una posizione e tutte le posizioni risultano pagate o in eccedenza secondo lo stesso calcolo effettivo delle etichette. Avvisi senza posizioni o con almeno una posizione da verificare restano visibili. Il compositore PEC invia questo valore inizialmente. Con **Tutti** il parametro viene omesso.

Il parametro booleano facoltativo `only_postal_sent=true` limita conteggio e pagine alle righe con stato Poste `sent` oppure un tentativo postale con raccomandata collegata e data di spedizione nel Registro. In entrambi i casi devono coincidere riga del lotto e numero avviso. Se omesso o falso, il filtro è inattivo.

Sul gateway di collaudo di ciascun canale, `POST /api/prove-{canale}/collaudo-{canale}/nuova` riceve `recipient` e `request_id` UUID e restituisce `numero`. Ripetere la stessa richiesta recupera il facsimile preparato. `POST /api/prove-{canale}/communications/messages/{id}/trial-dispatch` riceve `expected_version` e restituisce l’ID del job con HTTP 202. Verifica casella, lotto sintetico, dicitura di collaudo e PDF. Il router di questo comando è registrato nelle istanze di prova.

## Blocchi condizionali — 17 novembre 2026

Ogni tipo di blocco ammette il campo opzionale `condition: "icatasto"`, unico
valore consentito. Il blocco viene incluso solo se `codice_utenza` e
`pin_utenza` canonici sono entrambi stringhe non vuote; assenza, null e soli
spazi lo escludono. Struttura e URL sono validati anche per contenuti nascosti.
Anteprima e composizione restituiscono solo i blocchi inclusi, senza `condition`;
se tutti sono esclusi, il renderer restituisce testo vuoto. Restano i limiti
esistenti dei comandi sul corpo finale. Il MIME rifiuta condizioni irrisolte.
Le variabili dei blocchi esclusi non figurano in `missing_variables`; quelle
richieste altrove mantengono i controlli. Le condizioni sono valutate prima
dei segnaposto `[Da verificare: ...]`. Nessun endpoint o permesso nuovo.

## Corpo grafico — 12 novembre 2026

`TemplateInput.body`, `MessageCreate.body` e `MessageChange.body` accettano una
stringa da 1 a 20.000 caratteri. Senza prefisso è testo semplice. Con prefisso
`GAIA-BLOCKS/1\n` è un array JSON di 1–60 blocchi. Tipi e campi esatti:
`logo` solo `kind`; `title/paragraph/list` con `kind,text`; `link/button` anche
`url` HTTPS assoluto, senza credenziali, controlli o variabili. Campi extra,
tipi errati, testo vuoto o URL non ammessi restituiscono 422 nei comandi.
Le variabili nei campi testuali usano lo stesso insieme del catalogo.

`GET /ruolo/candidates/{id}/template-preview?template_id=…&channel=pec|email`
restituisce `subject,body,source_sha256,missing_variables,send_blockers` con
no-store/private. Per un modello grafico, `body` rimane un documento a blocchi
risolto, non HTML. Le mancanze sono visibili nell’anteprima e continuano a
bloccare la creazione. Un template draft/incompatibile resta 409. Le API non
spediscono email né restituiscono URL pubblici del PIN. Esempi e matrice: [Template grafici e verifica finale](RICH_TEMPLATES_2026-11-12.md).


Prefisso /communications (esterno normalmente /api/communications). Bearer GAIA.
Lettura: modulo Ruolo + ruolo.tributi.view; scritture: anche manage_status.
Amministrazione: require_admin_user. Nessuna API riceve password provider.

| Metodo / path relativo | Contratto |
| --- | --- |
| GET /accounts, /admin/accounts | Utilizzabili senza endpoint/secret_ref / configurazioni admin senza password |
| POST /accounts | Configurazione completa; default disabilitato e in pausa |
| PATCH /accounts/{id} | Configurazione completa + expected_version, invalida fingerprint |
| POST /accounts/{id}/test | Job test SMTP+IMAP, senza messaggi |
| POST /accounts/{id}/reconcile | Job raccolta ricevute |
| POST /accounts/{id}/pause | paused boolean |
| GET /templates, /admin/templates | Approvati / tutte le versioni non eliminate |
| GET /admin/template-catalog | Solo admin attivo; variables, note e due proposals modificabili PEC/email; nessuna scrittura |
| POST /templates | Nuova versione draft |
| POST /templates/{id}/approve | Approvazione admin esplicita |
| DELETE /templates/{id} | Solo admin; body confirmed=true obbligatorio; elimina logicamente la singola versione |
| GET /ruolo/candidates | channel, year=2021, page/page_size; q/batch/contatti/stati/date/account e step_assigned |
| GET /ruolo/candidates/{id}/eligibility | Verifica attuale, authorizes_dispatch=false |
| GET /messages | channel/state/account_id e paginazione |
| POST /messages | source_entity_id, channel, recipient, account opzionale, template o subject/body, purpose |
| GET/PATCH /messages/{id} | Dettaglio / nuova revisione bozza |
| GET/POST /messages/{id}/attachments | Metadati / multipart upload + expected_version, PDF |
| GET /messages/{id}/attachments/{part}/preview | Byte privati, review UUID e SHA256 negli header, no-store |
| POST /messages/{id}/attachments/{part}/rendered | expected_version/review_id/pages/sha256, stesso operatore |
| POST /messages/{id}/validate | Ricontrollo dati e integrità, draft→ready |
| POST /messages/{id}/approve | Versione e confirmed=true. Accetta draft o ready, con validazione e approvazione nella stessa transazione. La checklist è facoltativa per compatibilità con i client precedenti. |
| POST /messages/{id}/dispatch | Versione, job idempotente HTTP202; nessuna rete |
| POST /messages/{id}/cancel | Versione, solo senza effetti irreversibili; failed sicuro annullabile |
| GET /messages/{id}/events, /receipts | Storico senza binari nei JSON |
| GET /messages/{id}/receipts/{receipt}/original | EML autenticato scaricabile, anche se la firma è da verificare |
| GET /messages/{id}/receipts/{receipt}/content | Ricevuta da leggere: `certificate` (dati di `daticert.xml`), `text`, `files` con impronte |
| GET /jobs, /jobs/{id} | Stato/errori normalizzati, lease_token omesso |
| GET /admin/monitor | Conteggi per stato, anteprima pending, heartbeat, pausa, trasporto, incerti e ricevute non correlate |
| GET /admin/unmatched-receipts | Ricevute non correlate |
| POST /admin/pause | Pausa globale dispatch |

Il monitor amministrativo espone anche `account_tests`, una mappa per ID di casella. Il valore contiene `id`, `created_at` e `state` dell’ultimo job `test`, ordinato per data di richiesta e ID decrescenti. Una casella senza test è assente. Le acquisizioni di ricevute non modificano questo esito.

Il monitor riserva `pending_preview` agli amministratori autorizzati. `total` conta tutti i job in stato `pending`, `dispatches` conta i job `dispatch_pec` e `dispatch_email` fra questi. `items` contiene fino a 50 righe, ordinate per `created_at` e poi per `id` crescenti. Ogni riga espone `id`, `kind`, `created_at`, `account` (nome), `channel`, `notice_number` e `recipient`. Gli ultimi due valori sono nulli per le attività di servizio senza messaggio. A coda vuota la risposta contiene `{"total":0,"dispatches":0,"items":[]}`. `queues` mantiene i totali per stato. `queue_counts.dispatches` conta per stato le spedizioni PEC ed email, `queue_counts.service` le altre operazioni. Entrambe le mappe includono tutti gli stati presenti in `queues`, anche quando una delle due categorie conta zero. A coda vuota entrambe sono vuote. Conteggi e anteprima provengono dalla stessa interrogazione.

PATCH bozza: account_id/recipient/subject/body/expected_version.
Versione incrementata anche aggiungendo PDF. Nessuno stato arbitrario nel payload.
Il compositore invia una conferma singola e l’audit registra una checklist vuota. Se un client invia esplicitamente la checklist, deve includere identity, address, complete_pdf, notice_year, amounts, text, attachments e account con tutti i valori true. L’approvazione richiede la prova di rendering di ogni PDF per operatore e versione.

401/403 auth/permessi; 404 assenza; 409 conflitto/integrità/eleggibilità/
concorrenza; 422 schema/anno/dati. Unique violation normalizzata, senza SQL/PII.
Schema autorevole completo: OpenAPI FastAPI e schemas.py. Dispatch idempotente
non significa exactly-once SMTP.

La cancellazione template restituisce HTTP200 con `status=deleted`; ripetere
lo stesso comando non aggiunge eventi di audit. Il template sparisce da entrambi
gli elenchi e non può più essere approvato o usato per creare messaggi (409).
Identità, contenuto, approvazione pregressa e riferimenti dei messaggi restano
conservati. Una nuova versione dello stesso codice prosegue la numerazione,
incluse le versioni eliminate. Conferma assente/falsa o campi extra:422;
identità inesistente:404. Il comando non contatta provider né accoda invii.

Verifica conclusiva: contratti invariati; la nuova prova con contabilità reale
conferma HTTP409 e assenza di job se un pagamento rende ineleggibile un avviso
già approvato. Matrice API/permessi/errori in FINAL_REVIEW.md.

## Classificazione dei recapiti — checkout 04/11/2026

`GET` e `PUT /communications/admin/subjects/{subject_id}/contacts` espongono
il registro Utenze anche per le persone fisiche. Accesso amministratore attivo,
modulo Ruolo e sezione Tributi visibile. Scrittura con `expected_version`,
indirizzo, canale (`pec/email/unclassified`), stato (`active/review/revoked`),
fonte e riferimento obbligatori. Un non classificato non può essere attivo.
Nessun comando trasmette messaggi. Endpoint rilasciati il 5 novembre; vedere CONTACT_RELEASE_2026-11-05.md.

Contratto completo e compatibilità dei campi legacy:
[CONTACT_CLASSIFICATION_2026-11-04.md](CONTACT_CLASSIFICATION_2026-11-04.md).

## Anteprima immediata — 4 novembre 2026

GET /communications/ruolo/candidates/{identity}/preview restituisce PDF private/no-store, X-Content-SHA256 e X-PDF-Pages. Richiede ruolo.tributi.view e modulo Ruolo. MessageCreate accetta expected_source_sha256 opzionale (64 hex): mismatch 409 prima dello snapshot.

Dettagli: [SOURCE_PREVIEW_2026-11-04](SOURCE_PREVIEW_2026-11-04.md).

### Avvisi da confermare prima dell'invio

Per PEC ed email i blocchi gestionali sono avvisi che l'operatore conferma, non divieti. Chi ha il modulo Ruolo e la sezione `ruolo.tributi.manage_status` chiama `GET /communications/ruolo/candidates/{id}/override-preview?channel=pec|email`. La risposta contiene `warnings`, cioè gli avvisi rilevati sul canale, e una `fingerprint` della fonte, del canale e degli avvisi. Se non ci sono avvisi restituisce `warnings: []` e `fingerprint: null`. Per creare la bozza passa `eligibility_override` con `confirmed: true`, la `fingerprint` e una nota `reason` facoltativa (al massimo 500 caratteri) a `POST /communications/messages`. GAIA registra nota, operatore, canale e avvisi nell'evento immutabile `eligibility_override` della bozza.

Restano bloccanti, con HTTP 409 anche dall'anteprima, il destinatario discordante o non verificato, l'annualità discordante, i collegamenti mancanti e i controlli su identità del documento, numero definitivo e PDF. I comandi su una bozza confermata seguono i permessi ordinari. Una fingerprint superata genera HTTP 409. Il worker ricontrolla fonte, avvisi e autorizzazione corrente dell'approvatore prima di trasmettere. Valgono le verifiche ordinarie di account, integrità dello snapshot, approvazione individuale, pause e idempotenza. Un invio sullo stesso canale già prenotato resta bloccante.

### Registro invii e ricevute

`GET /communications/register` richiede il modulo Ruolo e la sezione `ruolo.tributi.view`. Con `view=dispatches` (predefinito) restituisce una riga per comando di spedizione accodato, con stato corrente della comunicazione, codice di errore del lavoro e numero di tentativi di trasmissione registrati. Con `view=receipts` elenca le ricevute archiviate. Gli operatori vedono quelle correlate, gli amministratori con accesso alla sezione vedono anche i metadati delle non correlate. I filtri `channel` e `q` (numero avviso o destinatario), `page` e `page_size` (1–100, default 25) valgono su entrambe le viste. Risposta privata con `items` e `total`, ordine decrescente di registrazione e ID. Gli originali correlati restano disponibili tramite l'endpoint EML della comunicazione. Il filtro facoltativo `notice_number` cerca il numero esatto e si combina con il canale.

`GET /communications/messages/{id}/receipt-status` applica gli stessi permessi e risponde con `receipts` (ID, tipo, date di acquisizione ed esito, eventuale motivo) e `pending` (ID, data di acquisizione e `kind`, con valori `accepted`, `delivered`, `not_delivered` o `null`). Il tipo delle possibili corrispondenze PEC viene letto da `daticert.xml` e indicato come da verificare. L’originale è leggibile e scaricabile dalla scheda sia per le ricevute correlate sia per quelle in `pending`, purché l’evento `receipt_verification_pending` le leghi a quel messaggio e alla stessa casella; per ogni altra ricevuta la risposta è 404. Lettura e download non cambiano stato né evidenze.

Le righe di spedizione espongono `can_resend` in base al ruolo, al permesso di gestione e alle evidenze di trasmissione. `POST /communications/messages/{id}/resend` riceve `expected_version` e una nota `reason` facoltativa. Una bozza confermata conserva la conferma; la nota, se presente, sostituisce quella precedente. Se messaggio e job sono falliti, tutti gli eventuali tentativi sono falliti e mancano ricevute associate, prepara una singola bozza con il mittente attuale e copia gli allegati verificati. La transazione collega le due comunicazioni nello storico. Richieste ripetute restituiscono la stessa revisione. Validazione, rendering, approvazione e accodamento restano comandi distinti.


Per gli invii bloccati nella lettura dell’originale, `error_code` distingue `pdf_access_denied`, `pdf_missing` e `pdf_unavailable`. Il job e l’evento di cambio stato conservano il codice senza il percorso del documento. Gli errori storici `worker_error` restano consultabili. In produzione, se la verifica di accesso del worker al PDF locale fallisce al comando di accodamento, l’API risponde 409 prima di creare il job.


Nelle righe spedizione di `GET /communications/register`, `sent_copy` è nullo finché il job SMTP non risulta trasmesso. Dopo l’accettazione SMTP è `pending` durante l’attesa di archiviazione, segue lo stato del job IMAP e vale `done` dopo la copia confermata o il riscontro di una copia identica. I tentativi IMAP e le sincronizzazioni delle sottocartelle sono operazioni di servizio e non incrementano `smtp_attempts`.

## Copie di avvisi cumulativi

Le copie cumulative GAIA sono identificate da `cumulative_id`. La ricerca
dei candidati include le copie cumulative a prescindere dall’anno e
restituisce le annualità del documento in `years`. Le copie condividono un
numero avviso e una posizione di pagamento comune. Il destinatario, la
prenotazione e gli esiti di invio si riferiscono alla singola copia.
Per le verifiche di saldo il worker legge `avviso_id` e `payment_id`
in `ruolo_cumulative_positions`. La migrazione assegna il permesso di lettura
al ruolo PostgreSQL `communications_worker` se è già presente.
