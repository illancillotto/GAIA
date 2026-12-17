# Invio degli avvisi scarichi

Gli avvisi scarichi si inviano con gli stessi strumenti degli avvisi del ruolo:
registro avvisi, PEC/email del modulo `communications` e raccomandate Posta
Online. Nessun canale viene duplicato: ogni canale accetta una seconda sorgente.

## Decisioni dell'ufficio (9 dicembre 2026)

| Tema | Decisione |
| --- | --- |
| Contenuto della PEC | Avviso GAIA, mappa e dettaglio aree in un unico messaggio |
| Limite allegati | Il gestore PEC accetta messaggi fino a 100 MB (confermato il 2026-12-09): l'account si configura con `max_bytes` = 100 MB, quindi circa 72 MB di PDF dopo la codifica. Oltre 70 MB di allegati per avviso GAIA li riduce da sola al definitivo: copia a 150 dpi con Ghostscript, congelata nell'avviso; l'originale resta archiviato come sostituito (ANAS 2024: da 76 a 63 MB, mappe verificate leggibili) |
| Senza PEC | Raccomandata; possibile anche PEC e raccomandata per lo stesso avviso |
| Email ordinaria | Solo cortesia, come nei ruoli |
| Anagrafica | Le utenze mancanti si creano in Utenze; PEC diverse si decidono caso per caso |
| Numero avviso | Numero GAIA con annualità, come gli avvisi del ruolo; prefisso `2` confermato il 2026-12-09 |
| So.ge.a.or. | Mappe e dettaglio intestati a ENAC valgono per So.ge.a.or.: si assegnano a mano al suo codice fiscale (decisione del 2026-12-09) |
| Ordine | Prima definitivo e protocollo, poi invio |
| Importi | Gli admin inseriscono la somma da ripartire, la formula genera importi e avvisi |
| PEC aggiuntive (14 dicembre 2026) | Fino a 3 indirizzi in più per contribuente (liquidatore, curatore…), ognuno con un proprio messaggio uguale alla PEC principale; la notifica si perfeziona con la consegna alla PEC principale. Vedi [PEC aggiuntive](#pec-aggiuntive) |

## Flusso

1. **Allegati.** Planimetrie e dettagli aree (PDF o ZIP) sono gli stessi ogni anno:
   si caricano una volta, da un'annualità qualsiasi, e valgono per gli avvisi di
   tutti gli anni. Un file nuovo con lo stesso nome sostituisce il precedente negli
   avvisi futuri; quelli definitivi conservano i file congelati. Ricaricare un file
   ritirato o sostituito lo rimette in uso.
   GAIA legge il CF/P.IVA nel testo del dettaglio aree; la mappa si abbina al
   dettaglio dallo stesso nome file. I casi non risolti restano da assegnare a mano.
2. **Destinatari.** Ogni contribuente si collega a un soggetto Utenze per CF/P.IVA.
   I soggetti mancanti si creano dai dati dell'Excel dopo un'anteprima. La PEC
   dell'Excel si confronta con quella di Utenze; le differenze si decidono una per una.
3. **Definitivo.** L'avviso riceve il numero e congela gli allegati abbinati.
4. **Protocollo.** Registrato il protocollo, GAIA lo stampa sull'avviso e l'avviso entra nel Registro avvisi
   (`source_system = gaia_scarichi`) con stato di notifica `nessuna_evidenza`.
5. **Invio.** PEC (avviso più allegati, fino a 100 MB) e/o raccomandata (bozza su
   Posta Online, INVIA premuto dall'operatore). Ricevute ed esiti aggiornano il
   Registro come per i ruoli.

## Numero avviso

Stessa costruzione dei numeri GAIA del ruolo, con prima cifra `2` invece di `1`:
`2` + anno di emissione + annualità (prima e ultima, due cifre ciascuna) +
progressivo a 5 cifre. Un avviso 2024 emesso nel 2026 ha il numero
`220262400001`; uno che riunisce 2020-2023 ha `22026202300001`. Il numero si
assegna al definitivo e non cambia più.

## Modello dati

| Tabella | Novità |
| --- | --- |
| `ruolo_scarichi_payers` | `province` per Poste |
| `ruolo_scarichi_notices` | `notice_number`, `emission_year`, `progressive`, `register_document_id` |
| `ruolo_scarichi_attachments` | Mappe e dettagli: contenuto, hash, pagine, abbinamento, sostituzione |
| `ruolo_scarichi_notice_attachments` | Allegati congelati con l'avviso definitivo |
| `ruolo_poste_dispatch_items` | `batch_item_id` facoltativo, `scarichi_notice_id`: una sola sorgente |
| `ruolo_scarichi_holders` | Destinatario intestatario per codice fiscale (erede, coobbligato, nuovo intestatario): vedi [Intestazione della bozza](#intestazione-della-bozza-eredi-coobbligati-nuovo-intestatario) |
| `ruolo_scarichi_notices` (20261214_1600) | `recipient_subject_id`, `recipient_role`, `recipient_name`, `recipient_tax_code`, `qualification`, `recipient`: snapshot del destinatario intestatario |
| `ruolo_scarichi_extra_pecs` | PEC aggiuntive per codice fiscale: indirizzo, ruolo, riferimento, motivo, stato `active`/`revoked` con autore, data e motivo del ritiro; una sola riga attiva per codice fiscale e indirizzo (indice unico parziale) |

## API

Prefisso `/ruolo/scarichi`. Lettura con `ruolo.scarichi.view`, comandi con
`ruolo.scarichi.manage`, approvazioni e invii con `ruolo.scarichi.approve`.

| Metodo e percorso | Permesso | Uso |
| --- | --- | --- |
| `POST /years/{year}/attachments` | manage | Carica PDF o ZIP (multipart `files`), abbina e risponde con l'esito per file |
| `GET /years/{year}/attachments` | view | Elenco senza contenuto, uguale per ogni anno |
| `GET /attachments/{id}/pdf` | view | PDF dell'allegato |
| `PUT /attachments/{id}` | manage | Assegna a mano `tax_code` e `kind` |
| `DELETE /attachments/{id}` | manage | Ritira un allegato non ancora congelato |
| `GET /years/{year}/recipients` | view | Stato di anagrafica, PEC, indirizzo e allegati per contribuente |
| `POST /years/{year}/recipients/subjects` | manage | Anteprima (`confirm: false`) e creazione dei soggetti mancanti |
| `PUT /years/{year}/recipients/{tax_code}/province` | manage | Registra la provincia (due lettere) con motivo; la panoramica propone `suggested_province` dal comune di sede quando la tabella dei comuni dà una sola risposta |
| `POST /years/{year}/recipients/{tax_code}/pec` | approve | Decide la PEC da usare quando Excel e Utenze differiscono |
| `GET /recipients/{tax_code}/extra-pecs` | view | PEC aggiuntive del contribuente, attive e ritirate (`items`, `max_active` = 3) |
| `POST /recipients/{tax_code}/extra-pecs` | approve | Registra una PEC aggiuntiva: `{address, label, reference, reason}`, tutti obbligatori; 201 |
| `DELETE /extra-pecs/{id}` | approve | Ritira una PEC aggiuntiva: `{reason}` obbligatorio; lo storico resta |
| `GET /recipients/{tax_code}/holder` | view | Intestazione attiva (`active`, con nome, CF, PEC, indirizzo, `postal_problems`, `reachable`) e storico (`items`) |
| `POST /recipients/{tax_code}/holder` | approve + Utenze | Intesta le bozze: `{subject_id, role, reason, confirm_category}`; 201 con l'intestazione e `redrawn` (bozze ridisegnate); 409 se esiste già un'intestazione attiva |
| `DELETE /holders/{id}` | approve | Ritira l'intestazione: `{reason}` obbligatorio; le bozze tornano al contribuente |
| `GET /notices/{id}/delivery` | view | Stato per canale di un avviso |
| `POST /notices/{id}/pec` | approve | Crea la bozza PEC o email nel modulo `communications`; con `additional: true` e `recipient` la bozza per una PEC aggiuntiva |
| `GET /pec/message` | view | Messaggio PEC comune (`subject`, `body`, `saved`); `saved: false` è il testo solo proposto |
| `PUT /pec/message` | approve | Salva il messaggio: nuova versione approvata del modello `scarichi_avviso_pec`, la precedente è ritirata; le bozze già scritte non cambiano |
| `GET /notices/{id}/pec/preview?account_id=` | approve | Anteprima della PEC: account, PEC ufficiale prevista (solo informativa), oggetto e testo con «BOZZA / NON PROTOCOLLATO» al posto di numero o protocollo mancanti, versione del modello, PDF dell'avviso, manifest dello ZIP, pesi (sorgenti, MIME misurato, limite dell'account), blocchi, `preview_fingerprint` |
| `GET /notices/{id}/pec/preview/zip?account_id=` | approve | Lo ZIP che la PEC porterebbe, `Cache-Control: private, no-store`; 409 se l'avviso non ha altri allegati |
| `GET /notices/{id}/documents.zip` | view | PDF dell'avviso e i file che la sua PEC porterebbe (bozza: allegati attivi del codice fiscale; definitivo: allegati congelati), con i nomi della PEC (`avviso_scarichi_….pdf`, `01_….pdf`…), senza il limite di 70 MB della PEC. Archivio `avviso_<numero o BOZZA>_<CF>_<nome>.zip` (nome del contribuente in ASCII, al massimo 40 caratteri: `downloads.holder`), deterministico, `Cache-Control: private, no-store`; 404 avviso inesistente, 409 annullato o file alterato. Seguono in `ricevute/` gli EML originali delle PEC e email ufficiali dell'avviso (non delle prove), in ordine di arrivo: `NN_<accettazione, avvenuta_consegna, mancata_consegna o rapporto_del_gestore>_<indirizzo>[_da_verificare].eml`. Nessuna scrittura, nessun registro (come `…/pdf`) |
| `POST /notices/documents.zip` | view | `{ids}` (1-300): un solo ZIP `avvisi_scarichi_<AAAAMMGG>.zip` con una cartella per avviso `<numero o BOZZA>_<nome>_<CF>` (ASCII, omonimi con `_2`); gli annullati sono saltati, 409 se restano solo annullati o se un file è alterato (il messaggio nomina la cartella), 404 per un id inesistente. Scritto un avviso alla volta su file temporaneo e inviato a blocchi di 1 MB con `Content-Length` |
| `GET /notices/{id}/pec/test-options` | approve | `enabled`, `reason` (interruttore spento o elenco vuoto), destinatari di prova del server e account PEC scarichi dell'utente |
| `POST /notices/{id}/pec/test` | approve | PEC di prova reale: `{account_id, recipient, expected_preview_fingerprint, idempotency_key}`; 201 con la prova accodata, la stessa chiave con la stessa richiesta restituisce la stessa prova, con richiesta diversa 409 |
| `GET /notices/{id}/pec/tests` | approve | Prove dell'avviso, dalla più recente: data, autore, account, destinatario, stato e codice d'errore |
| `GET /notices/{id}/pec/tests/{test_id}` | approve | Una prova con le ricevute (`receipts`, `pending`) |
| `GET /dispatch` | view | Per ogni avviso definitivo: ultima PEC principale non annullata, ultima raccomandata, motivo che blocca la PEC, `extras` (PEC aggiuntive attive con l'ultimo messaggio), `rewritable` (PEC respinta e indirizzo corretto). Ogni messaggio porta l'esito delle ricevute (`state`), `unverified` se la firma non è verificata, `recipient` e `sent_at`; la raccomandata `poste_sent_at` e `poste_tracking` |
| `GET /pec/options` | approve | Account e modelli approvati utilizzabili per PEC ed email scarichi |
| `POST /poste/lots` | approve | Crea un lotto Posta Online da avvisi protocollati (vedi [Raccomandate](#raccomandate)) |

Dopo la creazione la PEC segue i comandi esistenti di `/communications`
(verifica, attestazione di lettura dei PDF, approvazione, accodamento) e il
lotto Poste quelli di `/ruolo/tributi/poste` (indirizzi, bozze, controllo, INVIA manuale).

## Interfaccia

Pagina `/ruolo/scarichi`, componenti in `frontend/src/components/ruolo/scarichi/`.

- **Riparto e dati → Annualità → Invii** (`attachments-panel.tsx`, `recipients-panel.tsx`).
  - *Allegati*: trascinamento o scelta di più PDF/ZIP; l'interfaccia invia un file
    per richiesta e mostra «Caricamento N di M» e gli errori per file. La tabella
    riporta contribuente, tipo, pagine, metodo e nota di abbinamento, con il filtro
    «Solo non abbinati». Anteprima del PDF in una nuova scheda (blob scaricato con
    il token, mai nell'indirizzo). Con `manage`: *Assegna* (contribuente e tipo) e
    *Ritira*.
  - *Destinatari*: riepilogo e badge dello stato PEC, indirizzo postale completo o
    incompleto con l'elenco di cosa manca (via, CAP, città, provincia), allegati per
    tipo. L'Excel non porta la provincia: con `manage`, *Usa provincia XX* la
    registra dal comune di sede, con motivo; per i comuni fuori tabella si inserisce
    da Contribuenti → Modifica (campo Provincia). *Crea/collega anagrafiche* (`manage`) mostra
    prima l'anteprima delle azioni e crea solo dopo *Conferma*, per i soli codici
    in anteprima e non manuali. Per `pec_status = different`, con `approve`:
    *Usa PEC Excel* / *Usa PEC Utenze* con motivazione obbligatoria. Colonna
    *Intestazione* (`holder.tsx`): destinatario attivo con qualifica, PEC, indirizzo e
    motivo; con `approve` e accesso a Utenze *Intesta a un destinatario* (ricerca in
    Utenze o «Crea destinatario in Utenze», qualifica, motivo, conferma per Comuni ed
    enti), con `approve` *Ritira intestazione*. Nelle pratiche e nell'anteprima l'avviso
    intestato mostra «Intestato a …» e la PEC del destinatario in Utenze.
- **Pratiche → Scrivi PEC** (`practices.tsx`, `practice.ts`, `practice-row.tsx`, `pec-dialog.tsx`, `use-pec-draft.ts`):
  finestra «Scrivi PEC» sui comandi esistenti di `/communications` (stessa attestazione di
  lettura dei PDF, stessa approvazione). La bozza nasce da un clic, mai dall'apertura di una
  pagina, e un messaggio si mostra solo sotto il proprio avviso. Senza testo nella richiesta
  `POST /notices/{id}/pec` usa il messaggio comune; per l'email di cortesia non ne esiste uno.
  La finestra resta aperta mentre la pratica passa tra le inviate, anche se un aggiornamento
  degli elenchi fallisce (`use-practices.ts` conserva l'ultima risposta buona).
- **Pratiche → Ricevute** (`receipts-dialog.tsx`): finestra con le PEC partite dell'avviso, esito e
  ricevute (`ReceiptList` di `notice-receipts.tsx`, la stessa della pagina del messaggio), e il
  collegamento a `/ruolo/scarichi/comunicazioni/{id}`. Ogni ricevuta, anche da verificare, si legge
  (`receipt-reader.tsx`, solo testo, mai HTML) e si scarica in originale.
- **Pratiche → Altro** (`practice-panel.tsx`, `notice-zip.tsx`): allegati
  congelati con anteprima, invii per canale (le bozze annullate a parte), PDF e *Scarica pratica* (l'avviso con i suoi
  allegati; basta il permesso di lettura). Il download passa il token nella richiesta, mai
  nell'indirizzo; il pulsante resta disattivato con «Preparazione dello ZIP...» e mostra
  l'errore sotto di sé. I nomi dei file scaricati portano il nome del
  contribuente con la stessa regola del server (`filenames.ts` ↔ `component()` di
  `notice_attachment_name.py`, troncato a 40 caratteri); i nomi dei file dentro la PEC
  (`avviso_scarichi_<n>.pdf`, `allegati_avviso_…zip`, `NN_….pdf`) non cambiano.
- **Pratiche → raccomandate** (`LotPanel` in `notice-dispatch.tsx`): con `approve`, solo per avvisi
  definitivi con protocollo, una alla volta o tutte quelle senza PEC (indirizzo, mappe
  incluse a scelta, titolo facoltativo). Dopo il lotto la pagina rimanda a
  `/ruolo/tributi/solleciti/poste`, dove l'operatore preme INVIA. L'email di cortesia resta
  disponibile solo via API, con oggetto e testo espliciti.
- **Pratiche → Strumenti** (`practice-tools.tsx`): messaggio PEC comune, PEC di prova, *Scarica
  tutti gli avvisi* (uno ZIP con tutti i definitivi e i loro allegati), *Scarica ZIP solo PDF (N)*
  (`POST /notices/archive`) e *Aggiorna le bozze*.
- **Anteprima avviso → Anteprima PEC** (`notice-preview.tsx`, `pec-preview.tsx`,
  `pec-test-dialog.tsx`): scheda visibile a chi ha `approve`, nelle pratiche e nella procedura
  guidata. Mostra mittente, PEC ufficiale prevista, oggetto, testo, versione del messaggio,
  PDF e contenuto dello ZIP con pesi e impronte, peso del MIME sul limite dell'account e
  cosa blocca la prova; per le bozze avvisa che gli allegati non sono ancora congelati.
  *Scarica lo ZIP* lo legge con il token, mai nell'indirizzo. Aprire la scheda non invia
  nulla. *Invia una PEC di prova* apre un riquadro con l'avviso che parte una PEC reale,
  la scelta del destinatario fra quelli del server, il riepilogo e una conferma esplicita;
  il pulsante si blocca durante l'invio e una chiave di idempotenza per riquadro evita i
  doppi invii. Lo storico delle prove mostra stato e codice d'errore e, a richiesta, le
  ricevute; si aggiorna ogni 10 secondi finché una prova attende l'esito. «Consegnata»
  compare solo con la ricevuta di consegna.
- **Conferma dell'invio ufficiale** (`pec-dialog.tsx`): per le PEC `pdf_zip_v1` dice
  «l'avviso n. … e l'archivio ZIP con N allegati»; senza altri file «nessun altro allegato».
- Se un endpoint non esiste ancora nel backend (404 `Not Found` o 405), la UI
  mostra «Funzione non ancora disponibile» invece di un errore generico.

## PEC ed email

Il modulo `communications` gestisce una seconda sorgente: i messaggi hanno
`source_module = "scarichi"`, `source_entity_id` = id dell'avviso e
`document_id` = `register_document_id`. Il comportamento dei messaggi `ruolo`
non cambia.

| Tema | Regola |
| --- | --- |
| Bozza | `POST /ruolo/scarichi/notices/{id}/pec` con `channel` (`pec` o `email`), `account_id`, `template_id`, `recipient`, `subject`, `body` facoltativi; una sola comunicazione aperta per avviso e canale |
| Allegati | Avviso GAIA come documento principale, poi i file congelati nell'ordine della lettera, planimetria (Allegato 1) e dettaglio (Allegato 2) (`01_…`, `02_…`); limite 60 allegati, 100 MiB, 400 pagine (ruolo: 10, 32 MiB, 200) |
| Confezione (`packaging`) | Le PEC scarichi create da questa versione sono `pdf_zip_v1`: nel MIME l'avviso in PDF, poi un solo ZIP `allegati_avviso_<numero>_<cf>.zip` con i file congelati e gli eventuali PDF aggiunti a mano, in coda. Lo ZIP è deterministico (non compresso, data fissa 1980-01-01, ordine della revisione) e si ricava al momento dell'invio dalle parti revisionate una per una. Senza allegati parte solo il PDF. Email di cortesia, ruoli e PEC scarichi già esistenti (in qualsiasi stato) restano `pdf_parts`, un PDF per allegato; un reinvio di PEC scarichi nasce `pdf_zip_v1`. La ricevuta breve certifica l'impronta dello ZIP, non dei singoli PDF |
| Dimensione | Il worker misura il MIME reale: oltre `max_bytes` dell'account il messaggio fallisce con `mime_oversized`, senza invio |
| Blocchi | Avviso non definitivo o annullato, protocollo o voce del Registro assenti, PDF o allegati alterati; per la PEC contribuente senza PEC o PEC Utenze diversa ("PEC da decidere") |
| Destinatario PEC | PEC del contribuente dell'ultima annualità dell'avviso, ricontrollata a verifica, approvazione e invio |
| Email | Solo cortesia; destinatario predefinito l'email attiva in Utenze |
| Impronta | Cambia se cambiano PDF, allegati congelati, PEC, protocollo o Registro: la bozza va annullata e rifatta |
| Unicità | `active_key` = numero avviso all'approvazione, come per i ruoli |
| Modelli | `communication_templates.module = "scarichi"` con variabili `nome`, `codice_fiscale`, `numero_avviso`, `anni`, `totale`, `protocollo` |
| Account | `allowed_modules` deve contenere `scarichi` (`default_modules` per la scelta automatica); `max_bytes` = 100 MB, limite reale del gestore (il codice ammette fino a 140 MiB) |
| Ricevute | Le PEC scarichi chiedono la ricevuta breve (`X-TipoRicevuta: breve`): la completa conterrebbe di nuovo gli allegati oltre il limite IMAP di 32 MiB. Tentativo ed evidenze vanno sul documento del Registro come per i ruoli |
| Annullamento | Un avviso con PEC o email in coda, in invio, inviata, incerta, accettata o consegnata non si annulla |
| PEC di prova | `communication_messages.mode = "test"` (immutabile: trigger PostgreSQL e listener ORM), senza documento del Registro né `active_key`, registrata in `ruolo_scarichi_pec_tests`. Non è una notifica: esclusa da stato e storico dell'avviso, blocco dell'annullamento, registro invii e ricevute, conteggio delle incerte del monitor (contata a parte in `uncertain_tests`); in coda è marcata `[PROVA]`. Le route generiche `/communications/messages/{id}` rispondono 404, i comandi generici e il reinvio la rifiutano, il worker non crea tentativi né evidenze sul Registro. Abilitazione con `SCARICHI_PEC_TEST_ENABLED` (default `false`) e destinatari esatti in `SCARICHI_PEC_TEST_RECIPIENTS` (separati da virgola, minuscoli; default vuota): servono nell'ambiente del backend e del communications-worker, che li legge all'avvio (dopo una modifica va riavviato). Bozza: PDF salvato con la filigrana e allegati attivi del codice fiscale esatto, non congelati; definitivo: solo gli allegati congelati. La prova non riduce, non congela, non numera, non protocolla e non registra; oltre 70 MB di sorgenti o oltre il limite MIME dell'account risponde 409. Oggetto con il prefisso `[TEST GAIA – NON È UNA NOTIFICA] ` (al massimo 250 caratteri), avviso tecnico in testa al testo (un paragrafo nei messaggi `GAIA-BLOCKS/1`); serve il messaggio comune salvato. Prima del DATA il worker ricontrolla interruttore, elenco, destinatario della prova, avviso e file (`source_digest`): se qualcosa è cambiato la prova fallisce senza invio e senza nuovi tentativi (`scarichi_test_not_allowed` o `scarichi_test_source_changed`) |

Permessi sui comandi `/communications`: per i messaggi scarichi lettura con
`ruolo.scarichi.view`, comandi (modifica, verifica, attestazione, approvazione,
accodamento, annullamento, reinvio) con `ruolo.scarichi.view` e
`ruolo.scarichi.approve`; il worker ricontrolla `ruolo.scarichi.approve`
dell'approvatore. I messaggi ruolo restano su `ruolo.tributi.view` e
`ruolo.tributi.manage_status`. Elenco messaggi, account, modelli, candidati,
job e registro invii di `/communications` restano del ruolo (sezione
`ruolo.tributi.view`) ed elencano solo messaggi `ruolo`; per la composizione
degli scarichi `GET /ruolo/scarichi/pec/options` (approve) restituisce gli
account utilizzabili dall'utente per `scarichi` e i modelli approvati del modulo.

`GET /ruolo/scarichi/notices/{id}/delivery` restituisce lo stato della PEC
(destinatario o blocco), i messaggi per canale con ultimo evento e ultima
ricevuta, `outcome` (l'esito delle ricevute anche se la firma non è verificata), le prenotazioni Poste (`lot_id`, `status`, `tracking_number`) e lo
stato di notifica del Registro. `extras` elenca le PEC aggiuntive attive con
l'ultimo messaggio non annullato (`id`, `state`) ed `extras_missing` quante sono
ancora da scrivere (nessun messaggio o ultimo fallito).

## PEC principale non consegnata

Quando il gestore respinge la PEC principale (ad esempio «indirizzo non valido») si può
scriverne una nuova, ma solo dopo aver corretto l'indirizzo del contribuente
(`undelivered.py`). Regole:

- la PEC conta come respinta se è `not_delivered`, oppure se è inviata o accettata e tra le
  ricevute c'è una mancata consegna e nessuna consegna. Finché la firma delle ricevute non
  è verificata lo stato del messaggio resta `submitted`: la ricevuta è un indizio che abilita
  solo la riscrittura e non produce prove né notifiche nel Registro;
- `GET /dispatch` la riporta come `not_delivered` con `rewritable`: `false` finché
  l'indirizzo è lo stesso (pratica da inviare, «Correggi indirizzo»), `true` quando è diverso
  (pulsante «Scrivi PEC»). L'indirizzo si corregge in Utenze e poi, in Invii → Destinatari, con
  «Usa PEC Utenze»;
- la nuova bozza libera la prenotazione (`active_key`) della vecchia, che conserva stato,
  ricevute e PDF; l'evento `undelivered_rewritten` le collega;
- la nuova PEC passa dalla solita lettura, approvazione e conferma: nulla parte da solo;
- le PEC aggiuntive non cambiano: si ritira l'indirizzo e se ne registra un altro.

Correggere l'indirizzo non ridisegna il PDF definitivo, che è già stato spedito.

## PEC aggiuntive

Decisioni dell'ufficio del 14 dicembre 2026.

| Tema | Regola |
| --- | --- |
| Valore | La notifica si perfeziona con la consegna alla PEC principale (Excel o decisa in Utenze); le PEC aggiuntive sono evidenze in più |
| Stato dell'avviso | «Consegnato» dipende solo dalla PEC principale; le aggiuntive si mostrano a parte («Altre PEC: 1 di 2 consegnate · 1 da scrivere») |
| PEC principale mancante | Le aggiuntive partono anche se la principale manca o è «da decidere»; la finestra di scrittura lo segnala all'operatore |
| Ambito | Salvate per codice fiscale, valgono per tutte le annualità; non entrano in Utenze |
| Gestione | Con `ruolo.scarichi.approve`, motivo e riferimento del documento obbligatori; audit `extra_pec_add` ed `extra_pec_revoke` in `ruolo_scarichi_audit` sull'entità `payer:<CF>` |
| Contenuto | Stesso oggetto, testo e PDF della PEC principale: la bozza parte dal testo della principale aperta, altrimenti dal messaggio comune |
| Limite | Al massimo 3 PEC aggiuntive attive per contribuente; un indirizzo uguale a una PEC principale (Excel di qualsiasi anno o Utenze) è rifiutato |
| Messaggi | Un messaggio PEC separato per ogni indirizzo, `purpose = "pec_additional"` (ammesso solo per `source_module = "scarichi"`); una sola comunicazione aperta per avviso e destinatario |
| Unicità | `active_key` = `<numero avviso> P<sha256(indirizzo)[:12]>`: la PEC principale e ogni aggiuntiva si approvano e si inviano in modo indipendente |
| Ritiro | Lo storico resta; un messaggio non ancora partito si ferma: il worker, prima dell'invio, verifica che l'indirizzo sia ancora attivo e non sia diventato la PEC principale (errore «PEC aggiuntiva ritirata o non registrata per il contribuente») |
| Evidenze | Le ricevute vanno sul documento del Registro come per la principale; `original_json` riporta `recipient` e `purpose` |
| Email di cortesia | Il blocco reciproco con la PEC resta quello dei ruoli: un'email di cortesia approvata ferma anche l'approvazione delle aggiuntive, un'aggiuntiva approvata non ferma l'email |

### PEC e raccomandata dello stesso avviso

La regola dell'ufficio ammette PEC e raccomandata per lo stesso avviso. Il
trigger PostgreSQL `gaia_comm_cross_channel` (migrazioni 20261103_1200,
20261130_1600, 20261201_1215) però, per gli scarichi, faceva bloccare a vicenda
le due strade: una raccomandata non ancora spedita fermava l'approvazione della
PEC («Notice reserved by Posta Online») e una PEC approvata, anche già
consegnata, fermava la prenotazione della raccomandata («Notice reserved by
Communications»). La migrazione `20261214_1100_scarichi_pec_poste_guard`
esclude dal controllo PEC/Poste solo le righe scarichi (`source_module =
'scarichi'` per i messaggi, `scarichi_notice_id` valorizzato per le voci Poste);
i ruoli restano come prima. Il downgrade ripristina la funzione della
20261201_1215.

## Intestazione della bozza (eredi, coobbligati, nuovo intestatario)

Decisioni dell'ufficio del 14 dicembre 2026: è l'equivalente scarichi del
«pagatore diverso» dei ruoli unito alla qualifica di «Modifica avviso»
([EREDI_AVVISI_2021_2026-11-06.md](../EREDI_AVVISI_2021_2026-11-06.md)).

| Tema | Regola |
| --- | --- |
| Cosa | Le bozze di un codice fiscale si intestano a un destinatario scelto in Utenze (ricerca o «Crea destinatario in Utenze») con qualifica `heir` (Erede), `coobligor` (Coobbligato) o `new_holder` (Nuovo intestatario) e un motivo |
| Tabella | `ruolo_scarichi_holders`: codice fiscale, `subject_id` (Utenze, `RESTRICT`), `role`, `reason`, stato `active`/`revoked` con autore, data e motivo del ritiro; una sola riga attiva per codice fiscale (indice unico parziale `uq_scarichi_holder_active`) |
| Avviso | Lo snapshot è sull'avviso: `recipient_subject_id`, `recipient_role` (CHECK), `recipient_name`, `recipient_tax_code`, `qualification` e `recipient` (JSON con nome, qualifica, indirizzo postale del destinatario, provincia, PEC). Il debito (numero, posizioni, importi, allegati) resta del contribuente |
| Quando | All'intestazione e al ritiro GAIA ridisegna subito le bozze del codice fiscale; la creazione e «Aggiorna le bozze» usano l'intestazione attiva; il definitivo la ricalcola e la congela. I definitivi già emessi non cambiano |
| PDF | Riquadro «Destinatario avviso»: nome del destinatario, riga della qualifica («in qualità di erede di …»; per un contribuente registrato come «NOME eredi» la riga dice «erede di NOME»), indirizzo postale da Utenze, CF e PEC del destinatario, poi «Intestatario: {nome} – CF {cf}». Dalla versione del modello `scarichi-5` |
| Segnaposto | `{nome}` e `{codice_fiscale}` restano del contribuente; `{destinatario}` e `{qualifica}` nominano il destinatario (senza intestazione: il contribuente e vuoto). Valgono nei testi dell'avviso e nel messaggio PEC; il messaggio proposto inizia con «Spett.le {destinatario},» |
| PEC | Principale = PEC del destinatario in Utenze (prima PEC attiva); l'Excel e la scelta Excel/Utenze del contribuente non contano più |
| PEC aggiuntive | Restano legate al codice fiscale del contribuente e partono anche con l'intestazione, come evidenze in più; una PEC aggiuntiva uguale alla PEC del destinatario è rifiutata come principale |
| Raccomandata | All'indirizzo del destinatario stampato sull'avviso; niente secondo indirizzo («B»): un lotto che lo chiede risponde 409 |
| Registro | `original_json.recipient` riporta destinatario, ruolo, CF e qualifica |
| Categorie | Pensata per i privati ma disponibile per tutte le classi: per Comuni e altri enti serve `confirm_category: true` |
| Permessi | Lettura con `ruolo.scarichi.view`; intestare con `ruolo.scarichi.approve` **e** accesso al modulo Utenze; ritirare con `approve` |
| Audit | `holder_assign` e `holder_revoke` in `ruolo_scarichi_audit` sull'entità `payer:<CF>` |
| Ritiro | Con motivo; le bozze tornano al contribuente. Se il destinatario non è più attivo in Utenze, la ridisegnatura risponde 409 «Destinatario non più presente in Utenze: ritirare l'intestazione» |
| Controlli | «Deceduto» e «Liquidazione o cessazione» suggeriscono l'intestazione; con intestazione: nota «Intestato a destinatario», «Destinatario senza recapiti» (rosso: né PEC né indirizzo completo, provincia inclusa), «Senza PEC» e «Indirizzo incompleto» riferiti al destinatario |
| Ritorno indietro | Il downgrade della migrazione `20261214_1600` è rifiutato se un avviso è intestato a un destinatario |

## Copie per destinatario degli avvisi definitivi

Decisioni dell'ufficio del 14 dicembre 2026 (opzione B′): l'equivalente scarichi
di «Modifica avviso» dei ruoli, per gli avvisi già **definitivi**. Per le bozze si
usa l'[intestazione](#intestazione-della-bozza-eredi-coobbligati-nuovo-intestatario).

| Tema | Regola |
| --- | --- |
| Cosa | Una copia è una **nuova riga** di `ruolo_scarichi_notices` con `copy_of_id` = avviso originale definitivo: stesso numero, stesse posizioni e importi, stessi allegati congelati (stesso ordine), destinatario e qualifica propri. Niente cumulativo per gli eredi |
| Migrazione | `20261214_1700` (down `20261214_1600`): `copy_of_id` (FK su sé stessa, indicizzata), `replaced_at`/`replaced_by` sull'originale; `uq_scarichi_notice_number` diventa indice unico parziale `WHERE copy_of_id IS NULL`; unico `(copy_of_id, recipient_subject_id)` sulle copie; CHECK `ck_scarichi_notice_copy_recipient` (una copia ha sempre ruolo e soggetto). Downgrade rifiutato se esistono copie |
| Id | Deterministico: `uuid5("gaia:scarichi-recipient-copy:{numero}:{subject_id}")`. Una copia annullata non si ricrea per lo stesso destinatario |
| Destinatario | Soggetto attivo in Utenze, diverso dal contribuente (stesso soggetto o stesso CF rifiutati) e dalle altre copie; serve la PEC o un indirizzo completo con provincia. Qualifiche `heir`, `coobligor`, `new_holder`; tutte le categorie, ma Comuni ed enti chiedono `confirm_category` |
| PDF | Ridisegnato con la grafica attuale e il layout dell'originale: destinatario, qualifica, «Intestatario: nome – CF». L'anteprima restituisce `X-Notice-SHA256`, impronta dell'HTML del documento (dati della copia), non dei byte del PDF: Chromium scrive in ogni PDF l'ora di creazione e propri id interni, quindi due generazioni non hanno mai lo stesso hash. Il salvataggio richiede la stessa impronta (altrimenti 409 «genera una nuova anteprima») e memorizza il PDF generato in quel momento con il suo `sha256` |
| Salvataggio | Idempotente con la stessa impronta; un'altra impronta per lo stesso destinatario risponde 409. Ritira l'originale: annulla le voci Poste non spedite (con richiesta di eliminazione su Posta Online se la bozza esiste), annulla i messaggi PEC/email non partiti e i loro job; un invio in corso o dall'esito incerto blocca con 409. Imposta `replaced_at/by` alla prima copia. Audit `recipient_copy` sull'entità `notice:<id copia>` |
| Originale | Resta nello storico con PDF, ricevute e invii già fatti; etichetta «Sostituito dalle copie»; non parte più su nessun canale (PEC, email, Poste: 409) e non compare tra gli avvisi da inviare. Le PEC aggiuntive restano sull'originale |
| Protocollo e Registro | Ogni copia ha il proprio protocollo e il proprio documento nel Registro avvisi (`document_number` = numero dell'avviso, `original_json.copy_of_id`) |
| PEC | Alla PEC del destinatario in Utenze. Chiave attiva del messaggio `"{numero} E{sha256(subject_id)[:12]}"`; niente PEC aggiuntive sulle copie |
| Raccomandata | Lettera al nome del destinatario: `shipment_name` = `heir_shipment_name(numero, destinatario)` («GAIA {numero} E…»), niente secondo indirizzo. Finché l'originale ha una voce Poste non spedita (anche in eliminazione), PEC e lotto della copia rispondono 409 «Attendi la rimozione…»; il salvataggio restituisce `original_poste_pending` |
| Annullo | Una copia si annulla da sola se non è partita. L'originale con copie si annulla solo se nessuna copia è partita: annulla anche le copie vive. Se tutte le copie sono annullate l'originale resta «Sostituito» |
| Permessi | `ruolo.scarichi.view` + `approve` **e** modulo Utenze; righe bloccate (`55P03`/`40P01`) → 409 «Invio o modifica in corso» |

| Metodo | Route `/ruolo/scarichi/notices/{id}/modifica` | Esito |
| --- | --- | --- |
| `GET` | `` | Originale (anche aperto da una copia): numero, nome, CF, categoria, `replaced_at`, copie |
| `POST` | `/anteprima` | PDF della copia, `{subject_id, role, confirm_category}`; header `X-Notice-SHA256` |
| `POST` | `` | Salva la copia: `{…, sha256}` → `{notice_id, original_poste_pending}` |

## Raccomandate

Il lotto scarichi usa la tabella, gli stati, il worker e i comandi dei solleciti
ruolo: cambia solo la creazione.

- **Richiesta.** `POST /ruolo/scarichi/poste/lots` con `notice_ids` (da 1 a 50,
  distinti), `title` facoltativo (default «Avvisi scarichi»), `credential_id`
  facoltativo, `include_maps` (default `true`) e `addresses`: `primary` (default,
  l'indirizzo dell'avviso), `second` (solo il secondo indirizzo) o `both`. Senza `credential_id` si usa
  l'unico account Poste attivo; con più account attivi la richiesta è rifiutata.
  La risposta è il dettaglio del lotto, come per `/ruolo/tributi/poste-dispatch/lots`.
- **Avvisi ammessi.** Solo definitivi con protocollo registrato (voce nel Registro);
  un avviso annullato, in bozza o senza protocollo rifiuta l'intero comando.
- **Un solo invio attivo per avviso.** Nome spedizione `GAIA <numero avviso>`
  (`active_key`) e prenotazione `scarichi:<numero avviso>` (`active_source_key`),
  globali fra tutti i lotti e gli account. Un secondo lotto con lo stesso avviso è
  rifiutato finché il primo non è annullato; dopo «sent» la prenotazione resta.
- **Secondo indirizzo.** Nella scheda del contribuente (ultima annualità
  dell'avviso) si registrano «presso o ufficio», via, comune, CAP e provincia. La
  seconda raccomandata spedisce lo stesso PDF con nome `GAIA <numero avviso> B` e
  prenotazione `scarichi:<numero avviso> B`, indipendenti dalla prima; il nome
  dell'avviso resta, «presso o ufficio» va nella seconda riga. Con `both` gli
  avvisi senza secondo indirizzo hanno solo la prima lettera; con `second` sono
  rifiutati. Una correzione manuale dell'indirizzo non cambia il nome spedizione.
- **Destinatario.** Nome e indirizzo stampati sull'avviso (riparto dell'ultima
  annualità). Se il riparto è anteriore al campo provincia, si usa la provincia
  dell'anagrafica scarichi solo se via, comune e CAP coincidono con quelli stampati.
  Senza via, comune, CAP a 5 cifre e provincia a 2 lettere l'avviso resta in
  «Indirizzo da rivedere»; la correzione richiede comunque CAP e provincia.
- **Documento spedito.** Un solo PDF: avviso, poi gli allegati congelati
  nell'ordine dell'avviso (planimetria, dettaglio aree, altri). Ogni pagina diversa da
  A4 è scalata su A4 verticale mantenendo le proporzioni; le pagine orizzontali
  (le mappe A2 di QGIS) sono ruotate di un quarto per usare il lato lungo. Con
  `include_maps: false` le mappe restano fuori dal lotto. Nessuna compressione
  con perdita: oltre 7 MB l'avviso è rifiutato con il peso del documento e
  l'indicazione di inviarlo via PEC (o di escludere le mappe).
- **Esito.** Quando la riconciliazione trova la spedizione inviata, l'avviso
  diventa «Spedito» e il documento del Registro (`gaia_scarichi`) riceve un
  tentativo `raccomandata` con tracking e raccomandata collegata
  (`source_system = gaia_poste_dispatch`). La raccomandata non viene associata
  a un avviso del ruolo.
- **Annullamento.** Un avviso scarichi con un invio Poste attivo o già spedito
  non si annulla: prima si annulla l'avviso nel lotto (ed eventualmente si elimina
  la bozza su Poste).
- **Esclusioni.** La ricerca candidati e la preparazione per anno/account del
  workspace solleciti restano dedicate ai ruoli.

## PEC di prova: collaudo manuale guidato

Procedura da eseguire una volta, con l'ufficio, prima di usare lo ZIP nelle PEC
ufficiali. Non è stata ancora eseguita: questa versione è verificata solo con i
test automatici (SMTP finto).

1. **Destinatario di prova.** Scegliere una casella PEC del Consorzio che nessun
   contribuente usa e che l'ufficio legge (per esempio una casella di collaudo).
   Annotarla nel verbale del collaudo.
2. **Abilitazione.** Nell'ambiente del backend e del communications-worker
   impostare `SCARICHI_PEC_TEST_RECIPIENTS=<casella>` e
   `SCARICHI_PEC_TEST_ENABLED=true`, poi riavviare entrambi. Controllare che
   l'account PEC scarichi sia attivo, non sospeso e con `max_bytes` corretto e che
   `COMMUNICATIONS_TRANSPORT_ENABLED` sia vero.
3. **Messaggio comune.** Verificare che in «Strumenti», «Messaggio PEC», il
   messaggio PEC sia salvato: senza, la prova non parte.
4. **Anteprima.** Aprire un avviso (prima una bozza, poi un definitivo con
   protocollo), scheda *Anteprima PEC*: controllare mittente, oggetto, testo,
   elenco dei file nello ZIP, pesi e che non ci siano blocchi. Scaricare lo ZIP e
   aprirlo: i PDF devono essere quelli attesi, nell'ordine della lettera.
   Con `SCARICHI_PEC_TEST_FREE_RECIPIENT=true` (default `false`, su entrambi i servizi)
   chi approva può anche scrivere un indirizzo a mano. Backend e worker rifiutano le
   PEC dei contribuenti scarichi: Excel di ogni anno, Utenze dei soggetti collegati,
   PEC aggiuntive attive e contatti dell'avviso.
5. **Invio.** Dalla stessa scheda, o in «Strumenti», pulsante
   *PEC di prova a un collega* (si sceglie l'avviso): *Invia una PEC di prova*, scegliere la casella, leggere l'avviso,
   spuntare la conferma e inviare una sola volta. Lo storico mostra «In coda»,
   poi «Inviata, in attesa delle ricevute».
6. **Ricevute.** Entro pochi minuti lo storico deve passare ad «Accettata dal
   gestore» e poi a «Consegnata»; *Ricevute* mostra accettazione e consegna.
   Nella casella di prova verificare oggetto con `[TEST GAIA – NON È UNA
   NOTIFICA]`, avviso tecnico in testa, PDF dell'avviso e un solo ZIP apribile.
   Annotare se il gestore del destinatario ha accettato lo ZIP. Un esito
   «Non consegnata» o «Esito incerto» va annotato e non si ritenta alla cieca.
7. **Nessun effetto sull'avviso.** Controllare che stato, numero, protocollo,
   allegati, registro avvisi e stato di consegna dell'avviso non siano cambiati.
8. **Disattivazione.** Rimettere `SCARICHI_PEC_TEST_ENABLED=false` e svuotare
   `SCARICHI_PEC_TEST_RECIPIENTS`, riavviare backend e worker e verificare che la
   scheda mostri «Prova non disponibile». Il worker legge le due variabili solo
   all'avvio: finché non viene riavviato, le prove già in coda partono ancora
   (sempre e solo verso indirizzi dell'elenco). Spegnere sempre entrambi i lati.

## Sicurezza operativa

- L'invio PEC resta spento finché `COMMUNICATIONS_TRANSPORT_ENABLED` è falso
  e l'account non è attivo per il modulo.
- GAIA non preme mai INVIA su Posta Online.
- Un avviso senza protocollo non è inviabile.
- Le PEC di prova partono solo con `SCARICHI_PEC_TEST_ENABLED=true` e verso un indirizzo di `SCARICHI_PEC_TEST_RECIPIENTS` o, con `SCARICHI_PEC_TEST_FREE_RECIPIENT=true`, scritto a mano e non di un contribuente; restano spente per default.
- I documenti originali restano fuori dal repository; i test usano dati inventati.
