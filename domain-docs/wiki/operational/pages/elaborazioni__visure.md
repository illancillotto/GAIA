# Workspace SISTER / Visure

## Scopo

La pagina canonica `/elaborazioni/sister` riunisce operativita delle visure e stato del portale SISTER senza mescolare i due flussi.
La vista `Operativita visure` consente consultazione stato visure, esiti, scarti, retry e artefatti prodotti.
In `Scelta del flusso` l'ordine delle modalità è `AutoSync a ruolo`, `Batch recenti`, `Import batch`, `Visura singola`.
La pagina si apre su `AutoSync a ruolo`.
La vista `Stato portale`, raggiungibile anche con `/elaborazioni/sister?view=health`, mostra disponibilita, alert, tempi per fase, pool credenziali ed eventi tecnici sanitizzati. E visibile agli admin e agli utenti con accesso al modulo Catasto.

Le route `/elaborazioni/visure` e `/elaborazioni/autosync` reindirizzano alla vista operativa; `/elaborazioni/portal-health` reindirizza alla vista stato portale.

## Navigazione dettaglio

L'azione `Apri` nella tabella dei batch recenti apre il dettaglio batch in modale workspace, senza uscire da `/elaborazioni/sister`.
La modale mantiene il contesto operativo della pagina e offre comunque il fallback `Apri pagina` per aprire il dettaglio completo in una nuova tab.

## Cosa puo fare l'operatore

- leggere stato di una visura singola o batch
- interpretare esiti e scarti
- capire se serve retry o intervento
- trovare artefatti generati dal job
- aprire il dettaglio batch in modale restando nella pagina visure

## Consultare una visura dalla scheda Catasto

Apri la [scheda della particella](catasto__particelle.md) e seleziona **Apri visura PDF**. L'azione compare quando l'archivio dell'utente contiene una visura per immobile del Catasto Terreni corrispondente alla particella. La scheda mostra la data di archiviazione del PDF disponibile più recente. Dal visualizzatore è possibile scaricarlo.

## Dati utili

- ID visura o batch
- stato job (in corso, errore, completato)
- tipo visura

## CAPTCHA SISTER via Agent

Il worker visure puo risolvere i CAPTCHA SISTER tramite Cursor Agent in modalita headless.
La configurazione runtime e server-specifica:

- `CAPTCHA_AGENT_HOME`: home host montata nel container, es. `/home/ced` su server CED.
- `CAPTCHA_LLM_AGENT_CMD`: binario Agent montato, es. `/home/ced/.local/bin/agent`.
- `CAPTCHA_LLM_AGENT_MODEL`: default `auto`.
- `CAPTCHA_LLM_AGENT_OUTPUT_FORMAT`: default `text`.
- `CURSOR_AUTH_TOKEN_FILE`: file auth Cursor montato read-only; il worker ne legge il token senza stamparlo.

Il flusso operativo e: il worker salva l'immagine CAPTCHA, chiama Agent con prompt a risposta secca,
normalizza il token alfanumerico e lo invia a SISTER. Se Agent restituisce testo non valido o SISTER rifiuta
la soluzione, il worker ricarica il CAPTCHA entro il numero di tentativi configurato prima del fallback manuale.

Durante troubleshooting non stampare mai token Cursor, password SISTER o connection string; verificare solo
stato batch/richieste e log sanitizzati.

## Prossimi passi

Indica ID visura o stato che cerchi e ti spiego come leggere esito e prossimi passi operativi.
