# Invio PEC/email dei solleciti2021

Dopo **Invia PEC** o **Invia Email**, l’elenco e il dettaglio mostrano **In coda**.
La pagina aggiorna automaticamente gli invii in coda o in corso. Quando il gestore
accetta il messaggio compare la dicitura di invio, anche se si è aperto un altro
avviso dell’elenco. Un errore di trasmissione o un esito incerto hanno uno stato
distinto. Le ricevute PEC documentano separatamente l’accettazione e la consegna.

Nel filtro rapido **Stato invio** scegli **Già inviati** per vedere gli avvisi
trasmessi tramite il canale aperto. Sono compresi i messaggi in attesa di
ricevute, accettati, consegnati o con mancata consegna. Per ogni riga GAIA
mostra l’ultimo invio che soddisfa il filtro, anche quando esiste una bozza
successiva o è stata spedita la versione senza interessi. Per cercare anche
tra gli avvisi saldati, scegli **Tutti** nel filtro **Pagamento**.

**Anteprime nell’elenco PEC.** Ogni generazione di un’anteprima dall’Elenco
tributi crea un lotto. Più anteprime della stessa posizione possono quindi
comparire con lo stesso numero. Lo stato `generated` indica che GAIA ha
prodotto il PDF. Per le anteprime il Registro avvisi non crea una scheda e
il controllo di identità blocca l’invio. Per emettere il sollecito, aprire
**Tributi → Wizard solleciti**, selezionare il contribuente e l’annualità,
verificare il lotto e scegliere **Genera PDF**. In **Invio PEC** aggiornare
gli stati e aprire la riga del lotto definitivo.

## Copie per eredi e coobbligati

