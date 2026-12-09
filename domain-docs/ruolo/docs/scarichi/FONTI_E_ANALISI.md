# Fonti e analisi del procedimento

## Fonti esaminate

Originali fuori dal repository, nella cartella locale `runtime-data/scarichi-fonti/`.

| Fonte | Esito |
| --- | --- |
| Workbook `Totale riparto 2024` (SHA-256 `2a2610f8…b27bf`) | Letto per intero: valori e formule |
| Cartella Drive «Riparto scarichi CBO»: 114 file (1 xlsx, 1 zip, 112 PDF) | Inventario completo. Letti i 56 PDF di dettaglio |
| PDF «Dettaglio aree» | 56 su 56 coincidono con il workbook. Senza importi; 2 contribuenti non hanno il PDF |
| Tavole QGIS in PDF | 56 immagini senza testo estraibile, non confrontate |
| ZIP di dettaglio ANAS (78 MB) | Non letto: oltre il limite del connettore |
| Rendiconti di gestione 2022, 2023, 2024 | Letta la voce «Gestione manutenzione opere di bonifica» |
| Registri di protocollo 2025 e 2026 | Letti gli oggetti, non i testi |
| Regolamento scarichi, D.C.D. 4/2024 (74 pagine) | Letto: confronto in [REGOLE_E_CALCOLO.md](REGOLE_E_CALCOLO.md) |
| Due avvisi di accertamento 2020-2023 in PDF, novembre 2025 | Letti per intero. Senza numero di protocollo |

Non trovati: gli altri atti elencati sotto, elenco completo
degli avvisi emessi, prove di notifica.

## Avvisi 2020-2023

Atti citati dai due avvisi. Letto solo il primo:

| Atto | Oggetto |
| --- | --- |
| Consiglio dei Delegati n. 4 del 26/03/2024 | Regolamento attuativo dell'art. 11 L.R. 6/2008 |
| CdA n. 109 del 05/09/2025 | Avvio della riscossione 2020-2023 |
| Determina n. 373 RG 750 del 17/10/2025 | Importi per anno, al netto dei contributi regionali |
| CdA n. 143 del 14/11/2025 | Piano di riparto |

Dagli oggetti del protocollo:

- tra il 25/11 e il 01/12/2025, 30 avvisi di accertamento 2020-2023;
- il 10 e 11/12/2025, 22 avvisi per il 2023 con sospensione di 2020, 2021 e 2022.

La stampa locale dell'11/11/2026 riferisce un contributo regionale di 2 milioni,
che riduce dell'83,25% gli importi 2020-2023 di 22 Comuni. L'atto non è stato trovato.

Gli avvisi chiedono l'importo al netto dei contributi regionali: il saldo del
rendiconto non è quindi la somma ripartita. Il rapporto tra i due avvisi è
costante nei quattro anni, ma non coincide con quello delle superfici 2024:
**le superfici 2024 non si possono copiare agli anni precedenti senza verifica**.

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
| Consorzio industriale: 236.834 mq nei recapiti, 215.201 nel riparto, 236.944 nell'avviso 2020-2023 | L'importo 2024 usa 215.201 | Segnalato, vale il riparto |
| 3 righe ripetute in eccesso (due gruppi) | Possibile doppio conteggio | Segnalato, nessuna eliminazione |
| «Centro Abitato» con indice 12 e 15 | Dipende dalla classe del Comune | Due tipologie distinte |
| Superfici ANAS presenti due volte, come strada (indice 10) e area agricola (indice 1) | Possibile doppio conteggio | Da chiarire, nessuna eliminazione |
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
saldo sia la base per il 2022 e il 2023 è smentito dagli avvisi, che sottraggono
altri contributi. GAIA non precompila questi importi.
