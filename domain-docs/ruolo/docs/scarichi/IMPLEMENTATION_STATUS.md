# Stato dell'implementazione

Aggiornato al 2026-12-17. Branch `feat/scarichi-invii` (riparto in produzione dal 2026-12-07).

| Wave | Stato | Note |
| --- | --- | --- |
| 0 Analisi | Parziale | 56 PDF di dettaglio confrontati; regolamento letto; ZIP ANAS non letto |
| 1 Progettazione | Completata | Documenti in questa cartella |
| 2 Fondazioni | Completata | Tabelle, permessi, audit, importazione |
| 3 Motore | Completata | 2024 riconciliato, 58 contribuenti su 58 |
| 4 Multiannualità | Completata | Copia, calcolo multiplo, posizioni |
| 5 Frontend | Completata | `/ruolo/scarichi`; dashboard del riparto 2021-2026 con annualità a soli privati (branch `feat/scarichi-dashboard-riparto`); pagina che si apre sulle pratiche, divise in da inviare e inviate (branch `feat/scarichi-pratiche`) |
| 6 Avvisi | Completata come software | Testi distinti per Comuni, altri enti e privati (branch `feat/scarichi-testi-per-categoria`); bozze di più anni con anteprima dalla procedura guidata «Prepara nuovi avvisi»; testi e autorizzazioni a carico degli uffici |
| 7 GIS, MCP, integrazioni | Parziale | MCP in lettura; GIS assente per mancanza di geometrie |
| 9 Invii | Completata come software | Allegati, anagrafica, Registro avvisi, PEC/email, raccomandate anche al secondo indirizzo del contribuente: vedi [INVII.md](INVII.md). PEC con l'avviso e un solo ZIP degli altri file, ZIP scaricabile di un avviso o di tutti con gli stessi file della PEC, anteprima PEC e PEC di prova verso indirizzi autorizzati (spente per default; collaudo manuale guidato descritto, non eseguito). PEC aggiuntive per contribuente (fino a 3, messaggi separati, stato a parte) e PEC con raccomandata per lo stesso avviso (correzione del trigger, migrazione `20261214_1100`), branch `feat/scarichi-pec-aggiuntive`. Intestazione delle bozze a erede, coobbligato o nuovo intestatario (migrazione `20261214_1600`, modello `scarichi-5`), branch `feat/scarichi-intestazione-bozza`. Copie per destinatario degli avvisi definitivi con ritiro dell'originale (migrazione `20261214_1700`), branch `feat/scarichi-copie-destinatario`. Nessun invio reale eseguito |
| 8 Validazione | Parziale | Test automatici e prova locale; manca la validazione degli uffici |

## Per riprendere

1. Ottenere le risposte in [QUESTIONI_APERTE.md](QUESTIONI_APERTE.md).
2. Applicare le decisioni sulle differenze elencate in [REGOLE_E_CALCOLO.md](REGOLE_E_CALCOLO.md).
3. Con gli shapefile, collegare le superfici al modulo GIS tramite `lineage_id`.
4. Con l'atto regionale, decidere come rappresentare le riduzioni per contribuente: oggi GAIA non le gestisce.
