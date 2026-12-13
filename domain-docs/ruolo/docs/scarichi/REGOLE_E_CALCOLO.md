# Regole e calcolo

## Formula (regola `proporzionale-1`)

```text
ponderata      = superficie × indice tipologia × indice bacino
importo dovuto = somma da ripartire × ponderata del contribuente ÷ ponderata totale
```

Origine: formule del workbook 2024, uniformi su tutte le 1.763 righe.

## Precisione

- Calcolo in `Decimal` a 50 cifre; nessun coefficiente arrotondato o salvato come costante.
- Arrotondamento al centesimo (metà per eccesso) una sola volta, sul totale per CF/P.IVA.
- Il residuo tra somma e importi arrotondati è mostrato e non viene distribuito.
- Le quote per riga negli allegati sono indicative.

Con i dati 2024 il totale arrotondato è 767.666,67 €: 0,03 € più della somma.
L'arrotondamento per CF è una scelta tecnica, non una regola trovata in un atto.

## Confronto con il regolamento

Regolamento approvato con D.C.D. 4 del 26/03/2024. Pagine secondo la numerazione
stampata. Effetti calcolati sul riparto 2024 (767.666,64 €): euro che passerebbero
da alcuni contribuenti ad altri, a somma totale invariata.

La formula coincide (pagg. 61 e 66). L'«indice tipologia» del file contiene già
permeabilità locale, indice economico e maggiorazione per acque di processo.

| Tipologia | Regolamento | File 2024 |
| --- | ---: | ---: |
| Area agricola | 1 | 1 |
| Centro abitato, classe 1 (Oristano) | 15 | 15, con eccezioni |
| Centro abitato, classi 2 e 3 | 12 | 12, con eccezioni |
| Strade e ferrovie | 10 | 10 |
| Zona industriale edificata | 24 | 24 |
| Area commerciale edificata (art. 5, c. 6, lett. p) | 12 | 24 |
| Zona industriale non edificata | 3 in tabella 15 | 3 |
| Area aeroportuale | 6 | 6 |
| Area di servizio | 12 | 12 |
| Depuratori | 315 | 315 |
| Attività zootecnica | 12 | Nessuna superficie |

### Differenze nel file 2024

| Differenza | Effetto |
| --- | ---: |
| Aree commerciali senza lo sconto della lett. p: 13 superfici solo commerciali, 53 contando le miste | da 1.905 a 20.597 € |
| Frazioni e borgate di Oristano a 12: il regolamento parla del «comune capoluogo» senza distinguerle | 5.096 € |
| 255 superfici ANAS ripetute identiche come area agricola: caso non previsto dal regolamento | 1.847 € |
| Bacino b35 a 1,563 invece di 1,25 | 143 € |
| Due superfici di Santa Giusta a 15 invece di 12 | 117 € |
| Indice 1,563 invece di 1,5625 | 3 € |

### Incongruenze interne al regolamento

- **Densità del reticolo:** in 11 bacini (b06, b08, b13, b14, b15, b27, b28, b29, b30,
  b34, b37) il coefficiente di tabella 7 (pag. 43) diverge da quello di tabella 11
  (pag. 46), usato nelle matrici finali e nel file. La tabella 7 rispetta le soglie
  di tabella 6, la 11 no. Effetto: 37.461 €.
- **Zona industriale non edificata:** gli indici di pagg. 47 e 58 danno 1,5, le
  matrici di pagg. 62 e 63 riportano 3. Effetto: 1.983 €.

GAIA non corregge nulla da sola: decide l'ufficio.

## Stato delle regole

| Regola | Fonte | Stato |
| --- | --- | --- |
| Formula proporzionale | Regolamento, pagg. 61 e 66 | Confermata |
| Indici | Regolamento, tabella 15 | Confermati, salvo le differenze sopra |
| Centri abitati 12 o 15 | Regolamento, pagg. 53-54 e 59 | Classe del Comune; frazioni da chiarire |
| Somma da ripartire, esercizio chiuso | Art. 5, c. 6, lett. d; pag. 12 | Costi di rete e idrovore meno tutti i contributi, anche successivi al rendiconto |
| Somma da ripartire, esercizio aperto | Art. 5, c. 6, lett. e-f | Da bilancio di previsione, con conguaglio successivo: conguaglio non implementato |
| Annualità pregresse | Art. 5, c. 5 | Entro cinque anni: decorrenza a cura dell'ufficio legale |
| Approvazione del riparto | Art. 5, c. 6, lett. g | Delibera del CdA prima delle lettere |
| Istanza in autotutela | Art. 5, c. 6, lett. h | 30 giorni, risposta entro altri 30 |
| Scarico parziale nei canali consortili | Art. 5, c. 6, lett. r | Superficie ridotta in proporzione, già a monte di GAIA |
| Arrotondamento e residuo | Non trattati | Scelta tecnica da confermare |
| Annualità a soli privati (2021) | Indicazione dell'ufficio, 2026-12-09 | Quota calcolata su tutti, richiesta ai soli privati; atto di riferimento da registrare |
| Comune, altro ente o privato | Decisione dell'operatore per soggetto | Sceglie il testo dell'avviso e, negli anni a soli privati, chi paga; GAIA propone dal nome, nessuna regola automatica |
| Scadenza di pagamento, rate, minimi, interessi | Non trattati | Non implementati |

Una regola diversa richiede una nuova versione del motore; i riparti salvati
conservano la versione con cui sono stati calcolati.
