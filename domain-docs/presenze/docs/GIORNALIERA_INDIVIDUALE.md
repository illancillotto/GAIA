# Giornaliera mensile individuale (Giornaliera2)

## Analisi del modello Excel

La schermata fornita rappresenta una persona per mese, con calendario orizzontale
(non la matrice persone/giorni della pagina Giornaliere). Le righe separano lavoro
ordinario e straordinario in feriale, festivo, notturno e festivo notturno;
seguono totale ore, chilometri, buoni pasto, indennita, codici assenza, reperibilita e trasferta.
Il riepilogo comprende giornate lavorate/contributive e banca ore.

La schermata da sola non espone formule, macro o origine delle anagrafiche. Il
riferimento verificabile per i calcoli e il compilatore esistente
`apps/gateway-api/src/services/presenze-xlsm-export.ts`, soprattutto
`dayMinuteBreakdown`, `summarizeCollaborator` e `countPaidOperaioRestDays`.

## Pagine e fonti

- GaTe: `/admin/monthly-sheet`, menu **Giornaliera individuale**. Directory
  `/api/admin/presenze/collaborators`, poi giornaliere con mese e ID Presenze
  esplicito del solo dipendente. Identita da snapshot o mapping canonico;
  nessuna associazione tramite nome o uguaglianza fra namespace.
- GAIA: `/presenze/giornaliera-individuale`, stesso nome nel menu Presenze.
  Directory paginata e API giornaliere dettagliate per dipendente/mese, con
  timbrature per la regola del breve anticipo notturno.
- Sono viste di consultazione e stampa/PDF. Le rettifiche continuano nelle
  giornaliere esistenti. GaTe mantiene gli overlay delle azioni pendenti e lo
  scope area/squadra della sua API. Il fallback tecnico da eventi mobile non
  viene presentato come cartellino GAIA.
- Permesso console `monthly-sheet` per admin, viewer e responsabili squadra;
  le liste esplicite di pagine non vengono ampliate automaticamente. Abilitare
  la pagina nella configurazione dell'utente quando usa una lista esplicita.

## Regole implementate

Per i turnisti il prospetto usa le fasce orarie già calcolate dal backend. Con
una fascia INAZ valida, l’anticipo rispetto all’inizio programmato è escluso e
lo straordinario in uscita si conteggia da 30 minuti utili dopo la fine del turno.

1. Calendario reale del mese, inclusi anni bisestili; sabato/domenica evidenziati.
   L'evidenziazione non determina la categoria paghe: prevalgono i dati GAIA.
2. Minuti sommati come numeri interi. Durate giornaliere e totali in **h:mm**:
   40 minuti + 40 minuti = 1:20. Il foglio Excel usa anche totali decimali;
   non si sommano mai rappresentazioni numeriche ore.minuti.
3. Otto fasce senza sovrapposizione. `export_*` prevale sui campi della UI;
   zero e null espliciti non sono sostituiti da fallback. In assenza di una
   ripartizione, ordinario/extra vengono assegnati alla fascia feriale o
   festiva secondo il flag canonico. Le ripartizioni incoerenti bloccano il
   prospetto invece di produrre un totale apparentemente valido.
4. Per operai, meno di cinque minuti notturni tornano al feriale. Brevi anticipi
   prima delle 06:00 seguono i vincoli OPE0613/OPE0714 del compilatore GaTe:
   coppie complete, anticipo inferiore a 30 minuti, nessuna uscita oltre le
   22:00, turno OPE0714 effettivo completato fino alle 13:00.
5. KM come quantita; trasferta come durata o `M` per montana; reperibilita come
   numero di giornate con quantita positiva. Causali pubblicate prevalenti,
   fallback sui giustificativi noti e riposi DOM/SAB/RIPTURN. Le assenze parziali
   sono visibili ma non contano come giornate interamente assenti; RS escluso.
6. Giorni lavorati con minuti ordinari o extra positivi. Giorni contributivi
   calcolati come lavorati + giustificati senza lavoro + sabati operai maturati
   con cinque giorni ordinari lunedi-venerdi per almeno 38 ore e sabato non
   lavorato. Nessun credito implicito per settimane incomplete fuori mese.
7. Date mancanti restano `—`, distinte da zero. I totali sono riferiti ai soli
   dati disponibili, con conteggio delle date mancanti. Duplicati/date fuori
   mese e numeri negativi/non validi vengono segnalati.

## Limiti espliciti

KM moto, indennita macchine, centro di costo, lavorazione e saldi banca ore non
sono esposti dal contratto giornaliero comune: la pagina li dichiara non
disponibili. Non deduce indennita macchine dai buoni pasto, anche se un template
Excel riutilizza quella riga. Qualifica, mansione e periodo contrattuale del
modello non vengono inventati dalla matricola. I giorni contributivi sono un
calcolo sui record ricevuti, non un certificato di elaborazione paghe.

