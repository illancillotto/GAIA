# Stato dell'implementazione

Aggiornato al 2026-12-07. Branch `feat/scarichi-riparto-avvisi`.

| Wave | Stato | Note |
| --- | --- | --- |
| 0 Analisi | Parziale | Manca il confronto tra 112 PDF ed Excel; ZIP ANAS non letto |
| 1 Progettazione | Completata | Documenti in questa cartella |
| 2 Fondazioni | Completata | Tabelle, permessi, audit, importazione |
| 3 Motore | Completata | 2024 riconciliato, 58 contribuenti su 58 |
| 4 Multiannualità | Completata | Copia, calcolo multiplo, posizioni |
| 5 Frontend | Completata | `/ruolo/scarichi` |
| 6 Avvisi | Completata come software | Testi e autorizzazioni a carico degli uffici |
| 7 GIS, MCP, integrazioni | Parziale | MCP in lettura; GIS assente per mancanza di geometrie; nessun invio PEC o protocollo |
| 8 Validazione | Parziale | Test automatici e prova locale; manca la validazione degli uffici |

## Per riprendere

1. Ottenere le risposte in [QUESTIONI_APERTE.md](QUESTIONI_APERTE.md).
2. Confrontare i PDF «Dettaglio aree» con le superfici importate.
3. Con gli shapefile, collegare le superfici al modulo GIS tramite `lineage_id`.
4. Se servono molti importi già richiesti, aggiungere il caricamento da file: oggi si inseriscono uno per uno.
