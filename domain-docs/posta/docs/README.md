# GAIA Posta

Copia in GAIA delle caselle PEC ed email del Consorzio, con ricerca, ricevute,
esportazione e cestino. Pagina `/posta`, gestione caselle `/posta/caselle`
(solo super admin), API `/posta` (dal browser `/api/posta`).

E una copia di sicurezza consultabile. Non e conservazione a norma e non
sostituisce quella del gestore PEC o del protocollo.

## Garanzie

1. **La casella di posta non cambia mai.** Il client IMAP (`imap.py`) lascia
   uscire solo comandi di lettura da un elenco chiuso (`EXAMINE`, `SEARCH`,
   `FETCH` con `BODY.PEEK`). `STORE`, `COPY`, `MOVE`, `EXPUNGE`, `APPEND`,
   `DELETE` e `SELECT` sono rifiutati prima di raggiungere il server. I messaggi
   non diventano nemmeno «letti».
2. **Eliminare da GAIA richiede un permesso a parte**, diverso dalla
   consultazione, e un motivo. Il messaggio resta 30 giorni nel cestino e si puo
   ripristinare; poi il worker cancella file, testo e allegati indicizzati.
   Restano solo impronta, data e autore dell'eliminazione, cosi il messaggio non
   viene riscaricato.
3. **L'originale e integro.** Ogni `.eml` e conservato byte per byte; SHA-256
   ricalcolato a ogni lettura, un file alterato o mancante viene segnalato.
4. **Ogni apertura, scaricamento, esportazione ed eliminazione e registrata**
   (`posta_events`), visibile ai super admin dal messaggio.

## Accessi

| Chi | Cosa vede | Elimina |
| --- | --- | --- |
| Super admin con modulo Posta | tutte le caselle, gestione, cronologia | si |
| Persona assegnata | solo le caselle assegnate | solo con «Può anche eliminare» |
| Altri | nulla: 403 senza modulo, 404 per messaggi di caselle altrui | no |

Assegnare una persona da «Caselle e accessi» abilita anche il modulo `posta`.
Il ruolo CED non puo delegare questo modulo.

## Copia

`python -m app.modules.posta.worker` (servizio `posta-worker`), un passaggio ogni
5 minuti per casella. Stati: `misura` -> `da_confermare` -> `attiva`; `pausa`;
`bloccata` dopo 3 accessi rifiutati, per non far bloccare la casella dal gestore.

- Nuovi messaggi: sempre, dal piu vecchio (`high_uid`).
- Storico: dal piu recente all'indietro (`low_uid`), solo dopo la conferma del
  super admin e nelle ore `POSTA_BACKFILL_HOURS` (default 19-7), 300 messaggi per
  cartella e passaggio.
- Spam e bozze non si copiano; il cestino della casella si.
- Messaggi oltre 200 MB o rifiutati dal server compaiono in «messaggi non copiati».

Per una PEC si indicizza il messaggio contenuto nella busta; le ricevute sono
collegate al messaggio a cui si riferiscono e nascoste nei risultati normali.

## Ricerca

Un solo campo cerca in oggetto, testo, indirizzi, nomi degli allegati e testo dei
PDF, senza distinguere maiuscole e accenti; le virgolette cercano la frase. Gli
altri filtri sono facoltativi. Indice trigram PostgreSQL su `search_text`.

Non si cerca dentro i file firmati `.p7m`, le scansioni e gli altri formati: si
trovano dal nome e si scaricano.

I contenuti ricevuti non vengono mai eseguiti: gli allegati sono sempre
scaricamenti e la versione grafica sta in un riquadro senza script, senza rete e
senza collegamenti attivi.

## Dati e copie di sicurezza

- Database: 7 tabelle `posta_*`, migration `20261217_1500`.
- File: `POSTA_ARCHIVE_PATH` (`/data/posta`, volume `posta-data`), compressi.
  Non sono compresi nel dump PostgreSQL: li copia ogni sera alle 19:00
  `scripts/move-gaia-backups-to-nas.sh` in `backup/posta` sul NAS QTS, un tar
  con i soli file nuovi. Ripristino: dump PostgreSQL, poi tutti i `posta-*.tar`
  estratti in `/data/posta`. I messaggi eliminati per sempre da GAIA restano nei
  tar gia scritti.
- La copia si ferma se restano meno di `POSTA_MIN_FREE_GB` (20) liberi.
- Password delle caselle cifrate con `CREDENTIAL_MASTER_KEY`, mai restituite.

## Altre fonti: HyperSIC

Ricerca, permessi, registro, cestino ed esportazione non dipendono da IMAP e
valgono anche per le note di protocollo HyperSIC: un archivio HyperSIC sarebbe una
casella con `kind` proprio e, in piu, numero e data di protocollo. Cambia il solo
prelievo (`imap.py`, `sync.py`), che resta separato. Non ci sono tabelle o codice
HyperSIC: la fonte non espone IMAP e la sezione Protocollo non e ancora stata
rilevata (repository `hypersic-pp-cli`). Prima serve sapere quali note, con quali
campi e allegati, e con quale esportazione autorizzata si leggono.

## Rilascio

Non ancora in produzione. Servono: migration, immagine backend, frontend,
servizio `posta-worker` e volume condiviso con il backend, copia della cartella sul
NAS, poi prova con le due caselle Tributi.

## Verifiche

- `backend/tests/posta`: 100% righe e rami; `POSTA_TEST_POSTGRES_URL` (solo un
  database isolato di nome `posta_test`) abilita migration e indice reali.
- `frontend/tests/unit/posta.test.tsx`, `frontend/tests/e2e/posta.spec.ts`.
- 2026-12-17: copia completa da un server Dovecot 2.4.5 reale in container;
  conteggi, non letti, UID e contrassegni identici prima e dopo.
