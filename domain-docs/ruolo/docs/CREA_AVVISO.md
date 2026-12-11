# Crea avviso

Pagina `/ruolo/crea-avviso`: emette un avviso nuovo, creato in GAIA, per un
contribuente che non ha ancora un avviso nell'anno scelto. Decisioni prese con
l'ufficio il 10 dicembre 2026.

## Passaggi

1. **Contribuente**: ricerca in Anagrafica per codice fiscale, partita IVA o
   nome. Se manca, si crea il soggetto (persona: cognome, nome, codice fiscale con
   carattere di controllo verificato; società: ragione sociale e partita IVA).
   Un codice fiscale o una partita IVA già presenti non creano un doppione: la
   pagina propone il soggetto esistente.
   **Completa anagrafica.** Se al soggetto trovato mancano il codice (fiscale o
   partita IVA), l'indirizzo, il comune o il CAP, la ricerca lo segnala «Da
   completare» e al posto di «Seleziona» offre «Completa». Il modulo parte dai dati
   presenti; per i soggetti importati da Excel senza codice valido propone nome e
   indirizzo della riga originale (audit `xlsx_import_anomaly`). Il codice è
   obbligatorio, l'indirizzo no («Continua senza completare»). Il salvataggio
   aggiorna l'anagrafica di Utenze con audit `manual_updated`; i campi vuoti
   conservano il valore esistente. Da qui non si cambiano il tipo di un soggetto già
   identificato né un codice già valido. Se il codice appartiene a un altro soggetto
   si propone quello esistente. I soggetti da identificare compaiono in fondo alla
   ricerca.
2. **Anno**: qualunque anno tributario, compresi quelli affidati a STEP
   (2018-2021) e all'Agenzia delle Entrate (fino al 2017).
3. **Particelle**: ricerca nel catasto GAIA per comune, foglio e particella.
   Per ogni particella si vedono superficie, distretto, valori dell'utenza irrigua
   dell'anno e disponibilità.
4. **Riepilogo e bozza**: partite per comune, importi per tributo, totale. La
   bozza è salvata solo nella tabella delle bozze: non compare in statistiche,
   Tributi o solleciti finché non viene confermata.
5. **Conferma ed emissione**: vedi sotto.

## Regole

- **Un solo avviso per contribuente e anno, per qualsiasi motivo.** La chiave è
  il codice fiscale (o la partita IVA). Blocca:
  - un avviso nel ruolo dello stesso anno, importato o creato;
  - un'altra bozza attiva;
  - un avviso inCASS dello stesso anno. Senza questo blocco il motore Tributi
    collegherebbe al nuovo avviso importi e partitario dell'avviso inCASS.

  Nel ruolo storico esistono già circa 1.100 coppie codice fiscale/anno doppie:
  la regola è applicativa, senza vincolo di unicità sulla tabella degli avvisi.
- **Particelle non già a ruolo di altri nello stesso anno**, considerando anche
  le bozze attive:
  - la particella intera a ruolo blocca la particella e tutti i suoi subalterni;
  - un subalterno a ruolo blocca quel subalterno e la particella intera; gli
    altri subalterni restano disponibili;
  - il confronto usa comune, foglio, particella e subalterno, con zeri iniziali
    ignorati e subalterno vuoto uguale a nessun subalterno, oppure il
    collegamento della riga del ruolo alla particella catastale.
- Le regole sono ricontrollate alla conferma, sotto lock per anno, e gli importi
  sono ricalcolati con le aliquote in vigore in quel momento.

## Calcolo

