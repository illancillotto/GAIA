# Crea avviso

Pagina `/ruolo/crea-avviso`: emette un avviso nuovo, creato in GAIA, per un
contribuente che non ha ancora un avviso nell'anno scelto. Decisioni prese con
l'ufficio il 10 dicembre 2026.

## Passaggi

1. **Contribuente**: ricerca in Anagrafica per codice fiscale, partita IVA o
   nome. Se manca, si crea il soggetto (persona: cognome, nome, codice fiscale con
   carattere di controllo verificato; società: ragione sociale e partita IVA).
   Un codice fiscale o una partita IVA già presenti non creano un doppione: la
   pagina propone il soggetto esistente.
   **Completa anagrafica.** Se al soggetto trovato mancano il codice (fiscale o
   partita IVA), l'indirizzo, il comune o il CAP, la ricerca lo segnala «Da
   completare» e al posto di «Seleziona» offre «Completa». Il modulo parte dai dati
   presenti; per i soggetti importati da Excel senza codice valido propone nome e
   indirizzo della riga originale (audit `xlsx_import_anomaly`). Il codice è
   obbligatorio, l'indirizzo no («Continua senza completare»). Il salvataggio
   aggiorna l'anagrafica di Utenze con audit `manual_updated`; i campi vuoti
   conservano il valore esistente. Da qui non si cambiano il tipo di un soggetto già
   identificato né un codice già valido. Se il codice appartiene a un altro soggetto
   si propone quello esistente. I soggetti da identificare compaiono in fondo alla
   ricerca.
   **CF fittizio.** Una persona senza codice fiscale (oltre 4.000 anagrafiche
   importate ne sono prive) si completa o si crea spuntando «Senza codice fiscale»:
   GAIA assegna `CODFISCASS` + progressivo a 6 cifre (`CODFISCASS000001`, ...),
   univoco per soggetto, sotto lock di transazione. Il codice non supera il
   controllo del CF (lettere al posto dell'anno di nascita, carattere di controllo
   numerico), quindi stampa e invio trattano l'avviso come gli altri a codice non
   valido: legato al singolo avviso, senza fascicolo NAS né portale per CF. Il
   codice fittizio non sostituisce un CF valido; il CF vero lo sostituisce dal
   modulo, senza blocchi. Le società restano con la partita IVA obbligatoria.
2. **Anno**: qualunque anno tributario, compresi quelli affidati a STEP
   (2018-2021) e all'Agenzia delle Entrate (fino al 2017).
3. **Particelle**: ricerca nel catasto GAIA per comune, foglio e particella.
   Per ogni particella si vedono superficie, distretto, valori dell'utenza irrigua
   dell'anno e disponibilità.
4. **Riepilogo e bozza**: partite per comune, importi per tributo, totale. La
   bozza è salvata solo nella tabella delle bozze: non compare in statistiche,
   Tributi o solleciti finché non viene confermata.
5. **Conferma ed emissione**: vedi sotto.

## Regole

- **Un solo avviso per contribuente e anno, per qualsiasi motivo.** La chiave è
  il codice fiscale (o la partita IVA). Blocca:
  - un avviso nel ruolo dello stesso anno, importato o creato;
  - un'altra bozza attiva;
  - un avviso inCASS dello stesso anno. Senza questo blocco il motore Tributi
    collegherebbe al nuovo avviso importi e partitario dell'avviso inCASS.

  Nel ruolo storico esistono già circa 1.100 coppie codice fiscale/anno doppie:
  la regola è applicativa, senza vincolo di unicità sulla tabella degli avvisi.
- **Particelle non già a ruolo di altri nello stesso anno**, considerando anche
  le bozze attive:
  - la particella intera a ruolo blocca la particella e tutti i suoi subalterni;
  - un subalterno a ruolo blocca quel subalterno e la particella intera; gli
    altri subalterni restano disponibili;
  - il confronto usa comune, foglio, particella e subalterno, con zeri iniziali
    ignorati e subalterno vuoto uguale a nessun subalterno, oppure il
    collegamento della riga del ruolo alla particella catastale.
- Le regole sono ricontrollate alla conferma, sotto lock per anno, e gli importi
  sono ricalcolati con le aliquote in vigore in quel momento.

## Calcolo

