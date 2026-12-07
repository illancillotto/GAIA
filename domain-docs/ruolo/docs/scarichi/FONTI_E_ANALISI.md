# Fonti e analisi del procedimento

## Fonti esaminate

Originali fuori dal repository, nella cartella locale `runtime-data/scarichi-fonti/`.

| Fonte | Esito |
| --- | --- |
| Workbook `Totale riparto 2024` (SHA-256 `2a2610f8…b27bf`) | Letto per intero: valori e formule |
| Cartella Drive «Riparto scarichi CBO»: 114 file (1 xlsx, 1 zip, 112 PDF) | Inventario completo. Aperti 4 PDF su 112 |
| PDF «Dettaglio aree» | Elenco delle superfici per soggetto, senza importi |
| Tavole QGIS in PDF | Immagini: nessun dato estraibile nei due campioni aperti |
| ZIP di dettaglio ANAS (78 MB) | Non letto: oltre il limite del connettore |
| Rendiconti di gestione 2022, 2023, 2024 | Letta la voce «Gestione manutenzione opere di bonifica» |
| Registro di protocollo 2026 | Letti gli oggetti, non i testi |

Non trovati: regolamento scarichi, atti di approvazione di indici e riparto,
avvisi già emessi, modello di avviso approvato.

## Procedimento ricostruito

1. Le superfici vengono individuate su QGIS e attribuite a un soggetto.
2. Il foglio `riparto` assegna a ogni riga l'indice di tipologia e di bacino.
3. La somma dell'anno è ripartita in proporzione alla superficie ponderata.
4. Il foglio indirizzi totalizza per soggetto e riporta i recapiti.

## Anomalie del file 2024

| Anomalia | Effetto | Trattamento in GAIA |
| --- | --- | --- |
| 89 righe con competenza `#ERROR!` (collegamento a un file esterno mancante) | Nome illeggibile, CF presente | Nome preso dai recapiti tramite CF |
| Stesso CF con due grafie del nome | Totale diviso in due | Raggruppamento per CF |
| Una superficie intestata a un ministero, recapito a un suo istituto con altro CF | Obbligato incerto | Segnalato, nessuna unione |
| Consorzio industriale: 236.834 mq nei recapiti, 215.201 nel riparto | Importo uguale | Segnalato, vale il riparto |
| 3 righe ripetute in eccesso (due gruppi) | Possibile doppio conteggio | Segnalato, nessuna eliminazione |
| «Centro Abitato» con indice 12 e 15 | Criterio ignoto | Due tipologie distinte |
| Bacino «Binari» | Codice anomalo | Segnalato |
| 1.015 superfici senza scarico indicato | Tracciabilità ridotta | Segnalato |

## Dati disponibili per anno

| Anno | Superfici e indici | Saldo manutenzione bonifica nel rendiconto | Avvisi |
| --- | --- | ---: | --- |
| Fino al 2021 | Assenti | Non esaminato | Il protocollo cita accertamenti 2020-2023 |
| 2022 | Assenti | 1.610.199,72 € | Come sopra |
| 2023 | Assenti | 992.998,55 € | Come sopra |
| 2024 | Workbook completo | 767.666,64 € | Nessuno trovato |
| Dal 2025 | Assenti | Non esaminato | Nessuno trovato |

Nel 2024 il saldo del rendiconto coincide con la somma ripartita. Che lo stesso
saldo sia la base anche per gli altri anni è **un'ipotesi da confermare**: GAIA
non precompila questi importi.
