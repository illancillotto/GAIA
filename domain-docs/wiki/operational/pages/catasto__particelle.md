# Pagina Catasto Particelle

## Scopo

La pagina `/catasto/particelle` consente consultazione e ricerca delle particelle catastali correnti.

## Cosa puo chiedere l'operatore

- come leggere una particella
- come filtrare per comune, foglio o particella
- come cercare per intestatario
- come capire se una particella ha anagrafica o anomalie collegate

## Scheda della particella

Da una riga dell'elenco si apre `/catasto/particelle/{id}`. Il riepilogo mostra comune e distretto, superfici catastale e grafica, coltura a ruolo, IB territoriale, tariffa e costo stimato. La riga sotto gli indicatori mostra versione, validità, fonte, anno indice e ultimo aggiornamento Capacitas.

- **Sincronizza con Capacitas** aggiorna i dati Capacitas della particella e mostra l'esito nella scheda.
- **Apri visura PDF** mostra sotto il riepilogo la visura SISTER più recente disponibile per la particella. La data in testata indica quando è stata archiviata. Nel pannello puoi selezionare **Schermo intero** o **Scarica PDF**. Con **Chiudi visura PDF** torni al solo riepilogo.
- **Genera scheda territoriale** compare in alto per chi ha accesso al GIS. Dopo la generazione, dalla stessa azione si scarica il PDF territoriale.
- **Catasto consortile** mostra unità, intestatari rilevati in Capacitas e occupazioni. **Utenze** porta a utilizzatori e pagatori filtrabili per anno di campagna. **Anomalie** mostra le segnalazioni dell'anno e **Storico** mostra le versioni catastali precedenti.

I collegamenti alle sezioni sono sotto il riepilogo. Nel dettaglio aperto dentro un workspace, **Indietro** torna alla vista precedente.

## Collegamento da documenti Catasto

Nel viewer `/catasto/documents/{id}` il riferimento catastale del documento e cliccabile quando sono disponibili comune, foglio e particella.
Il click cerca la particella corrente e apre il dettaglio in modale solo se il riferimento e risolto in modo univoco; in caso di riferimento incompleto, non trovato o ambiguo resta nel viewer e mostra un messaggio operativo.

## Dati utili per ricerche operative

- `comune`
- `codice_catastale`
- `foglio`
- `particella`
- `intestatario`
- `codice_fiscale`

## Collegamenti

- capability `catasto.owner_lookup`
- capability `catasto.particella_lookup`
- workflow `catasto_owner_search`
