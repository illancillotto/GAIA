# Architettura
## Prenotazioni per destinatario

Le comunicazioni ordinarie usano il numero avviso come `active_key`.
**Modifica avviso** registra la singola copia come nuovo elemento Ruolo
con lo stesso numero finanziario e un proprio identificativo. Per le
copie PEC/email, `active_key` è l’UUID dell’elemento. La migrazione
`20261201_1215` usa il lock transazionale sul numero per coordinare
prenotazioni indipendenti fra copie e bloccare una seconda prenotazione
incompatibile della stessa copia. La creazione della bozza digitale e il
ritiro dell’originale si coordinano tramite lock sull’elemento Ruolo.
[Contratto API](API_CONTRACT.md#copie-di-avviso-per-destinatario).


## Accessi per email/PEC — rilasciati sul CED il 17 novembre 2026

`notice_communication_fields.template_variables(item, db=...)` conserva la precedenza dello snapshot PDF. Solo se lo snapshot manca, è null o è una lista vuota, usa `with_portal_access` con il CF valido del destinatario: una sola utenza, codice/PIN numerici e PIN decifrabile. Snapshot preesistenti malformati, multipli o corrotti non vengono sostituiti. Anteprima e creazione bozza condividono il resolver; `portal_access_source` indica `document`, `archive` o `unavailable`. La bozza conserva il corpo materializzato; revisione, MIME e worker usano quel corpo senza ricaricare gli accessi. PDF, relativo hash e payload documentale restano invariati. [Accessi ICATASTO dall’archivio — 17 novembre](ARCHIVE_PORTAL_ACCESS_2026-11-17.md).

## Appartenenza della pagina amministrativa — 17 novembre 2026

`frontend/src/components/layout/navigation.ts` associa `/gaia/communications`
a Ruolo in `getCurrentModuleKey` e negli alias di `platformModules`. Sidebar,
menu mobile, selettore moduli e navigazione superiore usano così la stessa
appartenenza. URL e controlli di autorizzazione della pagina restano invariati;
l’alias non concede accesso al modulo.

## Selezione condizionale — 17 novembre 2026

`rich_template.select_body` valuta la sola condizione ICATASTO sui dati
canonici risolti dallo snapshot PDF o, quando assente, dall’archivio univoco, prima di compilare i testi. `template_composition`
usa la stessa selezione prima di rilevare variabili mancanti e inserire i
segnaposto di anteprima. La resa MIME richiede blocchi già materializzati.
`icatasto-blocks.tsx` gestisce inserimento paragrafo/pulsante, conversione dei
testi ufficio, selettore della condizione e indicazione in anteprima.
L'editor del messaggio composto non espone comandi per aggiungere condizioni.
Nessun nuovo lookup delle credenziali, parser di espressioni o schema dati.

## Template grafici — 12 novembre 2026

Il formato `GAIA-BLOCKS/1` nel campo `body` esistente rappresenta da 1 a 60
blocchi. `rich_template.py` possiede validazione, compilazione per campo e resa
MIME; `policy.render_template` resta il renderer letterale dei testi semplici.
Registry, anteprima e outbox usano il renderer compatibile. Gli adapter non
eseguono HTML dell’operatore: l’HTML è generato con escaping da blocchi consentiti.
Il worker allega il PNG ufficiale come parte related CID e mantiene il PDF
come allegato separato; il MIME finale è archiviato prima del trasporto.

Frontend: `TemplateAuthoring` gestisce form/catalogo; `TemplateEditor` e
`TemplateBlockEditor` modificano il documento; `TemplatePreview` usa elementi
React senza HTML libero. `MessageBodyEditor` mostra un campo modificabile per i modelli testuali.
Per quelli grafici, l’anteprima si apre a tutta larghezza e segue lo scorrimento della pagina.
L’operatore può richiuderla o aprire l’editor sottostante. Il PDF segue i campi di composizione.
Nessuna nuova dipendenza o schema DB. Contratto e diagramma del flusso: [Template grafici e verifica finale](RICH_TEMPLATES_2026-11-12.md).


## Confini

Il catalogo amministrativo dei modelli (`communications/template_catalog.json`)
fornisce solo proposte modificabili e descrizioni delle variabili. Il mapping
dei dati è nel dominio Ruolo (`services/notice_communication_fields.py`), con
riuso delle funzioni del PDF per totale, termine e accessi. L'outbox conserva
il corpo risolto (testo semplice o documento a blocchi versionato); nessuna logica tributaria negli adapter. Versioni, approvazioni,
snapshot e trasporti restano quelli esistenti. Dettagli e limite sui vecchi
documenti senza accessi: [modelli ufficio](OFFICE_TEMPLATES_2026-11-07.md).

backend/app/modules/communications contiene ORM, API, outbox, registry, policy,
queue, worker, trasporti, parser e proiezione evidenze. ruolo_source.py è il
boundary di dominio: identità, pagamenti, eleggibilità, recapiti e lettura PDF.
SMTP/IMAP non importano regole tributarie. Un nuovo dominio richiede adapter e
policy/RBAC espliciti, non un nome arbitrario nel payload.

FastAPI registra due router sotto /communications, prefisso GAIA esterno /api.
Frontend: sessione, permessi, client e Tailwind/btn esistenti. PDF.js 5.4.624
caricato sul client; worker PDF distribuito localmente nella build.

## Workspace PEC/email

`workspace.tsx` mantiene filtri comuni e due colonne da breakpoint xl:
elenco più stretto (`0.85fr`) e composizione più ampia (`2fr`), allineati in alto. `use-workspace.ts` svuota la
composizione precedente al cambio avviso. `composer.tsx` inserisce il viewer
come slot di `ComposerForm`, fra campi e comandi di approvazione e invio. L’elenco e il titolo del compositore mostrano lo stato del canale con un’etichetta leggibile.
La versione mobile dispone elenco e composizione verticalmente.

## Revisione e persistenza

Ogni bozza lega UUID sorgente/documento Registro e numero stampato a versione
account, destinatario, testo, purpose e fingerprint dei dati correnti. Il PDF
viene copiato come BYTEA una volta. Preview e MIME leggono questi stessi byte. Nelle nuove bozze PEC ed email il nome del PDF principale è composto da nome, cognome e numero avviso, usando i campi anagrafici collegati.
Prima di approvare/accodare/inviare: confronto sorgente, revisione Registro,
SHA256 e fingerprint account. Il worker non rigenera.

Le API bloccano la riga messaggio e richiedono expected_version. L'approvazione
lega hash dell’envelope, operatore e versione. Il comando unico valida e approva nella stessa transazione. Ogni PDF richiede ricevuta di rendering per lo stesso operatore e la stessa versione.
Il browser verifica hash, byte e pagine. L'attestazione client non è una prova
anti-manomissione di lettura umana; la responsabilità sostanziale resta dichiarata.

## Transazioni e duplicati

All’approvazione, il vincolo univoco su `(active_key, channel)` prenota il numero per il canale. Il trigger PostgreSQL serializza le prenotazioni sul numero con un advisory lock transazionale. Una prenotazione digitale su un altro canale è ammessa quando la spedizione postale dello stesso avviso risulta documentata. La modifica o cancellazione prima dell’invio libera la prenotazione. Trasmissione e incertezza la mantengono.

Il servizio `postal_copies` riconosce un elemento Poste spedito con identità e numero coerenti oppure un tentativo postale del Registro collegato alla raccomandata, alle posizioni e al numero. Il controllo si applica in anteprima, creazione della bozza e verifica prima della spedizione. Lo snapshot è il PDF definitivo. L’elenco calcola l’affidamento STEP sulle posizioni di ciascuna riga prima del conteggio e della paginazione. [Contratto API](API_CONTRACT.md).

Il fence di revisione commit Ruolo protegge il ricontrollo, non l'I/O SMTP.
Il controllo precede il confine persistito sending; una modifica successiva
non può revocare SMTP. Bozze esterne al portale Poste non registrate in GAIA
richiedono coordinamento operativo.

## Worker

Entrypoint autonomo: python -m app.modules.communications.worker.
Code SQL: dispatch_pec, dispatch_email, reconcile_pec, reconcile_email, test.
Mutex PostgreSQL sessionale per account, claim FOR UPDATE SKIP LOCKED, lease,
token di fencing, recovery. Un'operazione per account; nessun failover mittente.

MIME/Message-ID persistiti prima del trasporto. Errori espliciti sicuri: massimo
tre tentativi con backoff. Timeout durante DATA o crash dopo sending: uncertain,
mai retry automatico. Non viene promessa una garanzia exactly-once SMTP.

Pause globale/account sospendono dispatch lasciando acquisire ricevute.
COMMUNICATIONS_TRANSPORT_ENABLED=false impedisce tutte le connessioni.
SIGTERM/SIGINT cooperativi; healthcheck locale per processo e heartbeat DB
distinti dalla salute del provider.

## Ricevute

INBOX e sottocartelle ricevute sono aperte in sola lettura tramite IMAP. Per ogni sottocartella il worker salva UIDVALIDITY e UID nello storico della casella, nella stessa transazione dell’originale. Il job distinto `archive_sent` esegue APPEND nella cartella Inviati individuata con il flag IMAP Sent o con un nome riconosciuto univoco. La chiave deriva dal job SMTP trasmesso. Ogni ripetizione controlla il Message-ID e il digest del MIME già presente. Originale
e cursore committati insieme. Massimo 50 messaggi per batch, 32 MiB ciascuno.
PEC: OpenSSL CMS + CA/pin, XML bounded senza DTD, correlazione Message-ID,
account e destinatario. DSN ordinarie sono evidenze tecniche senza effetti legali.

Snapshot, autorizzazioni, eventi e ricevute append-only tramite trigger. Il pannello della comunicazione legge le ricevute associate e gli eventi append-only di verifica pendente. L’evento pendente deriva da una corrispondenza di casella, identificativo tecnico e destinatario. La causa della mancata consegna viene acquisita dal contenuto già verificato per PEC, o dal rapporto DSN del destinatario per email.
NoticeAttempt/NoticeEvidence nel namespace gaia_communications, senza mutare
NoticeNotification o inCASS. Il monitor amministrativo affianca ai conteggi per stato una proiezione in sola lettura dei primi 50 job pendenti. Una singola istruzione SQL aggrega gli stati e collega i job alla casella e al messaggio opzionale. Conteggi e dettaglio osservano lo stesso snapshot PostgreSQL. Il worker mantiene il controllo di disponibilità e la presa in carico. [Contratto del monitor](API_CONTRACT.md).

## Riscontro di chiusura

Nessun cambiamento architetturale nella verifica finale. Il test
test_real_accounting_payment_blocks_an_already_reviewed_dispatch esercita il
repository contabile reale e la frontiera Ruolo/outbox. La migrazione è ora
misurata nel coverage con roundtrip PostgreSQL e SQLite. Matrice e limiti in
FINAL_REVIEW.md; procedura di baseline in BASELINE_REPAIR.md.

## Recapiti condivisi con Utenze (implementazione 04/11/2026 non rilasciata)

`ana_electronic_contacts` appartiene al dominio Utenze e usa il soggetto canonico.
Communications riusa `contact_columns/contact_values` per i due canali, persone
fisiche incluse. Provenienza/versione/stato separano PEC, email e sconosciuti;
i trigger partecipano al fence della revisione documentale. Non è una seconda
anagrafica né una prova di validità giuridica del recapito. La migrazione non
classifica automaticamente dati legacy. Vedi CONTACT_CLASSIFICATION_2026-11-04.md.

## Anteprima immediata — 4 novembre 2026

Il GET sorgente autenticato è read-only e separato dalla creazione/approvazione della bozza. SourcePreview usa il viewer esistente con loader del contenuto e senza attestazioni; SourcePreviewActions conserva l’hash nel modello di composizione.

Dettagli: [SOURCE_PREVIEW_2026-11-04](SOURCE_PREVIEW_2026-11-04.md).
