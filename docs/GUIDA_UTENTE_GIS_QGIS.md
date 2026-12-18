# Guida utente GIS e QGIS

**GAIA · Consorzio di Bonifica dell'Oristanese**<br>
Versione 1.4 · 18 dicembre 2026

Questa guida accompagna l'operatore nella consultazione delle mappe GAIA e
nell'apertura del progetto QGIS. Le funzioni di amministrazione, import e
pubblicazione sono riservate agli utenti tecnici.

Le immagini usano dati di esempio: nomi e numeri non sono reali.

## 1. Prima di iniziare

Servono un account GAIA attivo, il modulo **GIS** abilitato e un browser aggiornato. Non condividere password né il file QGIS personale.

![Accesso GAIA](assets/gis-guida-utente/00-gaia-login.png)

Apri `https://gaia.lan` (o l'indirizzo comunicato dall'amministratore), inserisci username e password e seleziona **Accedi alla piattaforma**. Dopo l'accesso, nel menu in alto **Territorio** deve comparire **GIS Platform**.

## 2. Catalogo delle mappe

Dal menu **GIS Platform → Catalogo mappe** si apre il catalogo centrale.

![Catalogo GIS](assets/gis-guida-utente/02-gaia-catalogo.png)

Scrivi nella casella **Quale mappa cerchi?** una parola comune, per esempio `distretti`, `particelle` o `condotte`, oppure filtra per **Catasto**, **Rete** o **Riordino**.

![Ricerca nel catalogo](assets/gis-guida-utente/06-gaia-ricerca.png)

Ogni scheda ha il pulsante **Apri mappa**. Se sei abilitato trovi anche **Note**, per lasciare una segnalazione, e **Correzioni**, per proporre una modifica che altri approvano. Guardare le mappe non modifica i dati. Fonte e permessi sono in **Dettagli tecnici**.

## 3. Aprire una mappa

Seleziona una scheda e premi **Apri mappa**. La mappa si apre con lo sfondo OpenStreetMap e i controlli `+`, `−` e nord.

![Dettaglio di una mappa GAIA](assets/gis-guida-utente/03-gaia-distretti.png)

Usa il mouse per spostarti e la rotella per lo zoom. La mappa dei distretti è una fonte PostGIS ufficiale di GAIA; le mappe territoriali RAS e AdE sono indicate separatamente come fonti esterne.

Per le **Condotte irrigue**, il catalogo mostra il layer operativo previsto per la rete. I dati ufficiali devono essere pubblicati dopo la revisione dei file consegnati dai referenti: non usare copie locali o shapefile non approvati come sorgente ufficiale.

![Layer Condotte irrigue](assets/gis-guida-utente/04-gaia-condotte.png)

Apri **Informazioni tecniche della mappa** per leggere sorgente, geometria, sistema di coordinate, tabella e campo identificativo.

![Informazioni tecniche del layer](assets/gis-guida-utente/08-gaia-dettagli-layer.png)

## 4. Mappa del Catasto: ricerca e strumenti

Per cercare particelle, distretti e contesto territoriale apri **Catasto → Mappa del Catasto**. Sopra la mappa trovi **Cerca**, **Misure**, **Stampa**, **Mappa/Satellite**, **Schermo intero** e **Cosa vedere**.

![GIS Catasto](assets/gis-guida-utente/12-gaia-catasto.png)

Premi **Cosa vedere** per aprire il pannello a destra. Ogni voce si apre con un clic:

- **Cosa vedere sulla mappa**: metti la spunta a distretti, particelle e punti di consegna.
- **Vai a un distretto**: scegli il distretto e la mappa si sposta.
- **Disegna un'area**: conta le particelle dentro l'area e scarica l'elenco in Excel.
- **Carica un elenco da Excel**: mostra sulla mappa le particelle del tuo file.
- **Elenchi salvati**: riapri un elenco già salvato.
- **Altre mappe ufficiali**: Regione Sardegna e Agenzia delle Entrate.
- **Domande irrigue 2026** e **Segnalazioni sul campo**.

Seleziona una particella per aprire il dettaglio e, quando abilitato, la scheda territoriale.

**Da telefono.** Apri **Cerca**, scegli il risultato e tocca la particella evidenziata. La ricerca si richiude e la scheda mostra il riferimento catastale, lo stato del ruolo e l’intestazione disponibile. **Utenza** indica il soggetto associato all’utenza irrigua. Per consultare superficie, quote, anomalie e azioni disponibili tocca **Mostra tutti i dati**. Puoi scorrere la scheda, ridurla o chiuderla per tornare alla mappa.

In orizzontale la scheda si apre sul lato destro. Per usare tutta l’area dello schermo premi **Schermo intero**. Il pulsante **Chiudi** riporta alla vista normale.

![Pannello «Cosa vedere»](assets/gis-guida-utente/16-gaia-console.png)

**Misure** calcola distanze e aree a scopo operativo. **Stampa** prepara una stampa della vista corrente. Le misure e la scheda territoriale sono strumenti di consultazione e non sostituiscono un rilievo o una certificazione.

## 5. Sorgenti territoriali esterne

In **Cosa vedere → Altre mappe ufficiali** puoi attivare o disattivare i layer RAS, AdE e le ortofoto autorizzate. Leggi sempre l'attribuzione mostrata dal pannello. Un layer può risultare `disabled`, `unreachable`, `ok` o `empty`: `empty` significa che non è stato trovato un elemento nel punto interrogato, non che GAIA sia guasto.