L'operatore non digita aliquote né indici: GAIA li ricava da anno, distretto e
coltura (decisione dell'11 dicembre 2026: valgono gli indici applicati dal ruolo
di **quell'anno**). Le formule sono quelle della sezione Tariffe dell'app
DUI/Tributi/AdER.

| Tributo | Formula |
| --- | --- |
| 0648 manutenzione | imponibile × aliquota 0648 dell'anno |
| 0985 istituzionale | imponibile × aliquota 0985 dell'anno |
| 0668 irrigazione | ettari irrigati × costo base dell'anno × indice distretto × indice coltura (× 1,1 se seconda coltura); zero senza coltura |

Imponibile = superficie irrigabile × indice del distretto. Arrotondamento al
centesimo, metà per eccesso, sull'imponibile e su ogni importo di riga. I tre
importi si possono correggere riga per riga con motivazione obbligatoria.

**Superficie**: utenza irrigua dell'anno, poi catasto. Se mancano entrambe la
inserisce l'operatore; il campo accetta il punto delle migliaia («1.250» = 1250 mq).

**Distretto** della particella, nell'ordine:

1. utenza irrigua dell'anno;
2. ruolo dell'anno o, se manca, quello più vicino (a parità di distanza il
   successivo), purché non siano passati più di 2 anni dall'ultimo ruolo della
   particella;
3. distretto attuale del catasto GAIA;
4. ultimo ruolo della particella, anche più vecchio.

Se nel ruolo considerato la particella ha più distretti, l'operatore sceglie fra
quelli. Se nessuna fonte riporta un distretto (o riporta FD), lo sceglie dall'elenco
completo. La riga mostra provenienza, anno del ruolo e distretto attuale quando è
diverso; la bozza conserva questi dati. L'indice scritto nell'utenza dell'anno
prevale su quello della tabella.

**Cambi di distretto** (decisione dell'11 dicembre 2026): quando la linea d'acqua
arriva da un altro distretto, quello nuovo registrato in GAIA è corretto, ma ogni
anno conserva il distretto con cui è stato emesso il suo ruolo. Esempio: Baratili
foglio 7 particella 955 è nel distretto 8 fino al 2018 e nel 35 dal 2019. Non vanno
confusi con i numeri di particella ripetuti, frequenti a Oristano: lì lo stesso ruolo
riporta due distretti con superfici diverse.

**Registro dei cambi di distretto** (pagina `/ruolo/crea-avviso/distretti`, 12 dicembre
2026): elenca i cambi trovati nei ruoli perché l'ufficio li confermi o li scarti, con un
motivo obbligatorio; restano registrati operatore e data. Il registro non cambia il
calcolo: ogni anno usa comunque il distretto del suo ruolo.

- **Cambio tra ruoli** (`ruolo`): tra due anni consecutivi in cui il ruolo riporta un
  solo distretto per la particella, il distretto cambia (Baratili 7/955: 8 fino al 2018,
  35 dal 2019).
- **Cambio verso GAIA** (`catasto`): l'ultimo ruolo con un solo distretto ne riporta uno
  diverso da quello attuale del catasto GAIA.
- Gli anni con più distretti per la stessa particella non entrano nel registro: sono
  numeri di particella ripetuti, che l'operatore risolve nell'avviso.
- Una particella che torna avanti e indietro tra gli stessi distretti è registrata una
  volta, al primo spostamento.
- **Rileggi i ruoli** aggiunge i cambi nuovi come «da confermare», aggiorna gli anni di
  quelli ancora da confermare ed elimina quelli che i ruoli non mostrano più. I cambi
  già decisi non vengono toccati. Va lanciato dopo l'import di un nuovo ruolo.
- L'ufficio decide un intero blocco (comune e coppia di distretti, solo i cambi ancora da
  confermare) oppure le singole particelle, e può rivedere una decisione.