| Tributo | Formula |
| --- | --- |
| 0648 manutenzione | imponibile × aliquota 0648 (0 se l'utenza è esente) |
| 0985 istituzionale | imponibile × aliquota 0985 |
| 0668 irrigazione | solo importo manuale (consumo d'acqua), con motivazione |

Imponibile = superficie irrigabile × indice spese fisse. Superficie e indice
vengono dall'utenza irrigua Capacitas dell'anno (batch attivo). Se la particella
non ha utenza, si usa la superficie catastale e l'operatore sceglie l'indice
(0,6 / 1,0 / 1,2). Se mancano sia la superficie irrigabile dell'utenza sia quella
catastale, l'operatore inserisce la superficie irrigabile in mq: il campo compare
solo in quel caso, accetta il punto delle migliaia («1.250» = 1250 mq) e nel
calcolo la superficie è marcata «(operatore)». Gli importi 0648 e 0985 si possono correggere riga per riga
con una motivazione obbligatoria. Arrotondamento al centesimo, metà per eccesso,
per riga.

Le aliquote sono nella tabella **Aliquote per anno**, modificabile da chi ha il
permesso `ruolo.tributi.admin`. Il 2025 è precompilato con i valori del ruolo
Capacitas: 0648 = 0,003042 e 0985 = 0,002172 €/m². Senza aliquote per l'anno
il calcolo si ferma.

## Conferma ed emissione

Alla conferma GAIA:

1. ricontrolla le regole e ricalcola gli importi;
2. scrive un import job `crea-avviso`, l'avviso (codice CNC `GAIA.{anno}.{id}`),
   le partite (codice `G{anno}-{n}`, una per comune) e le particelle collegate
   alla particella catastale;
3. assegna il numero avviso GAIA, mai il numero inCASS;
4. genera il PDF definitivo con partitario e bollettino. Maggiorazioni e
   interessi seguono la regola di calcolo dell'anno, come per gli altri avvisi
   GAIA;
5. registra il documento nel Registro avvisi.

Se la generazione fallisce non resta scritto nulla e la bozza resta modificabile.
L'invio (PEC, email, raccomandata) segue i flussi esistenti. GAIA non scrive
nulla verso Capacitas o inCASS.

## API

Prefisso `/ruolo/crea-avviso`. Lettura con `ruolo.tributi.view`, scrittura con
`ruolo.tributi.manage_status`, aliquote con `ruolo.tributi.admin`.

| Metodo | Percorso | Uso |
| --- | --- | --- |
| GET, PUT | `/aliquote`, `/aliquote/{anno}` | aliquote per anno |
| GET, POST | `/soggetti?q=`, `/soggetti` | ricerca e creazione contribuente |
| GET | `/soggetti/{id}/anagrafica` | dati attuali o proposti per il completamento |
| PUT | `/soggetti/{id}` | completamento dell'anagrafica |
| GET | `/soggetti/{id}/verifica?anno=` | regola un avviso per anno |
| GET | `/particelle?anno=&comune=&foglio=&particella=` | particelle e disponibilità |
| POST | `/calcolo` | calcolo senza salvare |
| GET, POST | `/bozze`, `/bozze` | elenco e creazione bozze |
| GET, PUT, DELETE | `/bozze/{id}` | lettura, modifica, scarto |
| POST | `/bozze/{id}/conferma` | conferma ed emissione |
| GET | `/bozze/{id}/documento` | PDF emesso |

## Dati

- `ruolo_crea_avviso_rates`: aliquote per anno.
- `ruolo_crea_avviso_notices`: bozze e avvisi creati, con input, calcolo,
  operatore, avviso e documento collegati. Un indice unico parziale impedisce due
  bozze o avvisi attivi per lo stesso codice fiscale e anno.
- Migration `20261210_1800_ruolo_crea_avviso`.

## Verifica (10 dicembre 2026)

- Test backend `tests/ruolo/crea_avviso`: coverage statement e branch 100% su
  tutti i runtime della sezione e su `routes/crea_avviso_routes.py`. Migration
  verificata in round-trip su SQLite e, con `GAIA_TEST_POSTGRES_URL`, su
  PostgreSQL (indice unico parziale e lock per anno).
- Test frontend `tests/unit/ruolo-crea-avviso-*`: 27 test, coverage 100% su
  statement, branch, funzioni e righe dei runtime nuovi; typecheck ed ESLint
  senza errori.
- Contro-test a mutazione: 14 mutazioni, tutte rilevate dai test. Backend
  (10): regola dei subalterni in entrambe le direzioni; regola un avviso per
  anno su ruolo, bozze e inCASS; esenzione 0648; arrotondamento; conflitti
  particelle in bozza; ricontrollo alla conferma; rollback API. Frontend (4):
  indice obbligatorio, motivazione obbligatoria, permessi di scrittura e di
  amministrazione aliquote.
- Complessità: `complexity-ratchet` contro il merge-base senza findings e
  nessuna violation di livello errore. Restano warning:
  - parametri: `calculation.compute` (5), `eligibility.search_parcels` (6) e
    la route `search_parcels` (5);
  - `NewSubjectForm`: 51 righe;
  - `usePreview`: ciclomatica 10.

  Il validatore `SubjectCreate` è passato da ciclomatica 12 e cognitiva 15 a
  3 e 3. Baseline non sincronizzata: `baseline-verify` era già non
  riproducibile su main e `complexity check` segnala una regressione legacy
  preesistente in `cumulative-notice-editor.tsx`, estranea a questa modifica.
