# Query HR sul worker Presenze

Il pilota gira su richiesta nel container GAIA `presenze-worker`. Apre un Chromium headless temporaneo nel container e usa il login nativo e le SELECT validate del connettore `inaz-admin-scraper`. Ogni esecuzione legge ottobre 2026 e poi novembre 2026. Per ciascun mese salva rapporti e movimenti campione nella directory privata del worker. La pubblicazione del riepilogo su GATE è una fase successiva alla riconciliazione.

## Configurazione

1. Installare sul worker la versione del connettore con `inaz_kb/hr_worker.py` e `pilots/hr/`. Impostare `INAZ_ADMIN_PROJECT_PATH` sulla radice di quel checkout sul server Docker. Il container monta soltanto questi due alberi.
2. Predisporre una directory dedicata con permessi 0700. Installare al suo interno, con permessi 0600, la policy ComSql del tenant approvata per le query del pilota. Impostare `INAZ_HR_STATE_DIR` su quel percorso. I risultati contengono dati HR e richiedono accesso limitato.
3. Applicare la migration GAIA `20261201_1100` e ricostruire l'immagine backend utilizzata dal worker. Alla configurazione Compose GAIA dell'ambiente aggiungere `-f docker-compose.inaz-hr.yml` quando si crea il container worker. La chiave Fernet GAIA è la stessa utilizzata per le altre credenziali applicative.
4. In GAIA aprire **Elaborazioni → Impostazioni → Presenze INAZ → Account amministratore HR** con un super amministratore. Al primo accesso compilare il modulo e salvare un account INAZ già abilitato alla funzione Esegui SQL. Per ruotarlo, selezionare **Modifica** e salvare la coppia aggiornata. **Test** esegue un login con la credenziale salvata, segnala eventuali richieste interattive e chiude il browser. La rimozione disabilita i successivi avvii. Il modulo giornaliere usa gli account della scheda **Vault personale**.

## Esecuzione del pilota

Con il worker configurato:

```bash
docker compose exec -T presenze-worker python -m app.modules.presenze.services.inaz_hr_query_worker
```

I file `hr-pilota-2026-10.json` e `hr-pilota-2026-11.json` si trovano in `INAZ_HR_STATE_DIR`. Ogni mese viene sostituito a lettura completata. Un errore interrompe il comando con uscita diversa da zero. Controllare il timestamp del singolo file prima del confronto. Il comando esegue un solo tentativo di login. Se INAZ chiede MFA o un CAPTCHA, il job termina e occorre verificare l'accesso dell'account con l'amministratore del portale.

## Verifiche e rilascio sul CED

Il percorso HTTP del vault è `/api/presenze/inaz-hr/credential`. GET restituisce solo lo username configurato, PUT salva o sostituisce la coppia e DELETE la rimuove. POST su `/test` verifica il login allo stesso tenant del worker senza eseguire query HR. Il server richiede un super amministratore. Il worker usa Chromium nella stessa istanza che completa il login e chiude la sessione al termine del tentativo. Un lock sulla directory privata serializza le acquisizioni.

Il collaudo usa PostgreSQL isolato per la migrazione, il vault e l'effetto della rotazione sui successivi avvii. Il test di integrazione INAZ avvia Chromium, intercetta il portale con risposte sintetiche e riconcilia la selezione dei campioni con un database di test. Le verifiche automatiche coprono anche l'interruzione durante novembre e la successiva riesecuzione.

Sul CED gli overlay cumulativi di frontend e backend contengono funzionalità amministrative già attive. Il candidato di questo ciclo conserva quelle immagini e la configurazione Compose rilevata dai container. La directory `/mnt/gaia-archive/gaia/inaz-hr-pilot-20261201` contiene le immagini di partenza e candidate (file `.previous` e `.iid`), la sorgente frontend cumulativa `main-ui`, gli overlay e la directory privata `state`. Il marker `activated` viene scritto soltanto dopo la verifica dei tre servizi, di entrambe le teste Alembic e delle sei anteprime SQL. Per i rilasci successivi partire dalle immagini effettivamente attive e acquisire il lock condiviso `/mnt/gaia-archive/gaia/gaia-rollout.lock`.
