# Pratiche tributi: analisi dell'app esterna e piano di integrazione

Analisi del 10 dicembre 2026 dell'app che un collega ha preparato per l'ufficio
tributi, con le decisioni prese lo stesso giorno. Le app sono state lette in sola
lettura dalla copia in `ARCHIVIO_SSD/GAIA/APP_TRIBUTI`. Questo documento non
riporta dati personali.

## Cosa contiene l'app

Sono due file HTML che si aprono in Chrome o Edge, senza server.

**`DUI_Tributi_AdER_CBO.html`** raccoglie tre sezioni, ciascuna in un iframe.
L'HTML delle sezioni è incorporato compresso (gzip e base64). Le sezioni si
passano il contribuente selezionato tramite funzioni globali `CBO_*`.

| Sezione | Scopo | Fonti dati |
|---|---|---|
| Calcolo Tributi | Dovuto per contribuente sui ruoli 2018-2025, AdE-R e bollettini; acconto, spese, piano rate; stampa di istanza, ricevuta e riepilogo; registro pratiche; pratica unica per più contribuenti | Excel `Avvisi_2018_2025`, `rubrica_import.json`, bollettini incorporati (`CBO_BOLL`), Euribor 3M; pratiche in JSON nella cartella Drive `registro/` |
| Dashboard DUI | Superfici irrigate 2020-2026 incrociate con morosità e rateizzazioni | Dati incorporati, generati da uno script Python del collega (`aggiorna_dashboard.py`) che è solo sul suo Drive |
| Cartelle AdER | Residuo delle cartelle per contribuente e tributo, provvedimenti di agevolazione, quadratura tra i file | Tracciati AdER `ruoli_ruoli_partite_cartelle_*.txt` e `ruoli_ruoli_partite_articoli_*.txt`, caricati nel browser |

**`Rateizzazioni_in_essere_CBO.html`** è lo scadenzario delle rate: pagate,
scadute non pagate, da scadere. Usa un export inCASS delle rateizzazioni
attive, circa 20.000 rate, fotografato al 30/10/2026.

## Motore di calcolo (Calcolo Tributi)

Il codice dichiara di seguire le regole di un file Excel "R16". Per ciascun ruolo
e tributo (648 Manutenzione, 668 Irrigazione, 985 Istituzionale):

- **netto** = carico − rimborso ripartito in proporzione fra i tributi − sgravi;
- **maggiorazione** = netto × percentuale del ruolo: 2% per il 2018, 6% dal 2019;
- **tasso interessi** = (Euribor 3M alla scadenza del ruolo + Euribor 3M alla data
  di calcolo) / 2 + spread. Lo spread vale 3,5% fino al ruolo 2023 e 2,5% dal
  ruolo 2024. Gli Euribor negativi valgono 0; si usa il valore più vicino alla
  data e, a parità di distanza, il precedente;
- **interessi** = netto × tasso × giorni / 360, dalla scadenza del ruolo alla
  data di calcolo. Il periodo si può forzare riga per riga;
- **acconto**: copre i ruoli dal più vecchio; in ogni ruolo prima gli interessi
  maturati alla data di pagamento, poi la maggiorazione, poi i tributi, in
  proporzione fra i tributi spuntati. Dopo il pagamento gli interessi maturano sul
  residuo;
- **righe a importo fisso**: AdE-R e bollettini (2525, 2626, liste RB "B AAAA").
  Non hanno interessi, maggiorazione, sgravi né acconto; gli oneri vanno in
  INTERESSI;
- **bollettino per centri di costo**: 648, 668, 985, MORA (maggiorazioni),
  INTERESSI (interessi e oneri), SPESE (notifica e postali);
- **rateizzazione**: tasso Euribor 3M + 2,5% (Delibera CdA 131/2023), rata
  costante (ammortamento alla francese), 2,50 € di spese di istruttoria per rata,
  opzione per escludere gli interessi. Il numero massimo di rate per fascia di
  importo coincide con `INSTALLMENT_TIERS` di GAIA (`tributi_legal_text.py`);
- **% INCASS** = totale rateizzato / totale in unica soluzione − 1.

L'istanza riporta Delibera CdA 89/2021 (punto 7, decadenza) e 131/2023 (punto 3,
tasso), IBAN e causale, consensi, riquadro d'ufficio. La ricevuta contiene la
formula di notifica a mani proprie.

## Confronto con GAIA

| Funzione | Oggi in GAIA | Mancante |
|---|---|---|
| Avvisi, pagamenti, residui inCASS | `ruolo_avvisi`, `ana_payment_notices`, sync inCASS | — |
| Maggiorazione e interessi | `calculate_adjusted_due` in `tributi_repositories.py`, regole in `RuoloTributiCalculationPolicy` | Formula diversa: Euribor 6M come media annuale + tasso di delibera, base 365, interessi dalla data fissa o dalla notifica, calcolo sul saldo complessivo e non per tributo |
| Acconto imputato, rimborsi e sgravi per tributo | — | Tutto |
| Piano rate, istanza, ricevuta, registro pratiche | Solo lo stato "rateizzato" letto da inCASS | Tutto |
| Rateizzazioni in essere, una riga per rata | — | Flusso dati inCASS |
| Cartelle AdER | Solo STEP (2018-2021); nessun codice AdER | Import dei tracciati |
| DUI con morosità | Superfici DUI in `catasto/indici`, senza morosità | Vista che incroci superfici e morosità |

## Problemi dell'app attuale che l'integrazione risolve

- I file HTML contengono in chiaro (solo compressi) i dati personali di migliaia
  di contribuenti: codici fiscali, morosità, rate, indirizzi. Ne esiste già una
  copia ("- Copia.html").