La directory GaTe contiene i collaboratori disponibili nella cache/directory
operativa: persone storiche assenti da tale directory richiedono prima il
ripristino dello snapshot/mapping sorgente. Nessuna sync o scrittura dati viene
avviata dalla pagina. Nessuna modifica al contratto di sincronizzazione.

## Manutenzione e verifiche

`presenze-monthly-sheet.ts` e le fixture di test sono mantenuti identici nei due
repository (GaTe `services/`, GAIA `frontend/src/lib/`). Le due applicazioni non
condividono un package di distribuzione: aggiornare entrambe le copie quando
cambia una regola, confrontarle e rieseguire gli stessi test. I test verificano
somma dei minuti, otto fasce, riposi, causali, null/zero, bisestili, dati corrotti,
contributivi e corse fra richieste. Il browser non applica nuovi arrotondamenti
paghe o nuove soglie allo straordinario.

Validazione locale: suite mirate, coverage GAIA al 100% dei runtime modificati,
typecheck/lint, ratchet complessita GAIA e controllo Chromium su fixture anonima
per desktop/mobile e stampa A3 orizzontale. Il rilascio in produzione e separato.

### Gate di rilascio — 23 settembre 2026

- GaTe: `npm run test:coverage:monthly-sheet --workspace @gate-mobile/gateway-api`:
  24 test, 100% statements/branches/functions/lines su modello e assemblaggio
  script. Lo stesso comando instrumenta con Istanbul il controller/rendering JS
  emesso, con quattro soglie al 100% verificate da assertion: copre anche
  selezioni concorrenti, logout, errori, directory vuota, stampa e tabella.
  Report in `apps/gateway-api/coverage/monthly-sheet/` (non versionato).
- GaTe suite completa gateway: 421 test passati in 52 file.
  Regressione cache/autorizzazioni: 64 test passati; scope area/squadra e
  permessi espliciti restano applicati alle due API di consultazione.
- GAIA: `VITEST_COVERAGE_INCLUDE=src/lib/presenze-monthly-sheet.ts,src/app/presenze/giornaliera-individuale/page.tsx,src/app/presenze/giornaliera-individuale/table.tsx,src/app/presenze/giornaliera-individuale/use-monthly-sheet.ts,src/components/layout/presenze-navigation.ts npm run test:coverage -- tests/unit/presenze-monthly-sheet.test.ts tests/unit/presenze-monthly-page.test.tsx`
  dalla directory frontend: 12 test, 196/196 statement, 164/164 branch,
  60/60 funzioni, 140/140 linee.
- Questi denominatori riguardano la feature; non dichiarano copertura al 100%
  dell'intero monolite e dei router/asset legacy nei quali e registrata.
- GAIA quality ratchet contro HEAD pre-feature: nessun finding. La
  sincronizzazione della baseline globale non e stata applicata: il comando
  rileva regressioni storiche in file non modificati (fra cui Collaboratori);
  `baseline-verify` resta non riproducibile per quel debito preesistente.
  Non sono state ampliate esclusioni ne modificate soglie per assorbirlo.

### Rilascio

GaTe usa il deploy VPS canonico:

```bash
DOMAIN=static.186.92.233.167.clients.your-server.de DEPLOY_HOST=gate ENV_FILE=.env.vps CONFIGURE_NGINX=0 scripts/deploy-master.sh vps
```

GAIA mantiene il proprio target operativo `/opt/gaia` su `serverCed`; questa
feature richiede soltanto la nuova immagine frontend. Verificare checkout remoto
pulito e commit base, conservare l'immagine precedente per rollback, trasferire
il commit e l'immagine, ricreare solo `frontend` e verificare readiness/route
tramite il proxy. Questo non e un deploy di GaTe al CED. Nessuna migrazione DB,
backfill o modifica a credenziali/configurazione di GAIA e necessaria.

## Lettura guidata per i responsabili — aggiornamento UI

La pagina apre con quattro riepiloghi (ore, giorni con ore, assenze e giorni da
controllare) e schede giornaliere. Colori e parole sono sempre abbinati:
verde per ore registrate, blu per assenza indicata (ferie, permesso, malattia),
grigio per riposo o nessuna ora, giallo per dati/ore mancanti, rosso per assenza
da giustificare. Gli straordinari positivi nel dettaglio sono viola.

La data di riferimento usa Europe/Rome. I giorni futuri restano neutri, con
“Da venire” oppure “Previsto: Ferie” e la causale disponibile. Non aumentano il
contatore “Da controllare”. Oggi senza record mostra “In attesa di dati”. Una
giornata a zero ore non viene interpretata automaticamente come assenza; un
sabato/domenica senza record non viene interpretato come riposo. Ore e causale
insieme restano visibili (“Ore + Permesso”). Nessuna indicazione attesta la
presenza in tempo reale o l'approvazione definitiva della giornata.

