# Matrice di validazione

I nomi dei comandi sono target desiderati. Durante l'audit Hermes deve verificare
quelli esistenti e implementare/documentare quelli mancanti senza rompere il
Makefile corrente.

## Fase 1

| Area | Verifica | Evidenza richiesta |
| --- | --- | --- |
| Repository | branch, SHA e working tree | output sintetizzato in `PROGRESS.md` |
| Scope | file inclusi/esclusi per runtime | conteggi per backend, frontend e worker |
| Parser | Python e JS/TS realmente parsati | fixture e test verdi |
| Schema | output normalizzato stabile | JSON con `schema_version` |
| Baseline | generazione riproducibile | due generazioni identiche salvo timestamp normalizzato |
| Read-only | check non modifica file | working tree invariato dopo il check |
| Regressione | nuova violation fallisce | fixture, exit code `1` |
| Legacy | invariato passa, peggiorato fallisce | fixture per entrambi |
| Matching | rename/fingerprint/ambiguita | test, ambiguita con exit code `2` |
| Eccezioni | valida/scaduta/larga | test e messaggi espliciti |
| CLI | codici `0/1/2` | test end-to-end |
| Tooling | lint e test interni | `make quality-test` o equivalente |
| Applicazione | nessuna nuova failure | test mirati e confronto baseline |
| Documentazione | comandi e recovery | documenti aggiornati |
| CI | proposta non bloccante | diff o piano esplicito |

`make quality-test` deve eseguire tutti i file sotto `tests/code_quality`, non
un sottoinsieme nominato manualmente.

### Coverage del tooling CLI

I test CLI eseguono lo scanner in subprocess: una misura solo in-process
non rappresenta il file completo. Per la verifica locale full-file creare
una configurazione temporanea, senza cambiare scope o gate CI:

```bash
coverage_config=$(mktemp /tmp/gaia-quality-coverage.XXXXXX)
printf '[run]\nbranch = True\nsource = tools/code_quality,scripts\npatch = subprocess\nparallel = True\n[report]\ninclude =\n    */tools/code_quality/*\n    */scripts/patch_graphify_force_pruning.py\n' > "$coverage_config"
COVERAGE_FILE=/tmp/gaia-quality.coverage python3 -m pytest -q tests/code_quality \
  --cov=tools/code_quality --cov=scripts --cov-config="$coverage_config" --cov-branch \
  --cov-report=term-missing --cov-report=json:/tmp/gaia-quality-coverage.json \
  --cov-fail-under=100
```

Richiede pytest-cov e Coverage con supporto `patch = subprocess`. I report
devono includere il runtime `complexity.py`, senza warning `no-data-collected`
o `module-not-imported`; verificare sia statement sia branch nel JSON.
Il perimetro include anche la patch locale `patch_graphify_force_pruning.py`;
il filtro report temporaneo seleziona questi runtime, non cambia lo scope CI
o la policy del repository. La suite contiene inoltre i contratti Make della
cache bytecode isolata e la caratterizzazione del pruning senza API esterne.

## Ratchet ordinario

| Gate | Deve dimostrare |
| --- | --- |
| Merge-base | commit base e baseline versionata disponibili |
| Baseline autorevole | confronto con la baseline del merge-base |
| Baseline corrente | riproducibile dopo la sincronizzazione |
| Codice nuovo | nessuna nuova violation error-level |
| Legacy | nessuna metrica callable o file gia in debito peggiorata, salvo lo scambio LOC `+1..+3` con riduzione di `cognitive`/`cyclomatic` (decisione utente 2026-10-24, vedi `METRICS_AND_BASELINE.md`), la crescita della LOC file fatta solo di righe di import top-level (decisione utente 2026-10-24, `file_loc_import_lines`) e lo scambio LOC file `+1..+5` righe non-import con un callable uscito dalla fascia error e `cognitive_sum`/`cyclomatic_sum` del file in calo, evidenza calcolata sul sorgente al base ref (decisione utente 2026-10-25, `file_loc_complexity_trade`), tutti elencati in `tolerated`. I pareggi fra callable anonimi chiusi per assegnamento (decisione utente 2026-11-06, `anonymous_assignment_settled`, K1171) non sono tolleranze di crescita: vanno letti in `tolerated` con la prova dell'assegnamento. Dal 2026-11-07 (K1214) l'assegnamento puo abbinare un render callback a un callback anonimo baseline di altro nome uscito senza controparte da cui proviene il suo contenuto (campo `exits`), solo se nessuna metrica primaria cresce rispetto a quella voce |
| Coverage | policy GAIA rispettata sui file runtime modificati |
| Style | file Python toccati conformi a `docs/CODE_STYLE.md` e `make style-ratchet` |
| Scope | nessun ampliamento silenzioso delle esclusioni |