- La riga dell'avviso mostra l'ultimo cambio della particella e il suo stato, ad esempio
  «Cambio di distretto: 08 fino al 2018, 35 dal 2019 (confermato dall'ufficio)». Un cambio
  che i ruoli mostrano ma il registro non ha ancora letto compare come «da confermare».

Prova sui dati di produzione del 12 dicembre 2026 (sola lettura): 5.099 cambi su 4.907
particelle, 4.311 tra ruoli e 788 verso GAIA, in 296 blocchi. I più grandi: Marrubiu e
Uras da 31 a 34, Mogoro da 29a a 29b o 29c, Baratili da 8 a 35. La lettura richiede
pochi secondi (857.000 combinazioni particella, anno e distretto).

Prova sui ruoli 2011-2025 (857.000 combinazioni particella, anno e distretto), senza
usare il ruolo dell'anno stesso e senza il limite dei 2 anni: indice sbagliato in circa 1.500 casi
(10.900 con il solo catasto); in 24.000 casi sceglie l'operatore.

| Gruppo | Distretti | 0648 e 0985 | 0668 |
| --- | --- | --- | --- |
| Canaletta | 8, 11, 18 | 0,6 | 0,44 |
| Bassa pressione | 9, 10, 12, 14, 19, 20, 21, 32 | 1,0 | 0,72 (9 e 12: 0,44) |
| Alta pressione | gli altri | 1,2 | 1,00 |
| Arborea | 24, 25 | 1,2 | 1,24 |
| Canali adduttori | 50 | non dovuti | 0,44 |

**Coltura**: la sceglie l'operatore. La superficie irrigata coincide con quella
della riga, se non ne indica un'altra. Gli indici sono in `tariffs.CROPS`. Quattro
colture seguono i ruoli e non l'app: mirto e officinali 1,0 (app 0,7), asparago 0,7
(app 1,0), panico 1,6 (assente dall'app).

### Eccezioni applicate dai ruoli

- **Distretto 7**: canaletta fino al 2015, alta pressione dal 2016.
- **0985, distretto 25**: tariffa a parte nel 2013 (0,00710832 €/mq) e nel 2014
  (0,00710187 €/mq), senza indice.
- **0648, alcuni fogli di Cabras (23, 25, 28) e Nurachi (4, 9-17)** nei distretti
  8 e 11, solo particelle **non irrigate**: nel 2015-2017 pagano lo 0648 con
  l'aliquota 0985; dal 2022 non lo pagano. Per il 2025 decide l'esenzione
  registrata nell'utenza.
- **0668**: tariffe per ettaro diverse dalla formula nel 2011, 2012 e 2015 per le
  colture con indice da 1,3 in su, e per il riso dei distretti 13 e 15 fino al 2017;
  canaletta 0,53178 nel 2015. Valori in `tariffs._YEAR_TARIFFS` e
  `_RICE_TARIFFS`.

### Aliquote per anno

Tabella `ruolo_crea_avviso_rates`, precompilata dal 2011 al 2025 con i valori
ricavati dalle righe dei ruoli importati. Nel 2011 e 2012 il ruolo non riporta lo
0985 per particella: lo inserisce una volta chi ha `ruolo.tributi.admin`, prima
del calcolo. Per gli anni non presenti (dal 2026) lo stesso permesso inserisce
0648 e 0985 e, facoltativo, il costo 0668; senza quest'ultimo lo 0668 di una riga
irrigata si scrive a mano. Un'aliquota da 0,01 €/mq in su è rifiutata: i ruoli non
hanno mai superato 0,0061.

### Verifica sui ruoli

Formule ed eccezioni sono state ricalcolate su tutte le righe dei ruoli
2011-2025 (1,19 milioni). Righe identiche al centesimo, per anno:

- 0648: dal 97,1% al 99,5%;
- 0985: dal 97,2% al 99,5%;
- 0668: dal 90,3% al 98,3%.

Gli scarti restanti sono soprattutto righe con importo ridotto nel ruolo (quote,
conguagli, superfici parziali), che nessuna regola per distretto spiega: si
correggono a mano con motivazione.

## Conferma ed emissione

Alla conferma GAIA:

1. ricontrolla le regole e ricalcola gli importi;
2. scrive un import job `crea-avviso`, l'avviso (codice CNC `GAIA.{anno}.{id}`),
   le partite (codice `G{anno}-{n}`, una per comune) e le particelle collegate
   alla particella catastale. Le superfici seguono le unità delle righe importate:
   `sup_catastale_are` in mq, `sup_catastale_ha` in are, `sup_irrigata_ha` in
   ettari. Coltura (nome in 8 caratteri, come
   nei ruoli) e superficie irrigata sono scritte solo per le righe irrigate;
3. assegna il numero avviso GAIA, mai il numero inCASS;
4. genera il PDF definitivo con partitario e bollettino. Maggiorazioni e
   interessi seguono la regola di calcolo dell'anno, come per gli altri avvisi
   GAIA;
5. registra il documento nel Registro avvisi.

Se la generazione fallisce non resta scritto nulla e la bozza resta modificabile.
L'invio (PEC, email, raccomandata) segue i flussi esistenti. GAIA non scrive
nulla verso Capacitas o inCASS.

## API

Prefisso `/ruolo/crea-avviso`. Lettura con `ruolo.tributi.view`, scrittura con
`ruolo.tributi.manage_status`, aliquote con `ruolo.tributi.admin`.

| Metodo | Percorso | Uso |
| --- | --- | --- |
| GET, PUT | `/aliquote`, `/aliquote/{anno}` | aliquote per anno |
| GET | `/tariffe` | distretti e colture selezionabili |
| GET, POST | `/soggetti?q=`, `/soggetti` | ricerca e creazione contribuente |
| GET | `/soggetti/{id}/anagrafica` | dati attuali o proposti per il completamento |
| PUT | `/soggetti/{id}` | completamento dell'anagrafica |
| GET | `/soggetti/{id}/verifica?anno=` | regola un avviso per anno |
| GET | `/particelle?anno=&comune=&foglio=&particella=` | particelle e disponibilità |
| POST | `/calcolo` | calcolo senza salvare |
| GET, POST | `/bozze`, `/bozze` | elenco e creazione bozze |
| GET, PUT, DELETE | `/bozze/{id}` | lettura, modifica, scarto |
| POST | `/bozze/{id}/conferma` | conferma ed emissione |
| GET | `/bozze/{id}/documento` | PDF emesso |
| GET | `/eccezioni-distretto?stato=&comune=&da=&a=&limit=&offset=` | cambi di distretto |
| GET | `/eccezioni-distretto/gruppi?stato=` | cambi per comune e coppia di distretti |
| POST | `/eccezioni-distretto/aggiorna` | rilettura dei ruoli (scrittura) |
| POST | `/eccezioni-distretto/decisioni` | conferma o scarto, per id o per blocco (scrittura) |

## Dati

- `ruolo_crea_avviso_rates`: aliquote 0648 e 0985 (€/mq) e costo base 0668 (€/ha)
  per anno.
- `ruolo_crea_avviso_notices`: bozze e avvisi creati, con input, calcolo,
  operatore, avviso e documento collegati. Un indice unico parziale impedisce due
  bozze o avvisi attivi per lo stesso codice fiscale e anno.
- `ruolo_distretto_eccezioni`: cambi di distretto per particella, con distretti, anni,
  origine (`ruolo` o `catasto`), stato, motivo, operatore e data della decisione. Indice
  unico su particella, distretti e origine.
- Migration `20261210_1800_ruolo_crea_avviso`, `20261211_1700_ruolo_crea_avviso_tariffe`
  (la seconda sostituisce anche le aliquote 2017 e 2025 già presenti) e
  `20261212_1000_ruolo_distretto_eccezioni` (solo la tabella nuova, vuota).

## Verifica (10 dicembre 2026)

- Test backend `tests/ruolo/crea_avviso`: coverage statement e branch 100% su
  tutti i runtime della sezione e su `routes/crea_avviso_routes.py`. Migration
  verificata in round-trip su SQLite e, con `GAIA_TEST_POSTGRES_URL`, su
  PostgreSQL (indice unico parziale e lock per anno).
- Test frontend `tests/unit/ruolo-crea-avviso-*`: 27 test, coverage 100% su
  statement, branch, funzioni e righe dei runtime nuovi; typecheck ed ESLint
  senza errori.
- Contro-test a mutazione: 14 mutazioni, tutte rilevate dai test. Backend
  (10): regola dei subalterni in entrambe le direzioni; regola un avviso per
  anno su ruolo, bozze e inCASS; esenzione 0648; arrotondamento; conflitti
  particelle in bozza; ricontrollo alla conferma; rollback API. Frontend (4):
  indice obbligatorio, motivazione obbligatoria, permessi di scrittura e di
  amministrazione aliquote.
- Complessità: `complexity-ratchet` contro il merge-base senza findings e
  nessuna violation di livello errore. Restano warning:
  - parametri: `calculation.compute` (5), `eligibility.search_parcels` (6) e
    la route `search_parcels` (5);
  - `NewSubjectForm`: 51 righe;
  - `usePreview`: ciclomatica 10.

  Il validatore `SubjectCreate` è passato da ciclomatica 12 e cognitiva 15 a
  3 e 3. Baseline non sincronizzata: `baseline-verify` era già non
  riproducibile su main e `complexity check` segnala una regressione legacy
  preesistente in `cumulative-notice-editor.tsx`, estranea a questa modifica.