Le schede e i riepiloghi si espandono con mouse, tocco, Invio o Spazio, con aiuti
anche senza passaggio del mouse. Il dettaglio tabellare conserva i valori e i
totali originali, espande le sigle delle causali e distingue zero da “—”. La
vista mobile mantiene lo scorrimento orizzontale nella sola tabella. Il nome e
il mese restano visibili nel prospetto; GaTe disabilita la stampa durante il
caricamento, dopo logout e dopo errori, evitando stampe di risultati precedenti.

Calcolo paghe, autorizzazioni, identità e sincronizzazione restano invariati.
Il modulo `presenze-monthly-presentation.ts` è mantenuto allineato fra i due
repository; le fixture verificano anche i casi futuro/oggi, assenza parziale,
causale sconosciuta e dati mancanti. Il gate coverage GaTe include ora anche
questo modulo; la copertura del JS emesso è verificata separatamente da Istanbul.

Validazione UI: 30 test GaTe e 16 test GAIA; 100% statement, branch, funzioni e
righe del perimetro mensile verificato (non del monolite). GAIA: includere in
`VITEST_COVERAGE_INCLUDE` modello, presentazione, page, table, overview e hook
mensile ed eseguire le tre suite `presenze-monthly-*` con soglie per file.


## Operazioni INAZ e buoni pasto — 2026-10-01

GAIA mostra il comando **Sincronizza da INAZ** per il mese e dipendente selezionati,
con stato del job e ultima sincronizzazione riuscita. Usa i worker esistenti e
ricarica il prospetto al completamento. Il dettaglio in Giornaliere consente il
riconoscimento manuale del buono per data; qui la riga Buoni pasto e il riepilogo
mostrano il conteggio canonico 0/1, senza duplicare automatico e manuale.
Causale normalizzata permesso_sindacale rappresentata con PS. Regole e migration:
[implementazione Giornaliere](IMPLEMENTATION_PRESENZE_COLLABORATORI_GIORNALIERE.md#buoni-pasto-manuali-sync-operativa-e-permessi-sindacali--2026-10-01).


## Avventizi senza timbrature — modifica locale del 6 novembre 2026

L'utente ha confermato i 55 avventizi di `AVVENTIZI_INSERVIZIO.xlsx` dal
1° gennaio al 31 dicembre 2026, in attesa delle date dei contratti e rinnovi.
Il nuovo modello `PresenzeEmploymentPeriod` conserva periodi, hash del documento
fonte e autore separatamente da mansioni e assegnazioni turnista. Non vengono
creati o modificati mapping fra identità. I periodi espliciti impediscono il
fallback a un vecchio profilo aperto fuori dalla validità contrattuale.

`avventizio_absence_values` proietta AG e **Assenza di timbrature (Avventizio)**
su giornaliere disponibili di giorni lavorativi trascorsi: teorico positivo,
nessuna timbratura (anche incompleta), nessun lavoro, richiesta o altra assenza
registrata. Riposi, festivi, oggi/futuro e righe mancanti restano distinti.
La proiezione è condivisa da dettaglio, matrice, export e payload GATE e non
modifica la giornaliera INAZ, accredita ore o aumenta le giornate pagate.
Gli errori tecnici restano visibili; il solo residuo OREM viene coperto.
Il teorico è quello della formula GAIA; se GAIA non ha una formula per
l'orario del giorno vale il teorico INAZ (`teo_minutes`), riportato in
`operational_expected_minutes`. Caso guida (9 dicembre 2026): il 2 novembre
2026 con `CBO_3HOP` (orario ridotto di 3 ore per festività) 21 avventizi assenti
restavano senza codice e GATE li mostrava "Da verificare"; ora sono AG.

La migrazione `20261106_1000` è additiva e il downgrade rifiuta una tabella
popolata. Il lotto transazionale rifiuta conflitti di periodo, drift dei mapping
canonici e operatori incoerenti; è stato verificato su PostgreSQL isolato anche
in dry-run, applicazione ripetuta e rollback del dry-run.

Stato: implementazione locale verificata; nessuna migrazione, importazione o
release di questa funzione in produzione. I gate complessivi di coverage e
complessità non sono superati. Evidenze private e piano del lotto in
`/tmp/avventizi-ag-20261106/`; nessuna anagrafica inclusa nella documentazione.

Aggiornamento del 9 novembre: riduzione delle regressioni di complessità da 17
a 2, senza variazioni funzionali; 709 test backend e 600 frontend PASS e coverage
del runtime toccato al 100%. I due incrementi LOC residui mantengono il blocco
non ammesso al rilascio. Metriche, controlli aggiuntivi e limiti in
[Avventizi: complessità e controlli](AVVENTIZI_COMPLEXITY_2026-11-09.md).

Aggiornamento del 9 dicembre: sopra le 3 ore i minuti mancanti degli avventizi
non bloccano la giornata; se INAZ la segna anomala compare un avviso arancione.
Regole in [Avventizi pagati a ora](AVVENTIZI_ORE_LAVORATE_2026-12-09.md).
