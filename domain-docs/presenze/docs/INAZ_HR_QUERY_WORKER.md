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

### Acquisizione e riconciliazione

Dopo il login il worker chiude la scheda della home e usa una nuova scheda nello stesso contesto autenticato con un documento vuoto, servito localmente da Playwright all'origine del tenant. La sessione conserva i cookie. La nuova pagina consente soltanto connessioni alla stessa origine: i widget della home, incluso il calendario, non possono interferire con la richiesta esatta autorizzata per menu, editor o SELECT.

Il worker riconosce le intestazioni previste anche con maiuscole diverse e con il testo del controllo `clear` aggiunto da ComSql. I valori delle celle restano quelli del portale. Le tre query richiedono ciascuna lo schema completo nell'ordine previsto. Schema diverso, duplicati o chiavi di paginazione non crescenti interrompono il mese. Le pagine piene di 100 righe richiedono sempre la lettura della pagina successiva.

Per riconciliare il mese contare i **rapporti di lavoro** distinti per chiave. Attribuire un rapporto agli impiegati (I, Q) o agli operai (O, OS) solo quando tutti i periodi di qualifica sono risolti e il codice minimo coincide con il massimo. Mantenere separati i rapporti senza classificazione univoca. Giornate e movimenti riguardano il solo rapporto campione scelto per ciascuna categoria.

Per ripetere il collaudo del worker, usare il checkout della stessa versione del connettore montata in produzione, con i suoi test e le dipendenze Python di backend e connettore. Dalla directory `backend`, impostare `INAZ_ADMIN_PROJECT_PATH` sulla radice del connettore ed eseguire:

```bash
PYTHONPATH=".:$INAZ_ADMIN_PROJECT_PATH:$INAZ_ADMIN_PROJECT_PATH/tests" \
INAZ_TEST_BROWSER=/usr/bin/google-chrome python -m pytest -q \
  tests/test_inaz_hr_query_worker.py tests/inaz_hr_browser.py
```

La suite Chromium intercetta il tenant con pagine sintetiche e usa SQLite per le SELECT. Verifica home attiva, griglia popolata e vuota, paginazione, MFA, policy disabilitata, lock occupato e conservazione dello snapshot precedente se cambia lo schema. Per il collaudo del vault e della migration su PostgreSQL impostare `TEST_INAZ_HR_POSTGRES_URL` su un database isolato.

## Acquisizione completa per la vista HR di GaTe

`--month YYYY-MM` acquisisce tutti i rapporti, i contratti avventizi, le
giornate e i movimenti del mese. `--recent` acquisisce in ordine il mese
precedente e quello corrente secondo il calendario Europe/Rome. Entrambe le
modalità accettano `--publish`. Il comando senza argomenti conserva il pilota.

Applicare la migration `20261201_1700`. La policy SELECT mensile richiede
`rapp_lavoro_ris`, `ris_umane`, `rapp_qualifica`, `qual`, `rapp_contratti`, `contratti`,
`pr_rapp_giornortp`, `pr_rapp_riepgio` e `pr_causali`. Ogni query usa pagine
di 100 righe ordinate per chiave crescente. Il criterio avventizio verifica
`tipodip_ris = 'N'` e contratto con codice `3` durante il rapporto nel mese.
La qualifica rimane un dato distinto.

Per ciascun mese il worker sostituisce atomicamente
`hr-personale-YYYY-MM.json` nella directory privata (file 0600) solo dopo la
lettura completa. Restano sul worker i dettagli di giornate e causali. Con
`--publish` invia a GaTe il riepilogo mensile e, per rapporto, azienda, matricola, nome e cognome anagrafici,
categoria, indicatore avventizio e conteggi. Un errore HTTP interrompe il comando.
Si può ripetere il mese. GaTe accetta lo snapshot più recente e conserva il
consuntivo buoni dell'ufficio HR.

Configurare sul worker `GATE_MOBILE_GATEWAY_BASE_URL` e
`GATE_MOBILE_CONNECTOR_TOKEN` per il gateway GaTe. Dopo la migration 036 del
gateway e il collaudo del consumer, verificare un mese con:

```bash
docker exec gaia-presenze-worker python -m app.modules.presenze.services.inaz_hr_query_worker --month 2026-11 --publish
```

Confrontare mese, data di rilevazione e organico nella console HR sul VPS.
Le unità in `deploy/presenze/` programmano i due mesi ogni giorno alle 06:00
Europe/Rome. Installare servizio e timer nella directory systemd di sistema,
eseguire `systemctl daemon-reload` e abilitare `gaia-inaz-hr-month.timer` con
`systemctl enable --now` dopo il collaudo. Per sospendere gli avvii usare
`systemctl disable --now gaia-inaz-hr-month.timer`.

Se INAZ mostra la richiesta esplicita di cambio password, il worker registra
l'avviso in Elaborazioni e sospende i login automatici successivi. Il pulsante
**Test** segnala lo stesso evento (HTTP 428). Cambiare la password sul portale,
salvarla con **Modifica** e verificare con **Test**. Anche un test autenticato
della stessa credenziale chiude l'avviso osservato. MFA e CAPTCHA seguono il
percorso di verifica interattiva.

## Riconciliazione con i dati dello scraper

`python -m app.modules.presenze.services.inaz_hr_reconciliation --month YYYY-MM`
legge il mese da INAZ con le stesse query e con quelle di timbrature, anomalie
e saldi, aggiunge i cataloghi `pr_orari`, `pr_causali` ed `ev_conta`, confronta
il risultato con giornaliere, timbrature, anomalie e riepiloghi eventi GAIA e
salva `hr-riconciliazione-YYYY-MM.json` nella directory privata. Oltre alle
tabelle dell'acquisizione, la policy deve includere `pr_orari`,
`pr_rapp_timbrature`, `pr_rapp_giornortp_stato`, `pr_anomaliegiornata`,
`ev_rapp_spettanzeist`, `ev_rapp_varspett`, `ev_rapp_movimenti` ed `ev_conta`.
L'output a terminale riporta solo conteggi; gli eventi sono indicati per
codice, mai per descrizione. Procedura, regole di confronto e criteri di
lettura: [INAZ_RICONCILIAZIONE_OTTOBRE_2026.md](INAZ_RICONCILIAZIONE_OTTOBRE_2026.md).

## Matricole nuove e rapporti precedenti

Con `--recent`, dopo la pubblicazione, gli operai con giornate nel mese corrente e
matricola sconosciuta sono aggiunti ai collaboratori senza utente GAIA; i due
nominativi di prova di INAZ (9999 e 101010) sono esclusi. Ogni persona con un
rapporto precedente collegato riporta `precedente` (azienda e matricola): GATE
deve essere aggiornato prima, perche il suo schema rifiuta i campi sconosciuti.
Vedi `INAZ_GAIA_IDENTITY_MAPPING_RUNBOOK.md`, "Rapporti cessati e ripresi".

## Giornaliere da query in modalità ombra

`python -m app.modules.presenze.services.inaz_hr_day_compare --month YYYY-MM`
costruisce dalle query una giornata per ogni rapporto e giorno del mese, nel
formato dello scraper (`DailyRow`): orario programmato ed effettivo, riepilogo
del giorno con le causali di `pr_rapp_riepgio` per descrizione, totali del
cartellino, timbrature e anomalie. Le timbrature seguono il cartellino: vale il
verso assegnato e, di due letture con lo stesso verso a meno di 5 minuti, resta
la prima. I totali «CARTELLINO Gruppo Ore» seguono queste formule, verificate
su tutti i 4.111 giorni di novembre 2026 con dati, senza differenze:

| Gruppo | Causali |
|---|---|
| Teoriche | `ORETEO` |
| Ordinarie | `ORD` |
| Assenza | «Assenza da Giustificare» |
| Assenza Giustificate | le 19 causali di assenza elencate in `CARD_GROUPS` |
| Maggior Presenza | `MPR + EXT` |
| Straordinario | `STRd + STRn + STRs` |

Maggiorazione è sempre stata zero e non viene compilata. Una causale di assenza
mai vista a novembre non entra nei totali: il report elenca in
`causali_senza_gruppo` i codici esclusi, da controllare a ogni nuovo mese.

