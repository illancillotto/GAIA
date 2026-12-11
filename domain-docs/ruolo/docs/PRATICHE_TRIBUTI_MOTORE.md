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

## Pratiche salvate e ricalcolo

Ricalcolando oggi le 29 pratiche del registro con i parametri e l'Euribor attuali,
13 danno il totale salvato e 16 no: differenze da 1 centesimo a circa 8 €, una di
3,46 € su circa 106 €. Il motore JS dà gli stessi valori del motore GAIA, quindi
sono cambiati parametri o serie Euribor dopo il salvataggio.

Conseguenza per l'import (decisione 3): le pratiche esistenti si importano con i
totali e il bollettino salvati, congelati; il ricalcolo con i parametri correnti
resta un confronto separato e non sovrascrive l'originale.

## Parametri versionati ed Euribor 3M

Seconda fase della tappa 1. Tabelle (migrazione `20261211_1000`):

- `ruolo_pratiche_parametri`: una riga per versione, valida da `valido_dal` fino
  alla successiva. Il contenuto (`config`) è quello di `ParametriConfig` in
  `pratiche/schemas.py`: spread, base, spese e spread delle rate, tolleranza
  Euribor, fasce e, per ruolo, scadenza, Euribor salvato, maggiorazione e
  interessi. Le versioni non si modificano: una correzione è una nuova versione,
  così ogni pratica si potrà ricalcolare con i parametri con cui è nata.
- `ruolo_pratiche_euribor_3m`: un valore per data (frazione, 6 decimali) con la
  fonte. Si inserisce o corregge a mano, come nell'app.

Servizi: `parametri_store.py` (versioni, versione in vigore a una data, tassi
«regole GAIA» per ruolo, conversione per il motore con `parametri_motore`) ed
`euribor_store.py` (serie, valore a mano, import).

API sotto `/ruolo/pratiche`, permessi esistenti del Ruolo:

| Metodo e percorso | Permesso |
|---|---|
| `GET /parametri`, `GET /parametri/vigenti?data=` | `ruolo.tributi.view` |
| `POST /parametri`, `POST /parametri/import-legacy` | `ruolo.tributi.admin` |
| `GET /euribor-3m` | `ruolo.tributi.view` |
| `PUT /euribor-3m/{data}` | `ruolo.tributi.manage_status` |
| `DELETE /euribor-3m/{data}`, `POST /euribor-3m/import-legacy` | `ruolo.tributi.admin` |

`/parametri/vigenti` restituisce anche il tasso «regole GAIA» di ogni ruolo
(Euribor 6M + delibera della regola attiva per quell'anno, in frazione).

Avvio: si importano una volta `parametri.json` del registro dell'app
(`config`, con la data da cui vale) e il contenuto di `euribor_3m.js` (lista
`serie`). L'import Euribor scarta i punti senza data o valore numerico o fuori
intervallo, a parità di data tiene l'ultimo e lascia invariati i valori già
uguali, fonte compresa. Il test `test_parametri_api.py` verifica che parametri e
serie letti dal DB diano al motore gli stessi totali dell'oracolo.

Aperto: l'aggiornamento automatico della serie. La BCE pubblica per l'Euribor 3M
solo la media mensile; i valori giornalieri dell'app vengono da euribor-rates.eu
e si aggiornano a mano. Da chiarire con il collega come li aggiorna oggi (punto A3).

## Pratiche salvate

Terza fase della tappa 1. Tabelle (migrazione `20261211_1400`):

- `ruolo_pratiche`: contribuente (codice fiscale, intestatario, collegamento
  facoltativo all'anagrafica), input completo del calcolo e dati dell'istanza
  (`input_json`), risultato del motore così come mostrato (`risultato_json`),
  totale, rate e totale rateizzato, versione dei parametri usata, stato e
  `versione` per le modifiche concorrenti. `origine` distingue le pratiche nate in
  GAIA da quelle importate dal registro dell'app (`legacy_id`, fase di import).
- `ruolo_pratiche_eventi`: storico (creata, modificata, confermata, annullata) con
  utente, versione della pratica prodotta e dettaglio (totale prima e dopo,
  motivo dell'annullamento). L'ordine è dato dalla versione.

Stati: `bozza` → `confermata` → `annullata`; una bozza si può anche annullare
direttamente. Regole (`pratiche_store.py`):

- ogni scrittura porta la `versione` letta dal client; se un altro utente ha
  salvato nel frattempo la richiesta è rifiutata (409) invece di sovrascrivere;
- si modifica e si conferma solo una bozza; modificarla ricalcola con i parametri
  in vigore alla data di calcolo e la serie Euribor attuale;
- la conferma ricalcola: se il totale non coincide più con quello salvato
  (parametri o Euribor cambiati) è rifiutata e chiede di ricalcolare la pratica,
  così non si conferma mai un importo diverso da quello visto;
- annullare una pratica confermata richiede `ruolo.tributi.admin`; è sempre
  obbligatorio il motivo.

API sotto `/ruolo/pratiche`:

| Metodo e percorso | Permesso |
|---|---|
| `POST /calcolo` (anteprima, non salva) | `ruolo.tributi.view` |
| `GET ""?codice_fiscale=&stato=`, `GET /{id}`, `GET /{id}/eventi` | `ruolo.tributi.view` |
| `POST ""`, `PUT /{id}`, `POST /{id}/conferma`, `POST /{id}/annulla` | `ruolo.tributi.manage_status` (annullare una confermata: anche `ruolo.tributi.admin`) |

Il test `test_pratiche_api.py` passa tutti i 43 casi dell'oracolo da
`POST /calcolo` con parametri e serie caricati dal DB e ritrova i totali dell'app.
