# Recupero degli avvisi dagli export Excel di inCASS

Serve quando il portale Capacitas non è disponibile. Confronta gli ultimi export
«Ricerca avvisi» e «Avvisi Minuta» con GAIA e propone tre tipi di modifica:

- **aggiornamento**: importi, stato e data di pagamento di un avviso già presente;
- **nuovo**: avviso assente in GAIA, con anagrafica certa; per i ruoli ordinari crea anche
  l'avviso di ruolo, se manca;
- **ripartizione**: 0648, 0668 e 0985 di un avviso che non ne ha nessuno, solo se la somma
  coincide con il totale (tolleranza 0,05 euro).

Codice in `backend/app/modules/ruolo/recupero_incass/`, comando in
`backend/scripts/recupero_incass_excel.py`.

## Regole

- In inCASS riscosso e sgravio sono negativi.
- L'export non contiene lo stato: si ricava dagli importi. «Pagamento tardivo» e
  «registrato post-chiusura» non sono ricavabili; per questo lo stato da solo non genera
  un aggiornamento, ma un avviso aggiornato può perdere quella distinzione.
- Se l'incasso complessivo di un contribuente cala oltre 0,05 euro, tutte le modifiche ai
  suoi avvisi restano **sospese**: l'incasso potrebbe essere su un avviso non importabile.
- Le anagrafiche da revisionare sono escluse, salvo `--includi-da-revisionare`.
- Sono elencati e mai importati: avvisi ripetuti, righe spezzate da un a capo, codici
  fiscali mancanti, diversi o assenti in GAIA, avvisi aggiornati dopo l'export.
- Gli avvisi presenti solo in GAIA sono segnalati e non vengono toccati.
- `synced_at` prende l'orario della fotografia, non quello del recupero; `raw_row_json`
  riporta `recupero_excel` per riconoscere gli avvisi recuperati.

## Comandi

Prova a vuoto, da eseguire con il database in sola lettura
(`PGOPTIONS='-c default_transaction_read_only=on'`):

```bash
python scripts/recupero_incass_excel.py --cartella CARTELLA \
  --fotografia 2026-12-10T17:34:00+00:00 --report prova.xlsx
```

Il comando stampa l'impronta del piano. La scrittura, da autorizzare dopo aver letto
l'elenco, ripete gli stessi argomenti e aggiunge `--applica IMPRONTA --copia copia.json`.
Se nel frattempo i dati sono cambiati l'impronta non coincide e non viene scritto nulla.
`--ripristina copia.json` annulla il recupero, tranne se un avviso è stato modificato dopo.

Elenco e copia contengono dati personali: vanno tenuti fuori dal repository.
