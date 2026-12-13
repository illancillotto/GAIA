# Validazione

## Riconciliazione 2024

Eseguita in locale su PostgreSQL usa e getta, con il workbook originale.

| Controllo | Excel | GAIA |
| --- | ---: | ---: |
| Superfici | 1.763 | 1.763 |
| Contribuenti per CF | 58 | 58 |
| Superficie ponderata | 885.556.415,918 | 885.556.415,918 |
| Somma da ripartire | 767.666,64 € | 767.666,64 € |
| Totale arrotondato per CF | 767.666,67 € | 767.666,67 € |
| Differenze per contribuente | | 0 |

Tempi: lettura 0,9 s, conferma 0,5 s, calcolo 0,1 s, PDF con 510 superfici 8 s.

Questo prova che il calcolo riproduce il foglio. Non prova che indici, somma e
obbligati siano corretti, né valida il procedimento amministrativo.

## Test automatici

Dati inventati, su SQLite e PostgreSQL: motore, importazione, rollback, copia nei
due sensi, revisioni, anni chiusi, permessi, avvisi, duplicati, concorrenza sulla
bozza, corrispondenza tra migrazione e modelli. Frontend: pagina, API, sola lettura, errori.

Prova guidata nel browser, con dati inventati: importazione, verifica, calcolo,
approvazione, tre bozze e un avviso definitivo.

Test end-to-end `frontend/tests/e2e/ruolo-scarichi.spec.ts`: percorso principale,
sola consultazione, errori e schermo da 390 px, con API simulate.

Confronto locale tra i 56 PDF di dettaglio e l'Excel: nessuna differenza di superficie.

Non eseguito: carico con molti utenti. La catena Alembic completa non
parte da un database vuoto per un errore estraneo su `org_unit`: la nuova
migrazione è provata da sola, su SQLite e PostgreSQL.

## Sicurezza e dati personali

- Permessi controllati dal backend a ogni richiesta.
- File originali e PDF nel database; risposte `no-store`. Nessun dato reale nel repository.
- CSV protetti dalle formule; testi nel PDF sottoposti a escape.
- Il contenuto dei file è trattato come dato, mai come istruzione.
- L'audit conserva i valori modificati, inclusi i recapiti: va considerato nei tempi di conservazione.

## Tracciabilità

| Requisito | Codice | Test |
| --- | --- | --- |
| Multiannualità | `years.py` | `test_years_are_copied_both_ways…` |
| Motore deterministico | `engine.py` | `test_allocation_is_proportional…` |
| Importazione senza perdite | `workbook.py`, `imports.py` | `test_workbook_reports_each_unusable_row` |
| Riparti immutabili | `runs.py` | `test_revision_supersedes…` |
| Errori isolati per anno | `scarichi_routes.py` | `test_import_calculation_and_approval_flow` |
| Nessun avviso doppio | `notices.py` | `test_notice_lifecycle…`, `test_concurrent_draft…` |
| Sospensioni e richieste precedenti | `notices.py` | `test_holds_previous_requests…` |
| MCP in sola lettura | `wiki/mcps/live/catalog.py` | `test_wiki_mcp_live.py` |

## Prontezza al rilascio

Pronto per una prova interna con dati 2024. Non pronto per emettere avvisi:
mancano le risposte in [QUESTIONI_APERTE.md](QUESTIONI_APERTE.md).