## Singolo hotspot

| Gate | Deve dimostrare |
| --- | --- |
| Test di caratterizzazione | comportamento prima e dopo invariato |
| Lint/formatter | `make lint-backend` / `make lint-frontend` verdi nel perimetro; nessun nuovo errore di stile |
| Coverage | 100% dei file runtime modificati secondo policy GAIA |
| Complexity check | nessuna nuova violation o peggioramento |
| Metriche prima/dopo | riduzione reale di almeno una metrica primaria |
| Aggregati | debito non spostato in wrapper o file adiacenti |
| Type-check/build | frontend valido se coinvolto |
| Diff review | nessuna modifica opportunistica o file estraneo |
| Progress | evidenze e debito residuo registrati |

## Sequenza di verifica suggerita

```text
make quality-test
make complexity-report
make complexity-check
make complexity-ratchet BASE_REF=main
make complexity-baseline-verify
```

Aggiungere poi i comandi applicativi realmente pertinenti. Non usare questa
sequenza come prova che i target esistono prima di averli implementati.

## Matching con provenance R16

I contratti in `tests/code_quality/test_complexity_r16_provenance.py` coprono
provenance reale Python/JS, uscita CLI `0/1/2`, commit/sorgenti/report stale o
malformati, replacement refs Git, hunk invalidi, callback duplicate/spostate,
ownership condivisa e snapshot alternati con metriche identiche. Le prove
rifiutate restano memorizzate nel singolo confronto; il successivo confronto
rilegge i sorgenti. Nessun test preesistente viene indebolito.

Eseguire l'intera suite `tests/code_quality`, non solo il nuovo file. Il
runtime `complexity.py` richiede coverage statement/branch full-file `100%`,
con `patch = subprocess` per le invocazioni CLI effettive, zero nuove esclusioni.
Il replay R16 deve preservare il contesto globale, i byte candidato congelati
e la baseline immutabile; il controtest di regressione deve continuare a
fallire. Documentare separatamente PASS del matcher e mancata certificazione
runtime del candidato. Non cambiare soglie o baseline per validare il fix.

## Matcher posizionale R39

Eseguire anche `tests/code_quality/test_complexity_positional_provenance.py`
come parte dell'intera suite, mai al posto dei contratti preesistenti. Il file
tooling completo richiede coverage statement/branch `100%` con subprocess,
zero nuove esclusioni. Verificare la disponibilita effettiva di Babel nel
worktree prima della suite; un link ignorato alle dipendenze gia installate
non autorizza modifiche a package o policy. Ogni tentativo fallito conserva
argv/log/exit/coverage e freeze distinto, senza overwrite o retry ciechi.

Replay R37: report globale completo e byte candidato congelati restano esterni;
confrontare separatamente locale e globale. Il vero controtest deve modificare
il corpo sorgente, riscansionare il file intero e continuare a rilevare gli
incrementi PRIMARY sotto soglia. Una contraddizione source-backed non risolvibile
resta exit `2`, con provenienza del path rispetto a main documentata. Non
attribuirla automaticamente alla change o alle trenta divergenze storiche.
PASS del replay del matcher non equivale ad ammissione runtime della UI.

## Matcher callable aggiunte R109M

