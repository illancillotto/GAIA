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

Ancora da collegare: la lettura di `tasso_regole_gaia` dalle `RuoloTributiCalculationPolicy`
avverrà con i parametri versionati (fase successiva).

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
