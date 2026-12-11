# Pratiche tributi: motore di calcolo

Prima fase della tappa 1 descritta in `PRATICHE_TRIBUTI_APP_ESTERNA_ANALISI.md`:
il calcolo del «Calcolo Tributi» dell'ufficio tributi portato nel backend, senza
ancora DB, API o interfaccia.

## Dove sta

`backend/app/modules/ruolo/pratiche/`

| File | Contenuto |
|---|---|
| `engine_types.py` | Input (`Parametri`, `PraticaInput`, `RigaInput`) e risultati, metodo degli interessi, tipo di riga |
| `engine.py` | `calcola_pratica`: Euribor alla data di calcolo, righe, acconto, bollettino, rateizzazione |
| `righe.py` | Netti, maggiorazione, tasso e interessi del primo periodo per riga e tributo |
| `acconto.py` | Imputazione dell'acconto e interessi sul residuo dopo il pagamento |
| `rateizzazione.py` | Fasce, piano a rata costante, spese per rata |
| `euribor_series.py` | Valore Euribor più vicino alla data, arrotondamento, mesi |
| `registro_legacy.py` | Conversione dal JSON dell'app (`pratica_*.json`, `parametri.json`, serie Euribor) |

Gli importi sono `Decimal` senza arrotondamenti intermedi; si arrotonda ai
centesimi, metà lontano dallo zero, solo sulle voci del bollettino e sul totale,
come fa l'app.

## Due metodi per gli interessi

Decisione del 10/12/2026: la pratica sceglie il metodo con `metodo_interessi`.

- `ufficio_tributi`: (Euribor 3M a inizio periodo + Euribor 3M a fine periodo) / 2
  + spread (3,5% fino al ruolo 2023, 2,5% dal 2024), base 360. È la formula dell'app.
- `regole_gaia`: tasso annuo fisso del ruolo (`ParametriRuolo.tasso_regole_gaia`,
  cioè Euribor 6M + tasso di delibera delle regole ruolo), base 365. L'inizio del
  periodo resta la scadenza del ruolo o la data forzata sulla riga.

Maggiorazione, acconto e rateizzazione sono identici nei due metodi. La
rateizzazione usa sempre Euribor 3M + 2,5% (Delibera CdA 131/2023).

`tasso_regole_gaia` si legge dalle `RuoloTributiCalculationPolicy` attive per
l'anno del ruolo (vedi «Parametri versionati ed Euribor 3M»); i ruoli senza anno
(AdE-R, bollettini) o senza regola non hanno tasso e il metodo `regole_gaia` lo
segnala con un avviso sulla riga.

## Differenza voluta rispetto all'app

Se la pratica chiede rate ma manca l'Euribor alla data di calcolo, l'app produce un
totale rateizzato pari alle sole spese, con interessi uguali al totale cambiato di
segno. Il motore GAIA non calcola il piano e lascia a zero rata, interessi, spese e
totale rateizzato; l'avviso «Manca l'Euribor alla data di calcolo» resta lo stesso.

## Verifica contro l'app