`tests/code_quality/test_complexity_wholly_added_ownership.py` usa repository
git reali, `source_commit` della baseline e `added_lines_since`: non scegliere
a mano le righe aggiunte. Una callable interamente aggiunta perde il proprietario
indovinato solo se lo snapshot sorgente validato prova che quel proprietario, e
ogni gemello con lo stesso fingerprint, sopravvive altrove con stesso nome,
fingerprint e span mappato senza buchi. Poi vale solo l'eliminazione: un unico
omonimo non spiegato e non rivendicato da un'altra callable corrente e il
proprietario, una sola volta; zero o piu la rendono nuova; mai una nuova
scelta per prossimita di riga. Senza snapshot verificabile resta il
comportamento precedente. Tenere verdi i controesempi delle review (riscritture
one-liner, setter Python, decoratori, cancellazioni interne, rinomina antenato,
gemelli identici): una differenza rispetto a HEAD e ammessa solo quando il
proprietario di HEAD e provato sopravvissuto. Coverage tooling full-file `100%`
con subprocess come sopra.

## Verifiche manuali obbligatorie

- controllare il diff della baseline;
- controllare che eccezioni nuove siano strette e motivate;
- controllare API/router per ordine e semantica invariati;
- controllare componenti React per effetti e dipendenze hook invariati;
- controllare transazioni, retry e concorrenza nei servizi/worker;
- controllare che i test non siano stati rimossi, saltati o indeboliti;
- controllare eventuali aggiornamenti Graphify richiesti da `AGENTS.md`.

## Contratto del target worker — 2026-10-21

`make test-worker` esporta `backend:worker:root` prima del `PYTHONPATH`
ereditato, mantenendo la precedenza dei primi due percorsi. Non richiede un
workaround esterno per `scripts.sister_autosync_efficiency`. Le impostazioni
applicative e le dipendenze di test restano prerequisiti separati.

`tests/code_quality/test_worker_make_pythonpath.py` verifica la ricetta Make
reale su fixture sintetiche: percorso ereditato assente, vuoto o personalizzato,
spazi nei percorsi, namespace scripts, precedenza, ordinamento dei file test,
argomenti coverage invariati, aggregazione e cleanup dopo successo/primo errore.
Non certifica segnali, errori di aggregazione o contenuti dei report reali.
La suite worker reale resta una verifica distinta e obbligatoria.

Per esecuzioni isolate usare un interprete privato e report esterni tramite
`WORKER_PYTHON`, `WORKER_COVERAGE_JSON`, `WORKER_COVERAGE_XML`; configurare
`DATABASE_URL` e `JWT_SECRET_KEY` sintetici, senza caricare dati di produzione.
Usare un `TMPDIR` breve (es. una directory propria sotto `/tmp`) per evitare il
limite di lunghezza dei socket Unix di Chrome. Non cambiare test o soglie per
aggirare failure ambientali. Nessun runtime applicativo o baseline cambia con
questa correzione del percorso di import.

## Reporting delle failure

Separare sempre:

1. failure preesistenti riprodotte sul commit base;
2. flaky riprodotti;
3. failure causate dal diff corrente;
4. verifiche non eseguibili per dipendenze o servizi mancanti.

Una verifica non eseguita non equivale a una verifica superata.

## Definition of done del programma iniziale

La Fase 1 e completa solo se:

- perimetro e tool sono reali e documentati;
- baseline e report sono versionati e riproducibili;
- il controllo differenziale e testato;
- una regressione coordinata con una nuova baseline viene bloccata usando la
  baseline del merge-base;
- le soglie file-level sono applicate e testate;
- il check e read-only;
- l'update non puo assorbire regressioni;
- i nuovi test passano;
- nessun refactoring applicativo e stato incluso;
- `PROGRESS.md` contiene il Checkpoint 1 e le decisioni da approvare.

Il gate CI diventa bloccante solo in una change successiva al merge della
fondazione, quando la baseline esiste gia nel branch di destinazione.

La Fase 2 e completa solo se:

- un workflow code-quality dedicato usa `fetch-depth: 0`;
- PR e push usano rispettivamente il base SHA e `github.event.before`;
- tutta `tests/code_quality` viene eseguita in CI;
- il dependency graph Babel e disponibile allo scanner;
- `complexity-ci-gate` passa realmente contro una baseline al merge-base;
- backend, frontend e worker non vengono modificati dalla change di attivazione.