Le richieste vengono da `ev_rapp_eventi` (stato e fascia, in minuti) e
`ev_eventi`; `wf_instances`, collegata con `krichiesta`, dà l'esito
dell'approvazione. `kRappeventi` è lo stesso ID salvato dallo scraper. Una
richiesta di più giorni compare in ciascun giorno del mese. Gli eventi `ANN` e
`STO` sono esclusi perché nel cartellino di novembre non compaiono: va
confermato dal confronto.

Le timbrature inserite con richiesta non sono in `pr_rapp_timbrature` finché INAZ
non le elabora: `timbrature_richieste.sql` le legge da `wwpr_rapp_timbric`
(`orario` è `HH:MM`, `krichiesta` è l'`idTimbRic` dello scraper). Valgono gli
inserimenti (`INS`) approvati o in attesa, come nel cartellino; una
cancellazione (`CANC`) approvata toglie la timbratura. Le righe `FATTO` sono già
elaborate e si trovano tra le timbrature normali. Nello stesso minuto l'uscita
che chiude una coppia aperta viene prima dell'entrata. Giorni con timbrature
uguali allo scraper: 5.313 su 5.349 a novembre 2026, 5.681 su 5.734 a ottobre.

Le anomalie con `nascondiss = SI` (STRNA, ECCEV) sono escluse, come nel
cartellino self-service. Eccezione non spiegata: due letture di novembre
dell'azienda 999, del 9 e dell'11 dicembre 2026, mostrano STRNA in 41 giorni.

Per i dipendenti letti anche dallo scraper il comando confronta le due
giornate passandole nello stesso parser GAIA: minuti (teorico, ordinarie,
assenza, giustificate, maggiorazione, maggior presenza, straordinario,
trasferta), totali compilati, orario, riepilogo, timbrature, codici anomalia e
richieste (ID e stato).
Per ciascuno dei sette totali del cartellino cerca inoltre la somma di causali
che lo riproduce. Nella directory privata salva
`hr-giornaliere-sql-YYYY-MM.json` (tutte le giornate costruite, anche dei
rapporti che lo scraper non vede) e `hr-giornaliere-confronto-YYYY-MM.json`
(conteggi e campioni delle differenze), entrambi 0600. A terminale stampa solo
conteggi e codici causale. Non scrive nel database.

### Buoni pasto degli impiegati

La sezione `buoni` del report applica alle due fonti la regola in uso
(`automatic_meal_voucher_source`, compreso il rientro del lunedì). Il contratto
impostato in GAIA prevale; chi non è collaboratore GAIA segue la qualifica INAZ
(I, Q). `solo_sql` elenca rapporto e giorno dei buoni che lo scraper non vede.
Per chi non ha il buono, `avvisi` segnala senza cambiare il conteggio:

- `straordinario_in_attesa`: con le richieste `STR` ancora `RIC` la giornata
  arriverebbe a due ore, contando solo i minuti presenti in Extra orario;
- `straordinario_approvato_non_a_cartellino`: le richieste sono già `ACC` nel
  workflow ma i minuti sono ancora in Extra orario.

La policy ComSql è quella della riconciliazione: `rapp_lavoro_ris`,
`ris_umane`, `rapp_qualifica`, `qual`, `pr_rapp_giornortp`, `pr_rapp_riepgio`,
`pr_causali`, `pr_orari`, `pr_rapp_timbrature`, `pr_rapp_giornortp_stato`,
`pr_anomaliegiornata`, `ev_rapp_eventi`, `ev_eventi`, `wf_instances` e
`wwpr_rapp_timbric`. Collaudo:

```bash
cd backend
python -m pytest -q tests/test_inaz_hr_day_rows.py tests/test_inaz_hr_day_voucher.py \
  --cov=app.modules.presenze.services.inaz_hr_requests \
  --cov=app.modules.presenze.services.inaz_hr_day_voucher \
  --cov=app.modules.presenze.services.inaz_hr_day_rows \
  --cov=app.modules.presenze.services.inaz_hr_day_compare --cov-branch
```