`backend/tests/ruolo/pratiche/test_oracolo.py` confronta il motore con il motore JS
originale su 43 casi: le 29 pratiche singole del registro, rese anonime (senza
nomi, codici fiscali, numeri avviso, dati dell'istanza), e 14 varianti sintetiche
per acconto, rimborsi, sgravi, periodi forzati, Euribor manuale, righe AdE-R e
bollettini, rate oltre la fascia, pratica vuota. Per ogni caso coincidono al
centesimo bollettino e totale; righe, acconto e piano entro 10⁻⁶; gli avvisi sono
gli stessi, nello stesso ordine.

I risultati attesi sono in `fixtures/oracolo_calcolo_tributi.json`, calcolati dal
motore JS con `parametri.json` del registro e la serie `euribor_3m.js` del
29/10/2026.

## Pratiche salvate

Terza fase della tappa 1. GAIA e l'app prendono gli stessi dati da Capacitas,
quindi la pratica non li copia: si collega al contribuente dell'anagrafica e agli
avvisi inCASS. Tabelle (migrazione `20261211_1400`):

- `ruolo_pratiche`: contribuente (`subject_id`, obbligatorio), opzioni del calcolo
  (`input_json`: acconto, spese, rate, metodo), dichiarazioni del richiedente
  (`istanza_json`), risultato del motore così come mostrato (`risultato_json`),
  totali, versione dei parametri usata, stato e `versione` per le modifiche
  concorrenti. Nome e codice fiscale si leggono dall'anagrafica.
- `ruolo_pratiche_righe`: una riga per avviso (`avviso_id` verso
  `ana_payment_notices`) con le opzioni della riga e la fotografia degli importi
  usati. Senza avviso resta solo la riga AdE-R, che GAIA non ha.
- `ruolo_pratiche_eventi`: storico (creata, modificata, confermata, annullata,
  importata) con utente, versione prodotta e dettaglio. L'ordine è dato dalla versione.

### Da dove vengono gli importi

`righe_gaia.py` è l'unica lettura degli avvisi per le pratiche, da riusare anche
altrove. Restituisce gli avvisi ordinari e gli accorpati 2525/2626 del contribuente:

- carico, sgravio, riscosso, rateizzato, annullato e residuo dall'avviso inCASS,
  in valore assoluto (inCASS scrive sgravi e riscossioni con il segno meno);
- ripartizione fra 648, 668 e 985 da `ruolo_avvisi`, trovato con il codice CNC
  (numero inCASS senza la cifra di controllo). Per il ruolo 2021 il carico inCASS è
  spesso più basso del ruolo: il calcolo usa il ruolo, come l'app;
- lo sgravio, che inCASS dà solo come totale, si assegna a un tributo quando la
  scelta è una sola; altrimenti lo ripartisce l'operatore;
- del rimborso inCASS segnala solo la presenza, non l'importo: lo scrive l'operatore.
  Gli accorpati non hanno la ripartizione per tributo e vanno ripartiti a mano.

Ripartire un totale senza cambiarlo non richiede altro. Importi diversi da GAIA
richiedono un motivo, e la riga conserva i valori letti (`importi_gaia`).

### Stati

`bozza` → `confermata` → `annullata`; una bozza si può anche annullare
direttamente. Regole (`pratiche_store.py`):

- ogni scrittura porta la `versione` letta dal client; se un altro utente ha
  salvato nel frattempo la richiesta è rifiutata (409) invece di sovrascrivere;
- si modifica e si conferma solo una bozza; modificarla rilegge gli avvisi e
  ricalcola con i parametri in vigore alla data di calcolo e l'Euribor attuale;
- la conferma ricalcola: se il totale o gli importi degli avvisi non coincidono più
  con quelli salvati è rifiutata e chiede di ricalcolare la pratica;
- alla conferma `atto_json` fotografa intestatario e richiedente: dati
  dell'anagrafica completati con quelli dichiarati. Telefono, email e residenza
  dichiarati restano solo lì, l'anagrafica non cambia. Se il richiedente è un'altra
  persona (erede, legale) valgono solo i dati dichiarati;
- annullare una pratica confermata richiede `ruolo.tributi.admin`; è sempre
  obbligatorio il motivo.

Per ora tutti gli avvisi di una pratica sono dello stesso contribuente; la pratica
unica per più contribuenti è una fase successiva.

API sotto `/ruolo/pratiche`:

| Metodo e percorso | Permesso |
|---|---|
| `GET /avvisi?subject_id=` (avvisi da cui compilare le righe) | `ruolo.tributi.view` |
| `POST /calcolo` (anteprima, non salva) | `ruolo.tributi.view` |
| `GET ""?codice_fiscale=&stato=`, `GET /{id}`, `GET /{id}/eventi` | `ruolo.tributi.view` |
| `POST ""`, `PUT /{id}`, `POST /{id}/conferma`, `POST /{id}/annulla` | `ruolo.tributi.manage_status` (annullare una confermata: anche `ruolo.tributi.admin`) |

Il test `test_pratiche_api.py` verifica che parametri e serie letti dal DB diano i
totali dell'app su tutti i 43 casi dell'oracolo.

## Import del registro dell'app

Quarta fase della tappa 1: `POST /ruolo/pratiche/import-registro`
(`ruolo.tributi.admin`, servizio `import_registro.py`) riceve i contenuti delle
`pratica_*.json`. Con `prova: true`, il valore predefinito, esegue tutto e poi
scarta ogni modifica: serve a leggere l'esito prima dell'import vero.

- Le pratiche entrano come `confermata` con `origine = registro_app`. Totale, rate,
  bollettino e importi delle righe restano quelli salvati nell'app, cioè quelli
  consegnati al contribuente; `parametri_id` resta vuoto. Il contenuto originale è
  in `atto_json`.
- Contribuente e avvisi si collegano a GAIA per codice fiscale e numero inCASS. Se
  più soggetti hanno lo stesso codice fiscale decide l'intestatario degli avvisi.
- Esiti: `importata`, `gia_presente` (stesso `legacy_id`), `doppione` (stesso
  contenuto di un'altra pratica importata, salvata due volte nell'app),
  `soggetto_mancante` e `soggetto_ambiguo` (non importate).
- `differenze` elenca le righe senza numero di avviso, con un avviso che GAIA non ha
  o di un altro soggetto, o con importi diversi: si importano lo stesso e la riga
  conserva i valori di entrambi. `totale_ricalcolato` è solo un confronto.

Prova dell'11/12/2026 sulle 29 pratiche reali, in un DB temporaneo con soggetti e
avvisi della copia locale (inCASS al 20/09/2026): 28 importate e 1 doppione; 88
righe su 104 collegate al loro avviso (5 sono AdE-R). Righe da rivedere: 10 con importi diversi (8
per un centesimo di arrotondamento, 2 per uno sgravio), 9 avvisi 2018-2022 assenti
dalla copia locale, 2 righe 2025 senza numero.

## Documenti da stampare

Quinta fase della tappa 1: `GET /ruolo/pratiche/{id}/documenti/{tipo}`
(`ruolo.tributi.view`) restituisce il PDF di `istanza` (rateizzazione), `ricevuta`
(consegna) o `riepilogo` (calcolo e piano rate). Testi e impaginazione sono quelli
dell'app dell'ufficio.

- I PDF si generano a richiesta con Chromium, come gli avvisi, e non si archiviano:
  l'originale è la copia firmata. Si stampano i dati salvati, senza ricalcolare. Una
  pratica confermata usa la fotografia di intestatario e richiedente in `atto_json`.
- Bozze e pratiche annullate portano la filigrana `BOZZA` o `ANNULLATA`.
- Le fasce delle rate si leggono dai parametri della pratica, non dal testo.
- `istanza.bollettino` (numero del bollettino) e `notifica` sulla riga (data e
  modalità) li scrive l'ufficio; i campi mancanti restano vuoti, da compilare a penna.
- La ricevuta segna «per conto di» anche quando il richiedente ha un codice fiscale
  diverso da quello del contribuente; l'app guardava solo la qualità dichiarata.
- Le pratiche importate dall'app non si ristampano (409): il registro ne conserva
  solo i totali e un ricalcolo darebbe importi diversi da quelli consegnati.

Codice: `documenti_dati.py` (dati), `documenti_modelli.py` (testi),
`documenti_layout.py` (impaginazione), `documenti_pdf.py` (stampa).

## Pagina «Pratiche e rateizzazioni»

Sesta fase della tappa 1: `/ruolo/pratiche`, visibile con `ruolo.tributi.view`.

- **Pratiche**: elenco con filtro per codice fiscale o partita IVA (completi) e
  stato. Il dettaglio mostra calcolo, avvisi e storico, scarica i tre PDF e, secondo
  i permessi, modifica, conferma (in due passaggi) e annulla con motivo.
- **Nuova pratica**: si sceglie il contribuente e gli avvisi arrivano da GAIA, già
  selezionati quelli con un residuo. Il calcolo lo fa sempre il backend, a ogni
  modifica. Una bozza che contiene avvisi non più attribuiti al contribuente lo
  segnala prima del salvataggio.
- **Parametri e import**: parametri in vigore ed Euribor; inserimento di un valore
  Euribor (`manage_status`); import di `parametri.json`, `euribor_3m.js` e delle
  `pratica_*.json` (`admin`). I file si leggono nel browser. L'import delle pratiche
  è proposto solo dopo una prova sugli stessi file.

**Pagamenti già riscossi**: il calcolo parte dall'intero carico. La pagina segnala il
riscosso di inCASS ma non lo sottrae. L'acconto è uno solo, con una data, e copre
prima il ruolo più vecchio: per attribuirlo a un altro avviso si toglie «Acconto su»
dagli altri. Bollettini 2525/2626 e AdE-R non ricevono acconto, come nell'app.

Codice: `frontend/src/components/ruolo/pratiche/` (`form.ts` converte fra ciò che
scrive l'operatore e l'API), `frontend/src/lib/ruolo-pratiche-api.ts`.