Aprire **Modifica avviso** nel compositore o nel registro degli invii.
Dopo il salvataggio, **PEC** ed **Email** aprono l’elenco filtrato per
numero avviso. Scegliere la riga del nuovo destinatario e verificarne il
recapito in Utenze, il PDF e il testo. La composizione della copia omette
gli accessi personali ICATASTO. L’email rimane una comunicazione di cortesia
e l’invio segue i controlli del canale.
[Procedura completa](EREDI_AVVISI_2021_2026-11-06.md#modifica-avviso).


## Invio ordinario e facsimili dal 30 novembre 2026

In **Invio PEC** e **Invio Email**, **Gestione STEP** si trova accanto a **Presenza email**. All’apertura è selezionato **Escludi STEP**. Le copie di avvisi cumulativi restano visibili anche in questa vista quando almeno una posizione è in gestione STEP. **Tutti** include le posizioni STEP e **Solo STEP** mostra esclusivamente le righe contrassegnate **In gestione a STEP**. Gli altri filtri, compresa la presenza del recapito del canale, continuano ad applicarsi. Il totale e le pagine seguono la selezione.

Accanto a **Gestione STEP**, scegliere **Spedizione Poste → Solo spediti tramite Poste** per vedere le righe con spedizione confermata in Posta Online o con una raccomandata datata collegata al documento nel Registro. Bozze, prenotazioni e spedizioni da riconciliare restano fuori. **Tutti gli avvisi** ripristina la vista ordinaria mantenendo ricerca e altri filtri.

Nella colonna **Avviso / lotto**, lo stato del pagamento è indicato da un’etichetta colorata: **Non pagato**, **Pagato in parte**, **Pagato**, **Eccedenza** o **Da verificare**. Se l’avviso riunisce posizioni con stati diversi, la riga mostra ciascuno stato. Il filtro rapido **Pagamento** permette di selezionare gli stati contabili. In **Invio PEC** l’opzione iniziale **Escludi saldati** nasconde gli avvisi le cui posizioni sono tutte pagate o in eccedenza. Restano visibili gli avvisi con posizioni aperte, parzialmente pagate o da verificare. Per ritrovare un avviso saldato, selezionare **Pagamento → Tutti**. In **Invio Email** il filtro parte da **Tutti**.

È sufficiente che una delle posizioni dell’avviso sia ancora di competenza STEP. GAIA usa i collegamenti confermati ai documenti STEP e considera liberata una posizione quando il recupero risulta revocato. Visualizzare l’avviso consente di consultarne il PDF. Il controllo di invio degli avvisi ordinari verifica la posizione e indica esplicitamente la gestione STEP. Per le copie cumulative il badge resta informativo.

Per un avviso definitivo 2021 già spedito per raccomandata si può inviare **una copia per PEC e una per email di cortesia**. La spedizione postale deve riferirsi allo stesso avviso. L’operatore seleziona il canale, verifica il PDF originale e approva la singola comunicazione. Se l’invio è bloccato, il motivo compare subito sotto il nome e il codice fiscale del contribuente, prima dei campi di composizione. Una prenotazione Poste aperta, un collegamento incoerente o un blocco contabile impediscono l’invio ordinario. Per i blocchi gestionali il super admin può usare la deroga individuale descritta di seguito. Il PDF già spedito è protetto dalla revisione.

Per verificare cosa riceve un collega, aprire **Prove invio PEC** o **Prove invio Email**, inserire il recapito e premere **Prepara un nuovo avviso**. Il pulsante **Invia** della bozza accoda una spedizione reale del facsimile. Per ripetere la prova si prepara un nuovo avviso. Destinatario, operatore, tentativo ed esiti sono conservati nell’ambiente di prova del canale. [Istruzioni del collaudo](../../../deploy/communications/trial/README.md).

### Approvare e controllare una spedizione

Dopo **Crea bozza e snapshot PDF**, controllare destinatario, messaggio e allegati. Premere **Conferma e approva** per avviare le verifiche di GAIA e registrare la conferma. **Invia PEC** o **Invia Email** accoda la spedizione.

In **Invio PEC**, l’elenco e il compositore mostrano **PEC già inviata · in attesa di ricevute** dopo l’accettazione SMTP. Usare **Aggiorna stati** per aggiornare la vista. Accettazione, consegna e mancata consegna hanno etichette distinte. Sotto lo stato, **Ricevute PEC** mostra data e ora, eventuale motivo della mancata consegna e il download dell’EML originale per le ricevute associate. **Ricevuta da verificare** segnala una possibile corrispondenza in attesa della verifica della firma. **Aggiorna ricevute** rilegge l’archivio GAIA. **Apri registro per questo avviso** apre direttamente la vista Ricevute filtrata per numero e canale. Le email espongono i rapporti del gestore quando disponibili.

Per le nuove bozze PEC ed email, il PDF principale viene allegato come `Nome_Cognome_NumeroAvviso.pdf`. Per le aziende si usa la ragione sociale. Se manca l’anagrafica collegata, si usa l’intestazione del lotto, con `avviso` come ultimo ripiego. Spazi e separatori diventano trattini bassi. Il nome è salvato nello snapshot della bozza.

Gli amministratori possono aprire **GAIA Communications → Servizio e code → Anteprima coda** e cercare il numero di avviso e il destinatario tra le prime 50 operazioni in attesa. Il riepilogo **Spedizioni PEC ed email** conta gli invii per stato, compreso ogni reinvio accodato. In **Attività di servizio delle caselle** si trovano i conteggi delle acquisizioni di ricevute e dei test SMTP/IMAP. Per accertare l’accettazione o la consegna, consultare lo storico della singola PEC e le relative ricevute. [Guida alla coda](../../../docs/communications/OPERATIONS.md).

### Invio individuale in deroga

Nelle pagine **Invio PEC** e **Invio email**, il super admin può aprire un avviso bloccato e scegliere **Verifica blocchi derogabili** subito sotto **Invio bloccato**, prima del campo **Account**. GAIA mostra i blocchi rilevati sul canale selezionato, per esempio un saldo già pagato, una posizione in gestione a STEP o una prenotazione Poste. Dopo il controllo di destinatario, testo e PDF, inserire il **Motivo della deroga** e scegliere **Crea bozza in deroga**. Il motivo e i blocchi sono consultabili nello storico. Seguono la normale verifica, l'approvazione individuale e il comando **Invia PEC** o **Invia Email**.

La deroga vale per la singola bozza e il relativo canale. Se cambiano i dati o i blocchi, occorre riesaminare l'avviso. L'identità del documento e del destinatario, il PDF definitivo, le verifiche sugli allegati e le pause di trasmissione continuano a essere controllati. Una comunicazione già riservata sullo stesso canale impedisce il duplicato. L'altro canale può essere autorizzato per lo stesso documento dopo la trasmissione del primo. Admin ordinari e operatori possono consultare le comunicazioni secondo i rispettivi permessi.

## Integrazione archivio — 17 novembre 2026, rilasciata sul CED

Email e PEC condividono il recupero degli accessi univoci per CF valido quando lo snapshot PDF è assente/null/vuoto. Il compositore indica la provenienza. Snapshot già presenti non vengono sostituiti; ambiguità o PIN non decifrabili mantengono l’omissione del blocco. Corpo congelato nella bozza, PDF e payload documentale invariati. [Contratto, test e gate](../../../docs/communications/ARCHIVE_PORTAL_ACCESS_2026-11-17.md).

Nuove sottoroute PEC ed Email della navigazione Solleciti. Generati e Posta Online
mantengono flussi e servizi esistenti. La nuova outbox non invia tramite il worker
browser Poste e non rigenera documenti.

L'identità è la riga batch definitiva e il documento Registro gaia_batch_item,
con numero riservato generated. Annualità esattamente [2021]. Eleggibilità
corrente riutilizzata dal Registro, inclusi saldo, storico inCASS, STEP e invii
non chiariti. Nessuna deduzione di consegna da sola accettazione SMTP.

Snapshot BYTEA: PDF mostrato e PDF MIME identici. Approvazione individuale legata
a hash/versione; rigenerazione della sorgente blocca invio prima del confine
sending. Prenotazione atomica del numero coordinata tramite trigger PostgreSQL
con ruolo_poste_dispatch_items; non aprire contemporaneamente campagne esterne
al portale Poste non registrate in GAIA.

Tentativi/evidenze nuovi nel namespace gaia_communications; nessuna modifica a
NoticeNotification o evidenze importate. Perfezionamento giuridico nel workflow
approvato dall'ufficio; email solo cortesia. Nessun reinvio di uncertain.

Documentazione autorevole: docs/communications (audit, API, operazioni,
collaudo, deployment/rollback). Nessun inventario/collaudo su dati di produzione
o caselle reali effettuato nel ciclo originario. Il controllo in sola lettura del 17 novembre è descritto nel report aggiornato sopra. Al controllo del 17 novembre il trasporto risultava disabilitato.

## Verifica finale storica — 3 novembre 2026

La prova con get_tributi_avviso reale conferma che il default2021 resta in
gestione STEP e che un pagamento persistito dopo review blocca l'accodamento.
La configurazione interna usata nei test è esclusivamente sintetica: nessun
override tributario reale. Matrice completa in docs/communications/FINAL_REVIEW.md
e avanzamento in docs/communications/PROGRESS.md. Nessun deployment nel ciclo originario; il rilascio CED del 17 novembre è descritto sopra.

## Modelli ufficio — novembre 2026

Il catalogo Communications propone testi PEC/email con importo e termine del PDF 2021, bonifico, rateizzazione e accessi ICATASTO. Codice utenza/PIN provengono prioritariamente dallo snapshot del documento. Il ciclo successivo del 17 novembre rilascia sul CED il recupero dall’archivio univoco per CF valido, per il solo messaggio e senza cambiare il PDF; il conteggio 726 appartiene all’audit storico. Testi semplici modificabili e approvazione della versione distinta da quella del singolo messaggio. [Dettagli](../../../docs/communications/OFFICE_TEMPLATES_2026-11-07.md).

Dal 12 novembre l’amministratore può comporre anche layout a blocchi con logo
ufficiale, titoli, paragrafi, elenchi, link e pulsanti HTTPS. Le variabili si
inseriscono nei testi, le destinazioni dei link sono fisse. In composizione
il modello grafico è subito leggibile a tutta larghezza. Si può richiudere **Anteprima messaggio**
per passare al PDF oppure aprire **Modifica testo e layout** per correggere il testo.
**Crea bozza e snapshot PDF** conserva destinatario, oggetto, testo e copia del PDF visualizzato.
La spedizione si accoda premendo **Invia PEC** o **Invia Email** dopo la verifica e l’approvazione. Ogni modifica invalida l’approvazione e richiede
nuova verifica del PDF. Restano bloccanti i dati canonici obbligatori mancanti e
dal 30 novembre valgono le condizioni per le copie digitali indicate sopra.
[Contratto e verifiche](../../../docs/communications/RICH_TEMPLATES_2026-11-12.md).

## Blocchi ICATASTO condizionali — 17 novembre 2026

L'editor aggiunge paragrafo e pulsante ICATASTO con visibilità condizionata
alla presenza di entrambi i valori canonici `codice_utenza` e `pin_utenza`.
Se manca uno dei due, il blocco viene omesso da anteprima, bozza e MIME senza
bloccare la composizione per quei soli segnaposto. Le variabili richieste
altrove restano obbligatorie. Nessun recupero PIN o modifica del PDF.
La conversione esplicita dei modelli ufficio prepara una nuova versione da
revisionare e approvare; non cambia catalogo originale o modelli già approvati.
[Verifiche e stato reale del rilascio](../../../docs/communications/CONDITIONAL_TEMPLATES_2026-11-17.md).

### Registro invii e ricevute

Da **Invio solleciti** o **GAIA Communications**, aprire **Registro invii e ricevute**. La vista **Invii** mostra ogni richiesta di spedizione, inclusi invii in coda, annullati, falliti o con esito incerto. La data indica l'accodamento. La colonna **Tentativi SMTP** conta i tentativi registrati dal worker. Un avviso fallito con zero tentativi si è fermato prima della trasmissione. Le sincronizzazioni e i test di connessione si consultano in **Servizio e code**.

Scegliere **Ricevute** per consultare le acquisizioni in ordine cronologico inverso. L'operatore con accesso in lettura ai Tributi può scaricare l'EML delle ricevute correlate. Gli amministratori autorizzati alla sezione vedono anche le acquisizioni senza avviso associato. Entrambe le viste permettono di filtrare per canale, cercare un avviso o un destinatario e scorrere tutte le pagine.

Nel registro **Invii**, la riga di una spedizione fallita con esito certo offre **Reinvia** a chi può gestirla. Aprire **Reinvia**, controllare il destinatario e scegliere **Prepara reinvio**. Per una spedizione in deroga il super admin deve motivare la nuova deroga. La bozza usa la configurazione attuale della casella e conserva testo e allegati. Dopo aver verificato il PDF e i dati, approvare e premere **Invia PEC** o **Invia Email**. La spedizione precedente conserva il suo esito. Se i dati sorgente sono cambiati, occorre ricomporre dal documento aggiornato.


Per le spedizioni da archivio locale, GAIA controlla l’accesso del worker al PDF durante la revisione e prima di accodare. Se l’originale diventa inaccessibile dopo l’accodamento, consultare il motivo nella riga dell’invio fallito e verificare i permessi prima di preparare un reinvio.


Nel registro, **Copia in Inviati archiviata** indica che il messaggio SMTP originale è presente nella cartella Inviati della casella PEC o email. **Copia in Inviati da archiviare** indica che GAIA deve ancora confermare la copia IMAP. Il worker riprova l’archiviazione in autonomia. Per le ricevute PEC e i rapporti email consulta la vista **Ricevute**. [Dettagli sulle cartelle e sulla verifica delle ricevute](../../../docs/communications/OPERATIONS.md).

### Versioni con e senza interessi nell’elenco PEC

Il filtro **Versioni dell’avviso PEC** mostra di default la versione con interessi
quando due documenti ordinari generati per il 2021 hanno lo stesso destinatario
anagrafico, numero e insieme di posizioni, e uno solo ha interessi positivi
mentre l’altro ha interessi pari a zero. Se una versione ha già una prenotazione
PEC attiva, l’elenco mostra quella versione con il suo stato, anche quando è
senza interessi. **Mostra entrambe le versioni** permette di confrontare le due
righe e segnala lo stato PEC dell’altra versione. La preferenza si applica prima
del conteggio e della paginazione. Gli avvisi singoli, i casi ambigui, le copie
destinatario e i cumulativi restano consultabili individualmente. La scelta del
filtro non crea bozze e non avvia invii.

Il filtro identifica i numeri con entrambe le varianti con aggregati SQL a
finestra. PostgreSQL legge una sola volta le righe ordinarie prima del confronto
per destinatario e posizioni.
