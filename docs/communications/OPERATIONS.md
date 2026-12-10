# Manuale operativo
## Modificare il destinatario di un avviso

Da **Registro invii** o dal compositore aprire **Modifica avviso**,
selezionare o creare il destinatario in Utenze e confermare la copia
dopo aver letto il PDF. Le bozze annullabili dell’originale escono dalle
code. Quando l’originale ha già una bozza su Poste, attendere la rimozione
indicata dopo il salvataggio. Se la cancellazione si ferma, controllare
l’esito del lotto prima di riprendere la preparazione. Le ricevute degli
invii precedenti si consultano dal registro.
[Procedura e stati](../../domain-docs/ruolo/docs/EREDI_AVVISI_2021_2026-11-06.md#modifica-avviso).


### Migrazione e ripristino

Applicare la migrazione Alembic `20261201_1215` sul ramo
`incass_incremental` prima di abilitare la nuova pagina. Verificare che
backend e worker Communications leggano le copie, che il worker Poste possa
confermare l’annullamento di una bozza e che il nuovo frontend ritrovi
l’avviso nel canale scelto. Usare dati fittizi per il collaudo del trasporto.

Il downgrade della migrazione è consentito finché il Registro è privo di
copie create con questa funzione. Quando esistono copie, mantenere la
compatibilità di backend e worker con l’identità del destinatario e
pianificare il ripristino senza perdere documenti o ricevute.

## Verificare SMTP e IMAP di una casella

In **Account e provider**, scegliere **Test SMTP e IMAP** sulla casella interessata. La colonna **Verifica connessione** mostra il pulsante, l’ora italiana della richiesta e un indicatore con testo e colore. **Da verificare** è grigio, **Test in coda** è ambra e **Verifica in corso** è blu con un indicatore di attività. Il verde con spunta indica successo, il rosso con triangolo indica errore. **Test riuscito** conferma che il worker ha verificato entrambi i protocolli. **Test fallito** indica che la verifica non è stata completata con successo. Il test non spedisce messaggi.

Il monitor aggiorna l’esito ogni 10 secondi e con **Aggiorna monitoraggio**. Riaprendo la pagina si ritrova l’ultimo test richiesto per ciascuna casella. La colonna **Salute provider** può cambiare anche durante l’acquisizione delle ricevute.

## Leggere la coda prima di riprendere gli invii

In **GAIA Communications → Servizio e code**, **Spedizioni PEC ed email** conta le spedizioni per stato. Ogni reinvio accodato conta come una nuova spedizione. **Trasmesse al provider** indica che il server SMTP ha accettato il messaggio. Per consultare i conteggi delle acquisizioni di ricevute e dei test SMTP/IMAP, aprire **Attività di servizio delle caselle**. **Anteprima coda** indica quante operazioni sono spedizioni PEC/email e quante sono di servizio. Aprire il dettaglio per leggere, in ordine di accodamento, l’ora italiana, l’operazione, il nome della casella e il canale. Per ogni spedizione compaiono anche il numero di avviso e il destinatario. I test SMTP/IMAP e le acquisizioni di ricevute operano sulla casella.

L’anteprima mostra fino a 50 righe e indica quante operazioni rappresentano sul totale. Il monitor aggiorna i dati ogni 10 secondi e con **Aggiorna monitoraggio**. Quando il worker prende in carico una riga, questa esce dall’anteprima. Per verificare l’esito della PEC, consultare tentativi e ricevute della comunicazione. L’apertura del dettaglio è in sola lettura. **Riprendi coda invii** è un comando distinto. Per la trasmissione devono essere attivi anche il trasporto del worker e la casella.

## Copie in Inviati e ricevute nelle sottocartelle

Per PEC ed email accettate dal server SMTP, il worker salva nella casella mittente il MIME originale con lo stesso Message-ID, gli stessi allegati e la data del tentativo. Il registro indica **Copia in Inviati da archiviare** fino alla conferma IMAP, poi **Copia in Inviati archiviata**. La coda comprende anche le spedizioni già trasmesse da GAIA prima del rilascio. Se Aruba interrompe la connessione, il worker cerca il Message-ID e confronta l’impronta dell’originale prima di riprovare l’archiviazione. Un identificativo già presente con contenuto diverso o una cartella di destinazione ambigua richiedono verifica della casella.

**Archiviazione in Inviati** e **Acquisizione sottocartelle ricevute** compaiono tra le attività di servizio. Sulle caselle Aruba interessate le cartelle di destinazione sono `INBOX.Inviata` (PEC) e `INBOX.Sent` (email). GAIA legge anche le sottocartelle Accettazione, Accettazioni, Consegna, Consegne, Ricevute, DSN e Receipts quando presenti. Ogni cartella ha un cursore indipendente. La prima scansione parte dalla data del primo tentativo archiviato da GAIA per la casella. Le ricevute PEC richiedono la CA di fiducia e l’impronta approvata del firmatario per la correlazione automatica. Gli amministratori possono consultare nel registro anche le ricevute archiviate come non verificate. Per l’email, un rapporto di consegna o mancata consegna compare se il provider lo ha prodotto e la casella lo contiene.

### Recuperare il certificato del firmatario PEC

Per una casella Aruba, partire dall’EML originale della ricevuta. Sul sistema di verifica scaricare dalla pagina AgID **Certificati per i Gestori PEC e per Siti Web** il certificato **AGID CA1** e la **Actalis Authentication Root CA**. Convertire i due certificati DER in PEM con `openssl x509 -inform DER -in certificato.cer -out certificato.pem`. Le pubblicazioni ufficiali riportano anche le informazioni per verificare l’integrità delle CA. [Certificati e documentazione AgID](https://www.agid.gov.it/it/piattaforme/posta-elettronica-certificata/certificati-gestori-pec-siti-web.html).

```bash
cat agid-ca1.pem actalis-root.pem > ca-pec.pem
openssl smime -verify -in ricevuta.eml -CAfile ca-pec.pem -purpose smimesign -signer firmatario.pem -out /dev/null
openssl x509 -in firmatario.pem -noout -subject -issuer -dates -fingerprint -sha256
openssl x509 -in firmatario.pem -noout -ocsp_uri
```

Dopo l’esito positivo della verifica S/MIME, controllare che il titolare sia il gestore atteso e verificare lo stato di revoca con una risposta OCSP firmata e corrente dell’emittente. Per i certificati Aruba emessi da AgID CA1 il comando è il seguente.

```bash
openssl ocsp -issuer agid-ca1.pem -cert firmatario.pem -url http://ca1.agid.gov.it/OCSP -CAfile actalis-root.pem -verify_other agid-ca1.pem -no_nonce -validity_period 300 -status_age 86400
```

Il responsabile IT approva l’impronta SHA-256 del certificato del firmatario. Configurare il PEM delle CA nel volume trust del worker al percorso indicato da `COMMUNICATIONS_PEC_CA_BUNDLE`; per `COMMUNICATIONS_PEC_SIGNER_SHA256` usare l’impronta approvata in esadecimale minuscolo senza separatori. Registrare la scadenza per la rotazione. L’impronta del certificato server IMAP o della CA identifica un certificato diverso.

## Ricevute nella scheda dell’avviso

Nel compositore, **Ricevute PEC** indica acquisizione, esito ed eventuale causa di mancata consegna disponibile. **Aggiorna ricevute** interroga l’archivio GAIA. **Apri registro per questo avviso** apre la vista Ricevute con numero esatto e canale precompilati. Per le email la scheda presenta i rapporti del gestore disponibili. Gli originali associati all’invio si scaricano in formato EML.

Le PEC acquisite prima dell’attivazione del riquadro possono essere riprese dalla stessa casella con il comando seguente, eseguito dall’ambiente backend. Senza `--apply` stampa il numero dei nuovi indizi. Con `--apply` registra le possibili corrispondenze per le ricevute storiche. Una seconda esecuzione evita i duplicati.

```bash
python -m app.modules.communications.receipt_review_backfill --account-id "$COMMUNICATIONS_ACCOUNT_ID"
python -m app.modules.communications.receipt_review_backfill --account-id "$COMMUNICATIONS_ACCOUNT_ID" --apply
```

La scheda distingue **Accettazione**, **Avvenuta consegna** e **Mancata consegna** con l’indicazione **da verificare** quando l’originale archiviato consente una possibile corrispondenza con l’invio. Se il tipo è indisponibile, compare **Ricevuta da verificare**. La validazione della firma e l’associazione con valore di evidenza seguono il flusso di verifica PEC.

## Permessi del PDF prima della spedizione

Per una PEC o email con PDF locale, in produzione GAIA verifica durante la validazione, l’approvazione e l’accodamento che l’utente del worker (UID/GID 10001) possa aprire il file. Backend e worker devono vedere lo stesso archivio sotto `RUOLO_REMINDER_STORAGE_PATH`. Sul volume condiviso il backend usa le utilità Linux del pacchetto `acl` per concedere, quando necessario, il solo attraversamento delle cartelle e la sola lettura del singolo PDF. Il controllo finale apre nuovamente il file con l’identità del worker. La procedura rifiuta i collegamenti simbolici lungo il percorso sotto l’archivio, i file con più hard link e le ACL con permessi mascherati che richiedono un intervento manuale.

Il worker verifica di nuovo l’originale e la sua impronta prima di contattare il provider. Nel Registro invii, «Il servizio di invio non ha i permessi per leggere il PDF originale» segnala un accesso negato. «PDF originale non trovato» segnala un file mancante. Per i PDF su NAS il worker usa il proprio connettore e le proprie credenziali durante il controllo finale. Il registro conserva il codice effettivamente rilevato al momento dell’errore anche dopo una correzione dei permessi. L’operatore può preparare un reinvio dal registro per una spedizione fallita con esito certo.

## Spedizioni 2021 e prove ripetibili

Il destinatario riceve il PDF principale con il nome `avviso-<UUID della comunicazione>.pdf`. Gli ulteriori PDF caricati ricevono ciascuno un nome `allegato-<UUID>.pdf`. Quando si prepara un reinvio, il PDF principale prende il nome dalla nuova bozza. Gli allegati aggiuntivi conservano il nome precedente.

Usare **Gestione STEP → Tutti** per cercare anche gli avvisi in gestione a STEP. Il contrassegno compare sotto il numero. Per una copia digitale di un avviso già raccomandato, scegliere il canale desiderato, aprire il documento originale e completare la revisione e l’approvazione individuali. Verificare la cronologia del canale prima di intervenire su una prenotazione. [Procedura per l’operatore](../../domain-docs/ruolo/docs/COMMUNICATIONS_SOLLECITI_2021.md).

Le pagine **Prove invio PEC** e **Prove invio Email** sono accessibili dalla navigazione Solleciti. Il comando esplicito sulla bozza di prova accoda il facsimile per il destinatario inserito. L’archivio del collaudo conserva la copia MIME e le evidenze per il canale. Per l’email, `submitted` attesta l’accettazione SMTP. Per la PEC consultare le ricevute e la loro classificazione. [Istanze, permessi e ripetizione della prova](../../deploy/communications/trial/README.md).

## Accessi dall’archivio per PEC ed email — rilascio CED del 17 novembre 2026

Se lo snapshot del documento non contiene accessi, il compositore cerca automaticamente l’utenza univoca dell’archivio per il CF valido del contribuente. Con codice/PIN validi il blocco ICATASTO viene compilato e una nota indica la provenienza dall’archivio e il PDF invariato. Controllare il testo prima della bozza e seguire la revisione individuale ordinaria. La bozza conserva i valori osservati; un aggiornamento successivo dell’archivio non modifica il messaggio salvato.

Se manca l’utenza, esistono più utenze o il PIN non è utilizzabile, il blocco condizionale resta omesso; variabili obbligatorie fuori dal blocco continuano a impedire la bozza. Uno snapshot documentale presente ma invalido non attiva il recupero. Non occorre usare **Crea nuova revisione PDF con credenziali** per integrare soltanto il messaggio. Una revisione PDF è bloccata solo se lo stesso documento (stesso sollecito GAIA o stesso numero di avviso) è già partito per Poste: la raccomandata di un altro avviso che contiene una delle annualità, per esempio un cumulativo che include un sollecito 2021 già raccomandato, non impedisce di revisionare il cumulativo. Pagamenti, prenotazioni e notifiche mantengono i propri blocchi. [Accessi ICATASTO dall’archivio — 17 novembre](ARCHIVE_PORTAL_ACCESS_2026-11-17.md). Rilascio CED completato; nessun invio reale e trasporti ancora disabilitati.

## Navigazione amministrazione — 17 novembre 2026

Da **Invio solleciti → PEC/Email**, il collegamento **Amministrazione
comunicazioni** apre `/gaia/communications` mantenendo il modulo **Ruolo**,
il relativo menu e l’indicatore attivo, anche dopo un ricaricamento e nel menu
mobile. L’accesso amministrativo resta riservato ad admin/super_admin.

## Sezione ICATASTO facoltativa — 17 novembre 2026

Nel layout premere **+ Servizio ICATASTO**: vengono aggiunti un paragrafo con
anno, codice utenza e PIN e un pulsante verso il portale ufficiale. Testo e
link sono modificabili. La casella **Solo con codice utenza e PIN ICATASTO
disponibili**, già selezionata per entrambi, si può applicare anche agli altri
blocchi. Se manca anche uno solo dei due valori, il relativo blocco non sarà
incluso nel messaggio; l'anteprima del template spiega la condizione, mentre
quella del singolo avviso mostra il risultato effettivo.

Per i modelli ufficio già approvati: **Modifica template** → **Crea layout
con logo e link** → revisione → **Salva nuova versione bozza** → approvazione.
La conversione riconosce il paragrafo con SERVIZIO ICATASTO e i tre segnaposto
utenza/PIN/URL, lo rende condizionale e sostituisce l'URL con un pulsante.
Paragrafi personalizzati e testi fuori da quella sezione restano normali;
controllare sempre l'anteprima. Righe separatrici vuote non creano blocchi vuoti.
Oltre 60 blocchi il testo rimane in un paragrafo per la revisione manuale.
Il pulsante ICATASTO richiede due posti liberi. Le versioni approvate e il
catalogo originale non vengono convertiti automaticamente. Le variabili
utenza/PIN richieste fuori dai blocchi condizionali restano obbligatorie.
[Stato del rilascio e verifiche](CONDITIONAL_TEMPLATES_2026-11-17.md).

## Creare e usare un template grafico

1. In `/gaia/communications`, compilare codice, nome, canale e oggetto oppure
   scegliere un modello di partenza. Premere **Crea layout con logo e link**.
2. Aggiungere **Logo ufficiale**, titoli, paragrafi, elenchi, link o pulsanti.
   Ogni elenco usa una voce per riga. Per i link indicare etichetta e URL HTTPS
   completo. Usare le frecce per riordinare e **Rimuovi** per eliminare un blocco.
3. Caricare **Modelli di partenza 2021 e variabili** per abilitare il selettore
   dei campi dell’avviso. Selezionare prima un punto del testo, poi il campo;
   senza selezione viene aggiunto un paragrafo. Massimo 60 blocchi e 20.000
   caratteri serializzati; al limite blocchi l’inserimento di campi è disabilitato.
4. Controllare l’anteprima, salvare la versione bozza e approvarla dopo la
   verifica dell’ufficio. Nessuna conversione o approvazione automatica dei modelli.
5. In PEC/Email selezionare l’avviso. Il template unico approvato è preselezionato,
   con oggetto e testo compilati. **Anteprima messaggio** mostra subito il modello grafico a tutta larghezza.
   Leggere il testo e controllare logo e link. Per correggerli aprire **Modifica testo e layout**.
   L’anteprima si può richiudere per passare al PDF sottostante.
   **Crea bozza e snapshot PDF** salva i dati del messaggio e una copia del PDF appena visualizzato.
   Se il documento è cambiato, riaprirlo e verificarlo. Controllare destinatario, messaggio e allegati, quindi premere **Conferma e approva**. GAIA verifica i dati e registra l’approvazione con un solo comando dell’operatore.
   Solo **Invia PEC** o **Invia Email** accoda la spedizione.
6. Ogni modifica richiede nuova attestazione del rendering PDF e approvazione individuale. Il
   messaggio viene archiviato con HTML, testo semplice e logo incorporato.

I link hanno destinazioni fisse: non inserire PIN o altri segnaposto negli URL.
Nessuna immagine caricata dall’operatore o HTML libero. Stato rilascio e limiti:
[Template grafici e verifica finale](RICH_TEMPLATES_2026-11-12.md). Gli invii reali restano subordinati alla configurazione autorizzata.


Stato aggiornato al 9 novembre 2026: i modelli ufficio sono stati pubblicati alle 14:58:35 CET; le indicazioni precedenti «locale/non rilasciato» descrivono lo stato del 7 novembre. Verifiche e limiti correnti: [rapporto di rilascio](OFFICE_TEMPLATES_RELEASE_2026-11-09.md). Nessuna abilitazione degli invii reali.

## Amministrazione

### Modificare un template salvato

Nell'elenco **Template versionati**, premere **Modifica template** sulla versione
interessata, anche se già approvata. Il modello viene caricato e il focus passa
all'editor, che mostra il nome corrente. Modificare oggetto e corpo; per i
modelli grafici sono modificabili anche logo, blocchi e URL HTTPS di link e
pulsanti, con anteprima immediata. Per un testo semplice usare **Crea layout
con logo e link** se occorrono questi elementi grafici.

**Salva nuova versione bozza**, mantenendo lo stesso codice, crea una versione
successiva; non sovrascrive l'originale né i messaggi già creati. La nuova bozza
richiede **Approva questa versione** prima dell'uso negli invii. Cambiare codice
crea una famiglia di template diversa. **Annulla modifiche** svuota l'editor
senza salvare o cambiare il template originale.

### Modelli dell'ufficio per i solleciti 2021

In Template versionati aprire **Modelli di partenza 2021 e variabili** e
scegliere PEC o Email. Revisionare oggetto/corpo e salvare la nuova versione
bozza; approvarla solo dopo la verifica dell'ufficio. La scelta del modello
non salva né approva automaticamente. Nel compositore verificare i dati
risolti e lo stesso PDF allegato. Mancanza o ambiguità dei dati di accesso
blocca i modelli che richiedono codice utenza/PIN; non copiare credenziali
di un'altra utenza. Condizioni, fonti e audit nel
[report dedicato](OFFICE_TEMPLATES_2026-11-07.md). Modelli pubblicati il 9 novembre.

### Account

Aprire /gaia/communications come admin/super_admin. Creare account disabilitato/
in pausa: canale/provider, indirizzo/display name, endpoint TLS, username,
metodo auth e secret_ref. Non incollare password nei campi. Impostare utenti
autorizzati, default Ruolo/canale, priorità, dimensione MIME e limite orario.

### Eliminazione di una versione template

In **Template versionati**, premere **Elimina** sulla versione da rimuovere.
La conferma mostra nome, canale, codice e versione: **Annulla** lascia tutto
invariato; confermando viene eliminata solo quella versione. Le altre versioni
restano disponibili. Durante la richiesta i comandi sono disabilitati; in caso
di errore il messaggio resta visibile ed è possibile riprovare.

Il template eliminato sparisce dall'elenco e dalla selezione per nuove
comunicazioni. Testi, PDF e messaggi già creati restano conservati, insieme
all'audit della cancellazione. La numerazione non riparte da uno se si crea
un'altra versione dello stesso codice. Azione riservata a admin/super_admin.
Dettagli e verifiche: [TEMPLATE_DELETION_2026-11-07.md](TEMPLATE_DELETION_2026-11-07.md).

### Configurazione e collaudo delle caselle

Guide ufficiali consultate il 2026-11-03, HTTP200:

- [Aruba PEC, client e dispositivi](https://guide.aruba.it/pec/configurazione-programmi-di-posta/client-posta-e-dispositivi-mobili):
  imaps.pec.aruba.it:993, smtps.pec.aruba.it:465, SSL/TLS.
- [Aruba email, parametri](https://guide.aruba.it/hosting-e-domini/email/configurazione-posta/parametri-configurazione-posta):
  imaps.aruba.it:993, smtps.aruba.it:465, SSL/TLS.

Verificare contratto/prodotto/dominio e autenticazione forte/password applicativa
della casella effettiva. Le guide elencano anche alternative: non copiarle
indistintamente. Nessun account reale collaudato. account.example.json usa
example.org e non è un preset per invii.

Montare file secret con nome secret_ref, leggibile da UID10001. Provisionare
CA/pin PEC approvati, mai certificati sintetici. I due seed template 2021
sono draft: serve approvazione competente. Modifiche creano nuove versioni.

Test e Acquisisci ricevute accodano job. Trasporto false = nessuna connessione.
Il test SMTP/IMAP non invia messaggi; la connessione reale richiede autorizzazione.

## Operatore Tributi

1. Solleciti → PEC/Email. La presenza del recapito del canale è preselezionata
   su Presente: PEC mostra inizialmente gli avvisi con PEC, Email quelli con
   email. Per consultare anche gli altri avvisi scegliere Tutti nel filtro
   corrispondente. Filtrare e paginare candidati 2021.
2. Cliccare la riga dell’avviso (oppure raggiungerla con Tab e premere Invio
   o Spazio): il pannello destro mostra l’avviso e il PDF. Se una comunicazione
   esiste già, si apre il suo storico. Il pulsante Componi non è più presente. Verificare
   recapito, account e template/testo, quindi creare bozza e snapshot.
3. Nel pannello destro, sotto i campi, esaminare ogni pagina di tutti i PDF: zoom/fit/navigazione/fullscreen
   e nuova scheda autenticata. Verificare nome, versione, dimensione e hash.
4. Premere **Conferma e approva**. GAIA verifica i dati attuali e registra la conferma individuale.
5. **Invia PEC** o **Invia Email** accoda il lavoro. Usare **Aggiorna stati** per vedere il nuovo esito nell’elenco e nella scheda. **PEC già inviata · in attesa di ricevute** indica l’accettazione SMTP. Per la consegna consultare la relativa ricevuta.
6. Modifiche prima di queued richiedono nuova approvazione. Sorgente rigenerata:
   annullare prima di sending e creare nuova revisione. Snapshot inviato immutabile.

## Incidenti

- uncertain: non azzerare job/active_key né creare un nuovo invio. Conservare
  MIME/Message-ID, acquisire IMAP e aprire istruttoria con gestore.
- failed: esaminare codice/eventi; massimo tre retry sicuri. Nessun reinvio
  terminale automatico; procedura autorizzata separata.
- Ricevute non correlate/non verificate: conservare EML; verificare account,
  Message-ID/destinatario/CA/pin/formato. Non correggere stati tramite SQL.
- IMAP indisponibile: backoff poi failed; admin può accodare nuova acquisizione.
  UIDVALIDITY cambiata: rilettura readonly con deduplica hash. Messaggio oltre
  32 MiB blocca il cursore con il codice `imap_message_oversized`. Seguire il triage INBOX qui sotto.
- Worker fermo: health per processo e heartbeat DB. Lease prima di sending
  recuperabile; dopo sending uncertain. Riavvio solo dopo diagnosi.
- Emergenza: pausa globale/account, trasporto false e arresto servizio.
  Nessuna pausa può richiamare un DATA già iniziato.

### Sbloccare un messaggio INBOX oltre 32 MiB

Dal CED, usare l’UUID della casella interessata. Il primo comando apre INBOX in sola lettura e mostra UIDVALIDITY, primo UID da acquisire e dimensione dichiarata dal provider. Il corpo resta nella casella.

```bash
docker exec gaia-communications-worker python -m app.modules.communications.imap_triage --account-id "$COMMUNICATIONS_ACCOUNT_ID"
```

Dopo aver verificato il messaggio da gestire separatamente, riportare i tre valori esatti. Il comando autorizza il rinvio del singolo originale oltre limite. Conservare il riferimento per l’esame manuale nella casella.

```bash
docker exec gaia-communications-worker python -m app.modules.communications.imap_triage --account-id "$COMMUNICATIONS_ACCOUNT_ID" --defer "$UIDVALIDITY_IMAP" "$UID_IMAP" "$BYTE_IMAP"
```

Il comando acquisisce lo stesso lock del worker e ricontrolla i valori sul server. L’evento di casella `imap_oversized_deferred` conserva cartella, UIDVALIDITY, UID e numero di byte nella stessa transazione del cursore. L’originale resta sul provider. Un comando ripetuto con valori superati viene rifiutato. Se la casella è occupata, attendere il rilascio del lock. Il worker prosegue dal successivo UID al ciclo ordinario. Verificare che `reconcile_pec` o `reconcile_email` torni a `done` e consultare separatamente le ricevute di ciascun avviso.

Una operazione per account; più processi consentono parallelismo fra account.
Non si configurano più invii simultanei nella stessa casella nella v1.

I metadati completi della riga sorgente sono inclusi nel fingerprint: anche
cambi di nominativo, soggetto, CF o importi senza rigenerazione bloccano il job.

Il rilascio mirato CED del 4 novembre è attivo: pagine PEC/email, amministrazione
e worker healthy. Pausa globale e trasporti disabilitati; zero caselle configurate.
Gli operatori accedono da Invio solleciti alle schede Invio PEC e Invio Email;
l'amministrazione è in `/gaia/communications`. Prima della composizione/invio
occorrono account utilizzabile, template approvato e collaudo autorizzato di
documenti, caselle e trust. Nessun invio reale eseguito dal rilascio.
Immagini, configurazione effettiva, backup/restore, verifiche e residui sono nel
[report operativo](DEPLOYMENT_REPORT_2026-11-04.md); il rollback usa gli artefatti
specifici di quella release. Non avviare lo stack intero e non riprendere Poste
come effetto collaterale di un riavvio Communications.

Layout iniziale pubblicato il 4 novembre alle 11:50 CET; dal 12 novembre elenco
più stretto e composizione più ampia, con campi sopra il PDF. Solo frontend sostituito; backend, worker e
stato effettivo di Posta Online preservati. Dettagli, collaudo e rollback in
[SIDEBAR_RELEASE_2026-11-04](SIDEBAR_RELEASE_2026-11-04.md).

## Classificazione PEC/email per le persone fisiche — procedura del 4 novembre, rilasciata il 5

Prima dell'uso applicare la migrazione `20261104_1400` in una finestra coordinata
backend/worker, con backup e trasporti disabilitati. Rieseguire il confronto dei
recapiti 2021 prima del backfill: lo snapshot Excel/JSON del 04/11 non autorizza
sovrascritture successive. L'API admin GET/PUT dei contatti usa soggetto canonico,
tipo e stato espliciti, riferimento alla fonte e `expected_version` (0 per creare).
Non automatizzare una scelta fra indirizzi multipli, attivare revocati o dedurre
PEC dal dominio. I 14 discordanti restano ai colleghi per revisione.

La tabella di classificazione è condivisa da aziende e persone; l'ordinaria email
storica non prova il tipo di canale. Applicare anche le righe `unclassified/review`
del piano validato per evitare che il vecchio campo venga usato come fallback.
Nessun trasporto di prova è necessario alla classificazione. L'indirizzo con sintassi
invalida va corretto o rimosso solo dopo verifica, non attivato dal piano.
Guida e report: CONTACT_CLASSIFICATION_2026-11-04.md.

## Anteprima immediata — 4 novembre 2026

Il PDF si carica subito cliccando la riga o selezionando la checkbox, anche senza account. Per un errore usare Riprova anteprima. Se la creazione restituisce PDF modificato, riaprire l’avviso e ricontrollare il documento. La spedizione richiede l’approvazione individuale.

Dettagli: [SOURCE_PREVIEW_2026-11-04](SOURCE_PREVIEW_2026-11-04.md).

## Registro recapiti operativo dal 05/11/2026

Il filtro Presente usa persone e aziende: al rilascio 47 righe PEC e una email.
Quattro valori invalidi sono in quarantena e non sono proposti. Il report
ufficio consente di annotare recapito, canale, fonte/data ed esito; non applica
correzioni da Excel. I 14 discordanti richiedono verifica documentata.
Prima degli invii restano account e trasporti disabilitati: [CONTACT_RELEASE_2026-11-05](CONTACT_RELEASE_2026-11-05.md).