- I dati sono fermi al 29-30/10/2026 e possono essere rigenerati solo dal collega.
- Nel registro su Drive vince l'ultimo che salva: non ci sono lock, versioni,
  identità dell'utente né audit. Il backup del 19/10 e la cartella non coincidono.
- `parametri.json` è unico e modificabile da chiunque; un valore Euribor inserito
  a mano resta nel solo browser.
- L'istanza singola si stampa anche con un numero di rate oltre la fascia o
  senza Euribor.
- Dipendenze da CDN (SheetJS, Chart.js) e dalle API del browser, che funzionano
  solo in Chrome ed Edge.
- Il collegamento tra piani 2525/2626 e avvisi interpreta il testo libero delle
  note RB.

## Decisioni del 10 dicembre 2026

1. **Formula degli interessi: si offrono entrambe.** Nella pratica l'utente
   sceglie fra il metodo "Ufficio tributi (Euribor 3M, base 360)" e il metodo
   "Regole ruolo GAIA (Euribor 6M, base 365)". La pratica salva il metodo scelto e
   i parametri usati. Si potrà unificare in seguito.
2. **Scadenze dei ruoli: da verificare.** I parametri condivisi e i valori nel
   codice dell'app non coincidono:

   | Ruolo | `parametri.json` | Codice dell'app |
   |---|---|---|
   | 2020 | 01/06/2022 | 28/02/2022 |
   | 2022 | 01/02/2024 | 31/01/2024 |
   | 2023 | 16/09/2024 | 15/09/2024 |

   In `parametri.json` l'Euribor alla scadenza dei ruoli 2018-2020 è fissato a 0.
   Le scadenze saranno parametri versionati in GAIA, con la fonte annotata.
   Restano aperte finché l'ufficio non le conferma (punto aperto A1).
3. **Le pratiche già salvate si importano** in GAIA come storico, con totali e
   parametri originali congelati.
4. **File AdER: modalità di acquisizione da chiedere.** Nel repository non c'è
   codice AdER. Si implementa l'import dei tracciati quando l'ufficio dirà chi li
   scarica e con che frequenza (punto aperto A2).
5. **Il collega viene coinvolto**: servono il file Excel R16, lo script della
   dashboard DUI e quello delle rateizzazioni.
6. **Priorità**: prima calcolatore pratiche e rateizzazioni, poi DUI e AdER.

## Piano a tappe

Tutto nella sezione **Ruolo**, in una nuova area "Pratiche e rateizzazioni".

### Tappa 1 — Calcolatore pratiche

- Motore in Python nel backend, con i due metodi della decisione 1 e importi in
  `Decimal`. Test di confronto: ogni pratica reale del registro, ricalcolata con
  i suoi parametri, deve dare gli stessi importi al centesimo; poi il confronto
  con l'Excel R16.
- Parametri versionati con data di validità: scadenze ed Euribor per ruolo,
  maggiorazioni, spread, fasce, spese per rata. Serie Euribor 3M accanto alla
  serie 6M esistente (`services/euribor.py`).
- Pratiche in DB: testata, righe per ruolo, acconto, spese, piano rate,
  richiedente, risultato fotografato. Utente autenticato, audit, controllo di
  versione al salvataggio, stati (bozza, presentata, accolta, respinta).
- Righe precompilate dai dati GAIA (avvisi, residui inCASS, bollettini 2525/2626,
  recapiti dall'anagrafica) al posto di Excel, `CBO_BOLL` e rubrica.
- Istanza, ricevuta e riepilogo in PDF con il motore Chromium già in uso. Testi di
  delibera e IBAN dai parametri. Validazione lato server: rate entro la fascia,
  tasso disponibile.
- Pratica unica per più contribuenti.
- Accesso da `/ruolo/tributi`: "Calcola / rateizza" dal dettaglio avviso.
- Import delle pratiche esistenti (decisione 3).
- Permessi `ruolo.tributi.*`: vedere, gestire pratiche, modificare parametri.

### Tappa 2 — Rateizzazioni in essere

- Rate in DB dal flusso inCASS. Da verificare se si può aggiungere all'export
  inCASS già previsto verso Drive o serve un import del file Excel.
- Scadenzario, rate scadute non pagate, riepiloghi; collegamento alle pratiche
  della tappa 1.

### Tappa 3 — Cartelle AdER e DUI × morosità

- Import periodico dei tracciati AdER sul modello di STEP: cartelle e articoli,
  poi pagamenti e procedure esecutive, che l'app oggi non usa. Il collegamento
  `ID. PARTITA ENTE` → avviso consortile è verificato: vedi `CARTELLE_ADER.md`.
  Articoli e cartelle si importano dal 12/12/2026.
- Riga AdE-R della pratica compilata dalle cartelle selezionate.
- Vista superfici DUI × morosità come statistica, partendo da `catasto/indici`.

## Punti aperti

| # | Punto | Chi | Stato |
|---|---|---|---|
| A1 | Scadenze ruoli 2020, 2022, 2023 ed Euribor alla scadenza 2018-2020 | Ufficio tributi | Aperto |
| A2 | Chi scarica i tracciati AdER, da quale portale, con che frequenza | Ufficio tributi | Aperto: ci sono estrazioni del 29/10 e del 5/12/2026 |
| A3 | Excel R16 ufficiale, script della dashboard DUI e delle rateizzazioni | Collega autore dell'app | Da richiedere |
| A4 | Fonte inCASS delle rate in essere (export o sync) | Sviluppo | Da verificare |
| A5 | Significato degli stati AdER (A/D) e dei codici di agevolazione | Documentazione AdER | Interpretazione in `CARTELLE_ADER.md`, da confermare |
| A6 | Testo della ricevuta "notifica a mani proprie": validità e responsabile | Ufficio tributi | Aperto |
