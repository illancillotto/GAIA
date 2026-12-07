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

## Stato delle regole

| Regola | Fonte | Stato |
| --- | --- | --- |
| Formula proporzionale | Workbook 2024 | Verificata sui dati, manca l'atto |
| Valori degli indici 2024 | Workbook 2024 | Letti, manca l'atto |
| Criterio 12 o 15 per i centri abitati | Nessuna | Non verificabile |
| Arrotondamento e residuo | Nessuna | Scelta tecnica da confermare |
| Interessi, sanzioni, maggiorazioni | Nessuna | Non implementati |
| Importi minimi, esenzioni, scadenze | Nessuna | Non implementati |

Una regola diversa richiede una nuova versione del motore; i riparti salvati
conservano la versione con cui sono stati calcolati.
