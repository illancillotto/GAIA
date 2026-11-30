# Prove invio PEC ed Email per gli avvisi 2021 sul CED

La pagina `/prove-pec` si apre dal menu Invio PEC con la sessione GAIA dell’operatore. **Prepara un nuovo avviso** genera il PDF e una posizione sintetica. **Invia PEC** accoda una spedizione reale dalla casella Tributi con un clic dalla bozza del facsimile.

Il gateway inoltra la pagina e i suoi asset a `gaia-prove-pec-ui`. Le chiamate sotto `/api/prove-pec/` arrivano a `gaia-prove-pec-api`. Ogni chiamata protetta usa le API di produzione per verificare l’accesso al modulo, alle sezioni Tributi e alla casella PEC. L’identificativo GAIA verificato identifica l’operatore nel database di prova. Il worker usa il flusso Communications con la casella PEC, i PDF e la coda del collaudo.

Il generatore nel repository rimuove il PDF parziale e annulla la transazione se la scrittura sul volume si interrompe.

Il database PostgreSQL `collaudo_colleghi` risiede in `gaia-collaudo-2021-db`. Ogni richiesta di generazione ha un UUID. Un nuovo tentativo dopo un errore può riusare lo stesso UUID e recuperare il numero già assegnato. Le ricevute PEC vengono cercate anche nelle cartelle Aruba di accettazione e di consegna. La classificazione certificata richiede CA e impronte dei firmatari autorizzati.

## Artefatti del rilascio del 30 novembre 2026

Sul CED, `/mnt/gaia-archive/gaia/prove-pec-colleghi-20261130/` contiene il manifest con immagini e hash, i contesti di build completi dei due frontend, l’overlay Compose, il generatore `prove.py`, il worker, le configurazioni del gateway prima e dopo il rilascio e i facsimili. L’API usa il modello ufficio PEC v5 montato in sola lettura. I riferimenti ai segreti del provider sono limitati al worker di invio.

Il frontend principale deriva dall’immagine attiva al rilascio. Il frontend delle prove usa la stessa versione dei componenti di composizione e rendering. Nel suo contesto di build, `ui/page.tsx` e `ui/layout.tsx` sono le entry point di Next, con il foglio stile dell’applicazione. Il base path Next è `/prove-pec` e `NEXT_PUBLIC_API_BASE_URL` è `/api/prove-pec`. Il runner usa la stessa configurazione Next del builder.

## Verifiche

Il rilascio ha verificato il link pubblico, il rifiuto delle richieste anonime e dei token errati, l’attribuzione locale a un operatore distinto, la validazione della bozza e il rendering di tutte le quattro pagine. Le verifiche browser con permessi positivi hanno usato una sessione simulata. I test del rilascio non trasmettono PEC. Il manifest del CED registra l’immagine del frontend attivato e l’orario di pubblicazione.

## Prove invio Email

Dal menu Solleciti, **Prove invio Email** apre `/prove-email`. L’operatore inserisce un indirizzo, prepara un nuovo avviso sintetico 2021, seleziona la riga e verifica il modello e le quattro pagine del PDF. **Invia Email** accoda la spedizione con un clic dalla bozza del facsimile. Per ripetere la prova anche dopo un invio, si prepara un nuovo avviso. Il primo facsimile è `990220000000001`.

L’istanza email usa `GAIA_TRIAL_CHANNEL=email`, il database `collaudo_email` e un proprio archivio di PDF. La UI usa il base path Next `/prove-email` e `NEXT_PUBLIC_API_BASE_URL=/api/prove-email`. Il modello di partenza è `sollecito_2021_ufficio_email` v5, con l’avvertenza di collaudo. Il controllo della sessione richiede l’accesso alla casella `tributi@bonificaoristanese.it` in GAIA. Il worker dedicato verifica il facsimile e la busta prima di contattare il provider. Il database del collaudo conserva destinatario, orario, operatore, Message-ID, contenuto MIME, PDF ed esito. Lo stato `submitted` indica l’accettazione SMTP. Le eventuali notifiche DSN vengono correlate per Message-ID e destinatario.

Gli artefatti del rilascio email e la configurazione di ripristino sono su serverCed in `/mnt/gaia-archive/gaia/prove-email-colleghi-20261130/`.

Nelle due pagine di prova «Invia» registra chi ha richiesto la spedizione della versione corrente. Le modifiche al destinatario o al testo richiedono «Salva bozza» prima dell’invio. L’autorizzazione del collaudo registra il comando esplicito con la chiave `trial_dispatch`. Gli otto controlli manuali appartengono al flusso ordinario. I contesti di build, il piano di sostituzione dei servizi e le verifiche di questo aggiornamento sono su serverCed in `/mnt/gaia-archive/gaia/prove-invio-diretto-20261130/`.


## Riprodurre i test dal checkout

Con le dipendenze frontend installate, eseguire `npm --prefix frontend run test:trial`. Vitest usa direttamente i sorgenti in `deploy/communications/trial/ui/`, il CSS dell’applicazione e i componenti GAIA condivisi. Il riepilogo di coverage dei quattro file UI è in `frontend/coverage/trial/coverage-summary.json`.

Per i contratti API, la generazione, il comando esplicito di invio e il worker email, eseguire dalla root con le dipendenze backend installate:

```bash
for canale in pec email; do
  APP_ENV=test DATABASE_URL=sqlite:// GAIA_TRIAL_CHANNEL="$canale" \
    PYTHONPATH="backend:deploy/communications/trial" \
    backend/.venv/bin/python -m pytest -q deploy/communications/trial/tests || exit 1
done
```

I test usano trasporti simulati. Le prove manuali dalle pagine pubblicate contattano la casella del destinatario dopo il comando **Invia**. Il grafo locale del collaudo si aggiorna con `make graphify-communications-trial-code`.