L'interrogazione puntuale parte con un'azione esplicita sulla mappa. GAIA separa i risultati del Catasto, delle fonti ufficiali esterne e delle sorgenti territoriali.

## 6. Aprire le mappe in QGIS

Serve solo che QGIS sia installato sul PC. Se non c'è, chiedilo all'ufficio IT.

1. In GAIA apri **GIS Platform → Catalogo mappe**.
2. Premi il grande pulsante verde **Apri in QGIS**, in cima alla pagina.
3. Apri la cartella **Download** e fai doppio clic su **Mappe-GAIA**. Se ce n'è più di uno, scegli l'ultimo scaricato.
4. Aspetta che si apra la mappa.

Non devi inserire password né configurare altro. La mappa si apre sul comprensorio; avvicinati con la rotella per vedere particelle e punti di consegna.

### Passare al satellite

In fondo all'elenco a sinistra, sotto **Sfondo**, metti la spunta su **Satellite (Esri)**: la mappa stradale si spegne da sola. Per tornare indietro metti la spunta su **Mappa (OpenStreetMap)**. Le foto servono per orientarsi: non indicano la data e non sostituiscono i confini catastali.

### Vedere le particelle a ruolo

Solo per chi è abilitato: la mappa contiene nomi e codici fiscali.

1. Avvicinati con la rotella finché le particelle a ruolo diventano **arancioni**.
2. Nell'elenco a sinistra fai clic su **Ruolo 2025**.
3. Premi il pulsante con la **i** in alto (**Informazioni elementi**) e fai clic su una particella: leggi cognome e nome, codice fiscale, coltura e importi.

Per un altro anno metti la spunta su **Ruolo 2024**, **2023** o **2022** e toglila dal 2025. Se una particella ha più intestatari, li trovi tutti nell'elenco. Alcune righe del ruolo non sono collegate a una particella e non si vedono sulla mappa: una particella bianca non è una prova che non sia a ruolo.

## 7. Tre cose da sapere

- **Il file è personale.** Contiene il tuo accesso in sola lettura: non inviarlo e non copiarlo in cartelle condivise.
- **Vale 90 giorni e funziona solo l'ultimo scaricato.** Se QGIS chiede una password, chiudi e premi di nuovo **Apri in QGIS** in GAIA.
- **Non puoi rovinare nulla.** Le mappe sono in sola lettura.

Le mappe RAS e AdE e la mappa DUI si consultano in GAIA, non nel file. Se QGIS si chiude da solo durante l'apertura, riapri il file.

![Progetto QGIS aperto](assets/gis-guida-utente/09-qgis-mappa.png)

Il progetto utilizza il CRS indicato dalla sorgente. Non cambiare il CRS o assegnare EPSG a un file senza `.prj`: chiedi al referente GIS.

## 8. Consultare attributi e selezioni in QGIS

Seleziona un layer nel pannello, usa **Zoom al layer** e attiva **Identifica elementi** per leggere una geometria. Con il tasto destro sul layer apri **Tabella attributi**.

![Selezione di un tratto in QGIS](assets/gis-guida-utente/10-qgis-selezione.png)

![Attributi dello shapefile](assets/gis-guida-utente/11-qgis-attributi.png)

Nei file condotte i campi possono includere `Nome_Condo`, `Diametro`, `Tipo_Mater`, `Tipo_Condo`, `Distretto` e `Nume_Distr`. Un valore vuoto resta vuoto: non trasformarlo manualmente in zero o in un codice inventato.

## 9. Regole per le condotte NAS

I file della cartella NAS sono una fonte in revisione. Prima dell'import GAIA devono essere confermati referenti, revisione, CRS e mapping degli attributi. Sono state rilevate copie geometriche tra file generali e file `Imp_*`, oltre a nomi e diametri mancanti e due geometrie problematiche nel file Sassu.

Non modificare gli shapefile sul NAS. Non importare direttamente in una tabella ufficiale. Il percorso corretto è: staging GAIA → anteprima → revisione → change request → approvazione → apply controllato.

## 10. Problemi comuni

**Non vedo GIS Platform**<br>
Chiedi all'amministratore di abilitare il modulo GIS sul tuo account.

**Vedo la mappa ma non i dati**<br>
Controlla il banner di health, la connessione di rete e il permesso effettivo della scheda. Non cambiare URL remoti nel progetto QGIS.

**QGIS chiede una password**<br>
Il file è scaduto oppure ne hai scaricato uno più recente. Premi di nuovo **Apri in QGIS** in GAIA e usa il nuovo file.

**Un layer esterno è `unreachable`**<br>
Riprova più tardi e segnala la sorgente indicata. Continua a usare i risultati GAIA disponibili.

**«Non hai ancora mappe da aprire in QGIS»**<br>
Chiedi all'ufficio IT di abilitarti alle mappe.

**Devo dare le mappe a un collega (solo amministratori)**<br>
Apri **GIS → Chi vede le mappe**, clicca la persona e metti la spunta alle mappe. Accanto a ogni nome vedi quante mappe ha già. Si salva da solo. La stessa pagina è nella scheda **Mappe** in **Utenti GAIA**.

![Chi vede le mappe](assets/gis-guida-utente/17-gaia-chi-vede-le-mappe.png)

**Una condotta non appare**<br>
Verifica che il dato sia stato approvato e pubblicato. I file NAS non sono automaticamente dati ufficiali GAIA.

## Assistenza

Quando segnali un problema indica username, pagina, mappa/layer, ora, messaggio visualizzato e screenshot. Non inviare password, token o file con dati personali.
