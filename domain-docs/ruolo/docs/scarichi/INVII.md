# Invio degli avvisi scarichi

Gli avvisi scarichi si inviano con gli stessi strumenti degli avvisi del ruolo:
registro avvisi, PEC/email del modulo `communications` e raccomandate Posta
Online. Nessun canale viene duplicato: ogni canale accetta una seconda sorgente.

## Decisioni dell'ufficio (9 dicembre 2026)

| Tema | Decisione |
| --- | --- |
| Contenuto della PEC | Avviso GAIA, mappa e dettaglio aree in un unico messaggio |
| Limite allegati | 100 MB per gli avvisi scarichi |
| Senza PEC | Raccomandata; possibile anche PEC e raccomandata per lo stesso avviso |
| Email ordinaria | Solo cortesia, come nei ruoli |
| Anagrafica | Le utenze mancanti si creano in Utenze; PEC diverse si decidono caso per caso |
| Numero avviso | Numero GAIA con annualità, come gli avvisi del ruolo |
| Ordine | Prima definitivo e protocollo, poi invio |
| Importi | Gli admin inseriscono la somma da ripartire, la formula genera importi e avvisi |

## Flusso

1. **Allegati.** Si caricano mappe e dettagli aree dell'annualità (PDF o ZIP).
   GAIA legge il CF/P.IVA nel testo del dettaglio aree; la mappa si abbina al
   dettaglio dallo stesso nome file. I casi non risolti restano da assegnare a mano.
2. **Destinatari.** Ogni contribuente si collega a un soggetto Utenze per CF/P.IVA.
   I soggetti mancanti si creano dai dati dell'Excel dopo un'anteprima. La PEC
   dell'Excel si confronta con quella di Utenze; le differenze si decidono una per una.
3. **Definitivo.** L'avviso riceve il numero e congela gli allegati abbinati.
4. **Protocollo.** Registrato il protocollo, l'avviso entra nel Registro avvisi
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

## API

Prefisso `/ruolo/scarichi`. Lettura con `ruolo.scarichi.view`, comandi con
`ruolo.scarichi.manage`, approvazioni e invii con `ruolo.scarichi.approve`.

| Metodo e percorso | Permesso | Uso |
| --- | --- | --- |
| `POST /years/{year}/attachments` | manage | Carica PDF o ZIP (multipart `files`), abbina e risponde con l'esito per file |
| `GET /years/{year}/attachments` | view | Elenco senza contenuto |
| `GET /attachments/{id}/pdf` | view | PDF dell'allegato |
| `PUT /attachments/{id}` | manage | Assegna a mano `tax_code` e `kind` |
| `DELETE /attachments/{id}` | manage | Ritira un allegato non ancora congelato |
| `GET /years/{year}/recipients` | view | Stato di anagrafica, PEC, indirizzo e allegati per contribuente |
| `POST /years/{year}/recipients/subjects` | manage | Anteprima (`confirm: false`) e creazione dei soggetti mancanti |
| `POST /years/{year}/recipients/{tax_code}/pec` | approve | Decide la PEC da usare quando Excel e Utenze differiscono |
| `GET /notices/{id}/delivery` | view | Stato per canale di un avviso |
| `POST /notices/{id}/pec` | approve | Crea la bozza PEC o email nel modulo `communications` |
| `POST /poste/lots` | approve | Crea un lotto Posta Online da avvisi protocollati (vedi [Raccomandate](#raccomandate)) |

Dopo la creazione la PEC segue i comandi esistenti di `/communications`
(verifica, attestazione di lettura dei PDF, approvazione, accodamento) e il
lotto Poste quelli di `/ruolo/tributi/poste` (indirizzi, bozze, controllo, INVIA manuale).

## Raccomandate

Il lotto scarichi usa la tabella, gli stati, il worker e i comandi dei solleciti
ruolo: cambia solo la creazione.

- **Richiesta.** `POST /ruolo/scarichi/poste/lots` con `notice_ids` (da 1 a 50,
  distinti), `title` facoltativo (default «Avvisi scarichi»), `credential_id`
  facoltativo e `include_maps` (default `true`). Senza `credential_id` si usa
  l'unico account Poste attivo; con più account attivi la richiesta è rifiutata.
  La risposta è il dettaglio del lotto, come per `/ruolo/tributi/poste-dispatch/lots`.
- **Avvisi ammessi.** Solo definitivi con protocollo registrato (voce nel Registro);
  un avviso annullato, in bozza o senza protocollo rifiuta l'intero comando.
- **Un solo invio attivo per avviso.** Nome spedizione `GAIA <numero avviso>`
  (`active_key`) e prenotazione `scarichi:<numero avviso>` (`active_source_key`),
  globali fra tutti i lotti e gli account. Un secondo lotto con lo stesso avviso è
  rifiutato finché il primo non è annullato; dopo «sent» la prenotazione resta.
- **Destinatario.** Nome e indirizzo stampati sull'avviso (riparto dell'ultima
  annualità). Se il riparto è anteriore al campo provincia, si usa la provincia
  dell'anagrafica scarichi solo se via, comune e CAP coincidono con quelli stampati.
  Senza via, comune, CAP a 5 cifre e provincia a 2 lettere l'avviso resta in
  «Indirizzo da rivedere»; la correzione richiede comunque CAP e provincia.
- **Documento spedito.** Un solo PDF: avviso, poi gli allegati congelati
  nell'ordine dell'avviso (dettaglio aree, mappe, altri). Ogni pagina diversa da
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

## Sicurezza operativa

- L'invio PEC resta spento finché `COMMUNICATIONS_TRANSPORT_ENABLED` è falso
  e l'account non è attivo per il modulo.
- GAIA non preme mai INVIA su Posta Online.
- Un avviso senza protocollo non è inviabile.
- I documenti originali restano fuori dal repository; i test usano dati inventati.
