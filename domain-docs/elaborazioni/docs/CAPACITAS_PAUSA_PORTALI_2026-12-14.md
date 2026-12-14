# Capacitas: pausa dei singoli portali (14 dicembre 2026)

## Perché

Dall'11 dicembre 2026 inCASS è spento per l'attacco all'infrastruttura
Capacitas, mentre inVOLTURE va recuperato (domande irrigue). La credenziale
Capacitas è una sola (id=1): riattivarla per inVOLTURE rimette in moto anche i
job inCASS in attesa. Questi fallirebbero sul portale spento, la credenziale si
disattiverebbe di nuovo dopo 5 errori, e il freno condiviso delle richieste
(`request-policy.json`, unico per tutti i portali) rallenterebbe anche inVOLTURE.

## Interruttore

`CAPACITAS_PAUSED_APPS` elenca i portali in pausa, separati da virgola. Accetta
chiavi e alias del registro (`incass`/`cass`, `inbollettini`/`bollettini`,
`involture`/`visure`). Un nome sconosciuto fa fallire il controllo invece di
essere ignorato. Vuoto (default) significa nessuna pausa.

Effetti per un portale in pausa:

- `CapacitasSessionManager.activate_app` rifiuta il portale prima di qualsiasi
  richiesta, con `CapacitasAppPausedError` («Portale Capacitas in pausa: …»).
- `mark_credential_error` ignora questo errore: la credenziale non accumula
  fallimenti per una scelta nostra.
- Worker elaborazioni: i job inCASS `pending`/`queued_resume` restano in coda
  con quel motivo in `error_detail`, senza partire e senza consumare la
  credenziale. Gli altri job (domande irrigue, terreni, particelle) partono.
- Scheduler: l'autosync inCASS non crea nuovi job.
- Worker export ruoli: il gruppo del portale in pausa (`incass`,
  `inbollettini`) non viene esportato, anche con l'export abilitato.

L'impostazione è nella classe `CapacitasPauseSettings`
(`backend/app/core/capacitas_pause_settings.py`). Sul CED le variabili dei
container vivono nei lock compose e negli overlay di rilascio, non in
`/opt/gaia/.env`: va impostata nell'overlay di backend, platform-scheduler e
di tutti i worker elaborazioni che contengono il codice Capacitas.

## Recupero delle domande irrigue con inCASS spento

1. Rilasciare questa modifica con `CAPACITAS_PAUSED_APPS=incass,inbollettini`
   su backend, platform-scheduler e worker elaborazioni (runtime, ruoli,
   autodoc, exports).
2. Verificare nei log del worker il motivo «Portale Capacitas in pausa: inCASS»
   sui job inCASS in coda.
3. Riattivare la credenziale id=1 (test di login, poi
   `PATCH /elaborazioni/capacitas/credentials/1 {"active": true}`).
4. Prova con un job domande irrigue su un solo codice fiscale
   (`POST /elaborazioni/capacitas/involture/domande-irrigue/jobs`).
5. Se la prova va bene, lasciare lavorare l'autosync domande (finestra
   20:00-06:00) o lanciare un job sulla campagna (`role_anno_campagna`).
6. Confrontare il risultato con lo stato al 10/12: il job aggiorna e inserisce,
   non cancella domande già presenti.

Al ritorno di inCASS: confrontare prima con lo snapshot del 10/12 (regola
dell'11/12), poi togliere `incass` dall'elenco con un nuovo overlay.

Lo script `capacitas_full_recovery.py` non è utilizzabile con inCASS in pausa:
il suo primo passo è inCASS e ora si ferma subito con l'errore di pausa.
