# Metriche, soglie e baseline

Le soglie seguenti sono una configurazione iniziale da validare sulla prima
scansione. Il debito legacy non deve bloccare l'introduzione del sistema; nuove
violazioni e peggioramenti devono invece essere rilevati subito.

## Soglie iniziali per callable

| Metrica | Warning | Errore |
| --- | ---: | ---: |
| Complessita ciclomatica | 10 | 15 |
| Complessita cognitiva | 15 | 25 |
| Righe effettive | 50 | 80 |
| Profondita di annidamento | 4 | 5 |
| Parametri | 5 | 7 |

## Soglie iniziali per file o componente

| Metrica | Warning | Errore |
| --- | ---: | ---: |
| Righe effettive per file | 500 | 800 |
| `useState` per componente/hook | 10 | 20 |
| `useEffect` per componente/hook | 5 | 8 |

Le soglie LOC per file sono segnali secondari. Un file grande ma dichiarativo
non equivale a una funzione ad alta complessita cognitiva. Il ranking deve dare
priorita a complessita, nesting, densita, frequenza di modifica e rischio.
Le soglie file sono comunque calcolate e versionate: una nuova violation
error-level fallisce e il debito file legacy gia sopra warning non puo crescere.

## Regole di valutazione

### Codice nuovo

- warning: report non bloccante;
- errore: fallimento del gate differenziale;
- nessuna eccezione automatica.

### Codice legacy invariato

- puo restare sopra soglia se registrato in baseline;
- deve essere visibile nel report;
- non blocca per il solo fatto di essere legacy.

### Codice legacy modificato

- nessuna metrica primaria puo peggiorare;
- il debito aggregato dei file coinvolti non puo aumentare;
- una nuova violation fallisce anche se il massimo del file diminuisce;
- un miglioramento rimuove o riduce la relativa voce di baseline.

#### Scambio LOC legacy (decisione utente 2026-10-24)

Unica eccezione alla regola "nessuna metrica primaria puo peggiorare", applicata
da `compare()` in `tools/code_quality/complexity.py` (`legacy_loc_trade`). Per
un callable risolto in baseline una crescita di `loc` e tollerata solo se:

- il delta `loc` e compreso fra `+1` e `+3`;
- nello stesso callable `cognitive` oppure `cyclomatic` scende rispetto alla
  baseline;
- nessun'altra metrica primaria (`cyclomatic`, `cognitive`, `nesting`,
  `params`) sale;
- il nuovo valore `loc` resta sotto la soglia error (80) e non cambia fascia di
  severita rispetto alla baseline (sotto warning resta sotto 50, in warning
  resta in 50..79). Scelta conservativa: un callable gia error-level per `loc`
  non puo crescere, e nessuna crescita tollerata crea una nuova violation
  warning o error.

In ogni altro caso la crescita resta `legacy_metric_regression` (es. `+4`;
`+1` senza riduzione; `+1` con `cognitive` giu ma `params` su produce finding
sia su `params` sia su `loc`). I finding a livello file
(`legacy_file_metric_regression`), il matching baseline e le regole sul codice
nuovo non cambiano. Lo scambio non e una riduzione: la slice resta classificata
con le regole ordinarie, dichiarando delta `loc` e metriche scese.

Il tollerato e visibile: `complexity.py ratchet` aggiunge all'output la lista
informativa `tolerated` (voci `reason: legacy_loc_trade` con `path`, `symbol`,
`metric` (sempre `loc`), `baseline`, `value`, `delta` e `reduced`, mappa metrica -> delta negativo), che
non cambia l'exit code. La stessa regola vale per `check`, `changed` e per il
controllo di `complexity-baseline`, cosi la baseline puo sincronizzare uno
scambio gia accettato dal ratchet.

#### LOC file senza righe di import (decisione utente 2026-10-24)

Decisione utente: "Escludi righe import". Su un file gia oltre la soglia LOC
file (warning 500), toccarlo obbliga lo style gate a correggere gli I001
preesistenti e `ruff` spezza gli import su piu righe; la crescita che ne nasce
non e codice. `compare()` (`legacy_file_findings` / `file_loc_tolerance` /
`file_loc_snapshot_deltas` in `tools/code_quality/complexity.py`) tollera una
crescita di `loc` a livello file solo se:

- la LOC del file al netto delle righe di import non cresce. Righe di import
  sono solo quelle occupate per intero da dichiarazioni di modulo: Python
  `import`/`from ... import` figli diretti del modulo (parentesi multilinea
  incluse); TS/JS `import ... from`, `export ... from` ed `export * from` al top
  level (modalita `--import-loc` di `js_ast_metrics.mjs`). Import dentro
  funzioni, classi o blocchi (`if`, `try`, `TYPE_CHECKING`) e righe condivise
  con altro codice (es. `import x; y = 1`) restano codice;
- entrambi i sorgenti sono leggibili e riproducono la LOC registrata: la
  baseline e riletta con `git show <baseline.source_commit>:<path>`, il corrente
  da `source_paths` o dal working tree; i conteggi usano le stesse regole della
  LOC riportata;
- la fascia di severita LOC del file non cambia (warning resta warning). Un
  file gia in fascia error (>= 800) puo quindi crescere di sole righe di import
  restando in fascia error (es. `block_service.py` 829 -> 836 con lo split I001
  di R572).
- le righe sono contate con lo stesso criterio di a-capo del parser: se il
  sorgente contiene separatori che `str.splitlines()` usa ma `ast` no
  (`\x0b`, `\x0c`, `\x1c`-`\x1e`, `\x85`, U+2028, U+2029) o, in TS/JS,
  separatori che Babel usa ma l'array di righe del helper no (`\r` isolato,
  U+2028, U+2029), non c'e tolleranza (finding; `--import-loc` esce con 2).

Comportamento conservativo: se il `source_commit` della baseline non e uno SHA
valido, non contiene il file, la LOC riletta non coincide con quella registrata
(es. baseline sincronizzata dopo il commit di origine), il sorgente corrente non
coincide con il report, o il parser TS/JS segnala errori recuperati, la crescita
resta `legacy_file_metric_regression`. Una crescita mista resta finding se la
parte non-import cresce (salvo lo scambio LOC file descritto sotto); il
matching baseline non cambia.

La metrica `loc` riportata, le soglie, gli altri metric file (`useState`,
`useEffect`) e i callable (per i quali resta solo lo scambio K581) non
cambiano. Il tollerato compare in `tolerated` con `reason:
file_loc_import_lines`, `path`, `metric` (`loc`), `baseline`, `value`, `delta`
e `import_delta` (righe di import aggiunte), senza cambiare l'exit code.
Come per lo scambio K581, la regola vale per `ratchet`, `check`, `changed` e per
il controllo di `complexity-baseline` (tutti passano da `compare()`): la
baseline puo quindi sincronizzare una crescita della LOC file fatta di sole
righe di import gia accettata dal ratchet.

#### Scambio LOC file (decisione utente 2026-10-25)

Decisione utente: "Scambio LOC file". Dopo la regola sulle righe di import, un
file gia in violation LOC a livello file non poteva crescere di nessuna riga
non-import, neppure quando la change toglieva un callable dalla fascia error
(es. un helper estratto che aggiunge 2-4 righe al file). `compare()`
(`file_loc_tolerance` / `file_complexity_trade` in
`tools/code_quality/complexity.py`) tollera per `legacy_file_metric_regression`
sulla sola metrica `loc` una crescita solo se:

- la crescita al netto delle righe di import top-level (`non_import_delta`) e
  compresa fra `+1` e `+5`. Le righe di import sono escluse prima, con lo
  stesso metodo, le stesse guardie sugli a-capo e la stessa rilettura dei
  sorgenti della regola precedente (baseline via
  `git show <baseline.source_commit>:<path>`, LOC registrata riprodotta); una
  crescita fatta solo di import (`non_import_delta <= 0`) resta
  `file_loc_import_lines`;
- l'evidenza di complessita e attribuita alla sola change: le metriche correnti
  sono confrontate con quelle del sorgente del file al base ref, rianalizzato
  con lo stesso analizzatore del report (`git show <commit>:<path>`, poi
  `scan_python`/`scan_js`), non con i numeri della baseline versionata, che puo
  essere stale (es. `anomalie.py`, gia rifattorizzato dopo il `source_commit`
  della baseline). Il commit e il merge-base per `ratchet` e `changed`; `check`
  e `baseline`, che non hanno un base ref, usano il `source_commit` della
  baseline (per `baseline` e esattamente il tratto che viene sincronizzato).
  Sono accettati solo SHA completi a 40 caratteri;
- i callable sono abbinati per nome fra sorgente al base ref e corrente. Un nome
  ripetuto e ammesso solo se il gruppo e invariato (stesse metriche primarie
  prima e dopo, nessuna evidenza); ogni altra ripetizione e ambigua;
- almeno un callable presente in entrambi esce dalla fascia error: al base ref
  `cognitive` o `cyclomatic` era `>=` della soglia error e ora quella stessa
  metrica e sotto soglia error;
- la somma di `cognitive` e quella di `cyclomatic` dei callable del file
  scendono entrambe rispetto al sorgente al base ref;
- nessun callable del file entra nella fascia error su nessuna metrica primaria
  (`cyclomatic`, `cognitive`, `loc`, `nesting`, `params`): un callable assente
  al base ref conta come nuovo; un callable gia in error al base ref sulla
  stessa metrica non blocca lo scambio;
- la fascia di severita LOC del file non cambia (warning resta warning, error
  resta error).

Ogni dubbio resta finding (fail-closed): sorgente di baseline assente o non
coerente, a-capo ambigui, sorgente al base ref assente o non analizzabile, base
ref non verificabile, identita dei callable ambigua, `+6` o piu righe non-import, nessun callable uscito dalla fascia
error, uno dei due aggregati invariato o in salita, nuova violation error in un
callable del file, cambio di fascia. Le altre metriche file (`useState`,
`useEffect`) non sono mai tollerate; i callable restano governati solo dalle
regole esistenti (K581 resta l'unica tolleranza per i callable, e i finding
callable della stessa change restano tali); soglie, metriche riportate e
matching baseline non cambiano. Lo scambio non e una riduzione: la slice resta
classificata con le regole ordinarie.

Il tollerato compare in `tolerated` con `reason: file_loc_complexity_trade`,
`path`, `metric` (`loc`), `baseline`, `value`, `delta` (crescita totale, import
inclusi, rispetto alla baseline), `non_import_delta` (rispetto alla baseline),
`callables_out_of_error` (simboli usciti dalla fascia error nella change),
`cognitive_sum_delta` e `cyclomatic_sum_delta` (entrambi negativi, rispetto al
sorgente al base ref), senza cambiare l'exit code. Fascia LOC e limite `+5`
restano misurati sulla baseline come la regola sulle righe di import. Come K581 e la regola sulle righe di
import, vale per `ratchet`, `check`, `changed` e per il controllo di
`complexity-baseline` (tutti passano da `compare()`): la baseline puo quindi
sincronizzare uno scambio LOC file gia accettato dal ratchet.

## Schema minimo della baseline

La baseline deve contenere almeno:

```json
{
  "schema_version": 2,
  "generated_at": "ISO-8601",
  "source_commit": "git-sha",
  "engines": {
    "python": {"name": "...", "version": "..."},
    "javascript": {"name": "...", "version": "..."}
  },
  "scope": {"include": [], "exclude": []},
  "files": {}
}
```

Ogni callable registra:

- percorso normalizzato;
- nome qualificato;
- tipo;
- fingerprint strutturale;
- posizione secondaria;
- metriche;
- violation attive.

Il formato reale puo aggiungere campi, ma non puo omettere provenance, versioni
dei motori e identita strutturale.

Il rapporto registra il percorso assoluto del checkout in `provenance.repo_root`.
`baseline-verify` ammette directory di checkout diverse e confronta i percorsi
relativi dei file, il perimetro, i callable e le metriche. La riproducibilità è
verificata sia su una seconda directory sia con una variazione reale del sorgente.

## Matching

Ordine:

1. stesso percorso e nome qualificato;
2. rename Git confermato;
3. fingerprint AST compatibile;
4. nome qualificato unico proveniente da un path rimosso, per split modulari
   che richiedono alias o accessi attributo equivalenti;
5. posizione come tie-breaker.

Il matching tramite fingerprint tra percorsi diversi considera soltanto
candidati baseline il cui percorso di origine non e piu presente nel report
corrente. Il riuso di una forma AST comune in un file nuovo non deve essere
scambiato per un rename quando le sorgenti originali esistono ancora.

Nel worktree locale, le righe aggiunte comprendono anche i file non tracciati
restituiti da `git ls-files --others --exclude-standard`. `git diff` da solo
non include quei file. Questo consente al matcher di classificare come nuovo
un callable interamente aggiunto quando il matching resta ambiguo, senza
indebolire le soglie: le sue violation error-level continuano a fallire.
I file ignorati non entrano nel calcolo; il fallback non autorizza move o
regressioni e non modifica la baseline.

Se due candidati sono equivalenti, uscita `2` e messaggio di configurazione.
Non scegliere il candidato piu vicino in silenzio.

Per un gruppo con stesso path, nome e fingerprint, il confronto puo provare
l'assenza di regressioni senza assegnare identita individuali: il multinsieme
delle tuple di metriche correnti deve essere un sottoinsieme di quello baseline.
Ogni occorrenza corrente consuma un'occorrenza distinta della stessa tupla:
sono ammesse rimozioni di duplicati invariati, non il riuso della stessa voce
per piu callable. Metriche diverse o molteplicita maggiori non godono di questa
equivalenza; continuano il matching ordinario e la gestione delle ambiguita.
Questa regola non abilita matching fra path o nomi diversi.

Un gruppo puo anche crescere per callable interamente aggiunti nel diff:
in quel caso tutte le occorrenze non aggiunte devono riprodurre esattamente
il multinsieme completo delle metriche baseline. Solo allora gli invariati
sono equivalenti come gruppo e le aggiunte restano codice nuovo, senza
ereditare metriche legacy, anche se path/nome/fingerprint/riga coincidono
con una voce baseline. Aggiunte parziali, survivor mancanti o metriche
diverse non beneficiano di questa estensione; proseguono nel matching
ordinario. Le violation error-level del codice aggiunto continuano a fallire.

Il fallback per nome qualificato tra path diversi si applica solo quando il
path baseline non esiste piu nel report corrente e il candidato e unico sia
nella baseline sia nel report corrente. I nomi sintetici `<callback>` e
`<anonymous>` non identificano ownership e non possono usare questo fallback:
una nuova `useEffect[0]<callback>` GIS non e un move di una callback wiki rimossa.
Il matching per fingerprint resta disponibile per move strutturalmente identici. Se
piu path rimossi espongono lo stesso nome, il matcher non sceglie: il callable
resta nuovo e le normali soglie error-level continuano ad applicarsi. Anche un
move riconosciuto conserva il confronto completo delle metriche legacy, quindi
non autorizza regressioni o debt laundering.

## Provenance sorgente per ambiguita residue — R16

Il resolver ordinario conserva priorita, fingerprint, multinsiemi, prenotazioni
e fallback esistenti. Una sua ambiguita puo essere risolta soltanto con prova
aggiuntiva dai sorgenti, senza modificare baseline o scegliere il candidato
piu vicino: il commit sorgente e `baseline.source_commit`, non necessariamente
il merge-base da cui si legge il JSON autorevole.

Si leggono byte Git immutabili senza replacement refs e byte correnti, quindi
si riscansionano entrambi. L'intero multinsieme di callable del path deve
corrispondere a identita, span, fingerprint e metriche dei report forniti.
Un diff Git zero-context verificato sui byte mappa soltanto righe invariate;
entrambi i confini devono corrispondere allo stesso span baseline e avere
contesto esterno invariato e univoco. Senza tale prova resta exit `2`.

La prova rifiuta span monoriga, confini/contesto modificati, ownership multiple,
consumatori duplicati e owner gia reclamati dal resolver ordinario. Ogni
confronto conserva uno snapshot coerente per path, comprese le prove rifiutate,
e un registro locale degli owner utilizzati. Nessuna cache globale o identita
trasferita tramite metadati diff del chiamante.

Il parametro Python keyword-only `source_paths` permette diagnosi exterior
con sorgenti esatti senza applicarli al checkout; non accetta identita o mapping.
Il medesimo binding tramite scansione si applica a questi byte. Un confronto
exterior PASS non certifica equivalenza funzionale o coverage del candidato.
I normali controlli di regressione restano attivi dopo il matching provato.

## Posizione contraddetta dai sorgenti — R39

La correzione candidata R39 riguarda soltanto un owner posizionale di un gruppo
con nome duplicato e fingerprint diverso, dopo le prenotazioni ordinarie. Non
modifica il resolver diretto o la prova R16 a due confini. Lo snapshot Git/AST
completo del path deve validare entrambi i report prima che un header multilinea
invariato possa contraddire positivamente la posizione dell'owner selezionato.

Un owner alternativo richiede due fence esterne invariate, univoche e ordinate,
un solo owner/consumer compatibile nell'intervallo e start mappato corrispondente.
Gli antenati compatibili sovrapposti non vengono scartati; i peer sui confini
chiusi impediscono la prova. Prenotazioni, multinsiemi consumati e ledger locale
impediscono il riuso. Le metriche non scelgono l'identita: tutti i confronti
PRIMARY restano attivi, anche sotto soglia. Contraddizione provata senza owner
dimostrabile produce exit `2`, non il riuso dell'owner smentito.

Il fallback legacy senza header mappato o senza sorgenti validati resta un
limite preesistente, non una nuova certificazione universale dell'identita.
Replay globale exit `2` e ratchet locale exit `0` sono risultati distinti; la
correzione del matcher non certifica il comportamento di un candidato UI esterno.
Ammissione R39 confermata da final/root indipendenti nel registro della campagna;
nessuna baseline o soglia viene aggiornata per assorbire divergenze.

## Ambiguita risolta dal contesto sorgente — R146

Quando il matching resta `ambiguous_identity` per un pareggio di distanza, lo
snapshot sorgente validato puo risolvere l'owner soltanto se il contesto lo
prova: fence invariate e mappate attorno al callable, un solo candidato
compatibile non prenotato e nessun fratello non rivendicato in grado di
contendere l'owner. Le metriche non scelgono mai l'identita; i pareggi non
dimostrabili restano exit `2`. L'owner risolto e soggetto al controllo del
budget condiviso (R147) e a tutti i confronti di regressione.

## Budget condiviso fra callable correnti — R147

Dopo la risoluzione ordinaria, se due o piu callable correnti risolvono allo
stesso callable baseline (o il fingerprint dell'owner resta detenuto da un
gruppo di gemelli equivalenti), il budget non puo essere prestato in silenzio.
Il detentore e l'unico condivisore la cui prima riga, nello snapshot sorgente
validato, mappa sulla prima riga dell'owner e non risulta aggiunta nel diff.
Ogni altro condivisore viene valutato anche come callable nuovo; senza
detentore provato, soltanto i condivisori interamente aggiunti. Il confronto
con l'owner resta sempre attivo, cosi un one-liner modificato non perde il
ratchet; nessun owner nuovo viene scelto. Il controllo aggiunge soltanto
finding `new_callable_violation`: exit `2` e confronti esistenti invariati.

Limiti noti: con prima riga dell'hotspot modificata e ultima riga allineata
dal diff all'aggiunto, il prestito resta possibile (preesistente). Un hotspot
riscritto su ogni riga con un fratello omonimo aggiunto nella stessa change
puo fallire come nuovo (fail-closed); separare l'aggiunta in un'altra change.

## Pareggio di identita fra callback omonime — K815 (decisione utente 2026-10-26)

Se, dopo R16/R39/R146, il matching resta `ambiguous_identity` per un callable
anonimo o una callback (per esempio `useEffect[0]<callback>`), il ratchet non
sceglie un owner: prova a chiudere il pareggio per l'intero gruppo di callable
con stesso path e nome, su uno snapshot sorgente validato (`source_commit`
verificabile e scansione dei due snapshot identica ai report). Senza snapshot
valido il rifiuto resta. La regola entra solo dove il matcher precedente dava
exit `2`: gli esiti `0` e `1` non cambiano.

1. **Callable conservati.** Un callable corrente il cui span si mappa riga per
   riga, nel diff validato, sullo span di un callable baseline con lo stesso
   fingerprint e conservato. I conservati dividono i due snapshot in slot
   ordinati, uguali da entrambi i lati (il mapping del diff e monotono).
2. **Identita provata dal contenuto.** Un callable corrente modificato e lo
   stesso callable baseline modificato solo se valgono tutte le condizioni:
   - almeno una riga e invariata nel diff, sta dentro entrambi gli span e ha un
     testo presente in un solo span omonimo per snapshot, conservati compresi;
   - nessuna riga del corrente presente in un altro span baseline modificato
     manca all'owner;
   - nessuna riga dell'owner presente in un altro span corrente modificato
     manca al corrente;
   - stesso slot;
   - nessun altro callable modificato del lato opposto ha il fingerprint di uno
     dei due;
   - il corrente non e interamente aggiunto nel diff dal merge-base;
   - il corrente non ha violation error-level non eccettuate: una riscrittura
     che conserva una riga non eredita mai un budget error-level.

   Le condizioni rendono l'abbinamento iniettivo. La coppia viene poi
   confrontata come ogni owner: una crescita produce
   `legacy_metric_regression` (exit `1`), si applica K581.
3. **Pareggio irrilevante.** Ogni altro callable corrente modificato potrebbe
   discendere da qualsiasi callable baseline modificato non provato, oppure
   essere nuovo. Il pareggio si chiude solo se:
   - ogni slot contiene al massimo un callable non provato per lato, oppure le
     tuple di metriche correnti dello slot sono un sotto-multinsieme di quelle
     baseline dello slot (ogni corrente consuma una tupla identica distinta, come
     per i gruppi equivalenti);
   - un fingerprint portato da un solo callable non provato per lato tiene i
     due nello stesso slot;
   - per **ogni** assegnazione possibile nessuna metrica primaria cresce: ogni
     corrente non provato e `<=` ogni baseline non provato su tutte le metriche
     PRIMARY, senza tolleranza K581;
   - nessun corrente non provato ha violation error-level non eccettuate.

   Questi callable non ricevono un owner: il verdetto e lo stesso per ogni
   identita.

Se un passo fallisce, il finding resta `ambiguous_identity` (exit `2`). Ogni
chiusura compare nella lista `tolerated` con reason `identity_tie_settled`,
path, simbolo, numero di conservati, coppie provate `[riga corrente, riga
baseline]` e numero di callable chiusi come irrilevanti. Baseline, soglie ed
eccezioni non cambiano. Il ratchet resta read-only.

Restano exit `2` (test `tests/code_quality/test_complexity_identity_tie.py` e
harness avversariale K815, che comprende tutti gli scenari T01):

- scambi di slot con crescita, compreso il controesempio T01
  `v3_swap_dup_among_homonyms`: righe duplicate in un terzo omonimo, quindi
  nessuna prova di contenuto, e A' piu grande del budget di A;
- scambi con righe deps lasciate nello slot vecchio;
- rotazioni con crescita;
- corpi riscritti strutturalmente identici a un omonimo di un altro slot;
- contenuto che contraddice il fingerprint;
- nuovi callable error-level senza prova;
- riscritture error-level che conservano una riga dell'owner
  (`v2_rewrite_over_threshold_keeps_one_line`);
- piu callable non provati nello stesso slot con tuple diverse, anche se il
  verdetto non cambierebbe (forma R226);
- snapshot non verificabile.

Limiti noti (review indipendente K815):

- copia con crescita (`copy_grow_replaces_b`): se B viene sostituito da una copia di
  A con rami in piu, ma sotto il budget di B, il pareggio si chiude a exit `0`; non
  nasconde crescita di un callable esistente (la copia e un callable nuovo sotto
  soglia error oppure B riscritto nel proprio budget) e il matcher precedente dava
  gia `0` senza spostamento di righe;
- le maschere per distanza gia note da T01 (crescita dei parametri di
  `useCallback`, scambi con identita affidata ai soli commenti) restano fuori da
  K815: davano gia exit `0` prima e richiedono una change separata;
- il primo uso reale di `identity_tie_settled` va verificato leggendo `tolerated`.

Limiti residui:

- *Identita per contenuto.* Un corpo sotto soglia error riscritto che conserva
  solo righe distintive dell'owner del proprio slot, e nessuna di altri omonimi
  modificati, e trattato come quell'owner e confrontato con il suo budget.
  Equivale alla riscrittura sul posto gia accettata dal matcher per distanza
  (`author_rewrite_over_threshold_target`).
- *Convenzioni ereditate.* La regola usa le identita per fingerprint gia
  ammesse dal matcher (prenotazione per fingerprint univoco). Le maschere
  preesistenti che il matcher risolve per distanza con exit `0`
  (`swap_mask_no_shift`, N4) non sono toccate, perche la regola non entra in
  quei casi.
- *Prudenza sugli error-level.* Un callable corrente error-level modificato
  blocca il pareggio anche se scende: non e mai provato per contenuto e non
  puo essere irrilevante.

## Assegnamento dei callable anonimi — K1171 (decisione utente 2026-11-06)

Problema: rispetto alla baseline del merge-base alcuni callable anonimi di un
file (`Program<anonymous>`, `useEffect[0]<callback>`, ...) sono usciti dal file
(per esempio il cleanup di un `useEffect` finito in un custom hook) oppure sono
nati sul branch senza controparte su main. Il matcher posizionale abbinava
allora un callable invariato alla voce baseline sbagliata e produceva un falso
`legacy_metric_regression` (params `0 -> 1`) o un `ambiguous_identity` che K815
non chiudeva (casi R1104, R1146, R1149, R1168).

Regola. Per il gruppo di callable anonimi con stesso path e nome il ratchet
cerca un assegnamento coerente fra voci baseline e callable correnti; se ne
esiste almeno uno in cui nessuna metrica primaria cresce e nessuna violation
error-level compare, l'esito e tollerato con reason
`anonymous_assignment_settled`; altrimenti il finding resta. La regola entra
solo dove il matcher precedente falliva:

- dopo un `ambiguous_identity` che R16/R39/R146/K815 non risolvono; se una
  coppia fissata (vedi sotto) cresce, l'assegnamento viene scartato e resta
  l'`ambiguous_identity` (exit `2`);
- dopo un `legacy_metric_regression` di un callable anonimo il cui owner e
  stato scelto senza prova (ne conservato ne provato dal contenuto); una
  regressione di un callable conservato o provato resta invariata. I gruppi
  gia chiusi da K815 non vengono riesaminati.

Gli esiti `0` gia ottenuti non cambiano. Servono uno snapshot sorgente
validato (`source_commit` verificabile, scansione identica ai report, almeno
una riga invariata nel diff) e nessun callable corrente non provato con
violation error-level non eccettuate (prudenza K815).

Coerenza dell'assegnamento (tutte le condizioni):

1. **Coppie fissate.** I callable conservati riga per riga e quelli provati dal
   contenuto (passi 1 e 2 di K815) restano accoppiati al loro owner e sono
   misurati come sempre (si applica K581).
2. **Opzioni di un callable non provato.** Puo prendere una voce baseline non
   provata distinta su cui nessuna metrica PRIMARY cresce (senza K581) e che:
   - sta nella sua *regione*: le righe baseline fra le righe invariate piu vicine
     che racchiudono lo span corrente; oppure
   - ha il suo stesso fingerprint (struttura identica), ovunque nel file.

   Se il callable condivide con voci baseline non provate un testo di riga che
   nessun altro callable corrente non provato contiene, il contenuto lo lega a
   ciascuna di esse: puo prendere solo una di queste, non puo essere nuovo e
   non deve superare nessuna di esse su alcuna metrica (ognuna puo essere la
   sua origine).
3. **Callable nuovo.** Ammesso solo se interamente aggiunto nel diff dal
   merge-base, senza legame di contenuto, e se ogni voce baseline della sua
   regione e presa da un callable corrente della propria regione: una modifica
   sul posto non e mai "nuova".
4. **Numero di nuovi.** Al massimo l'eccedenza dei correnti non provati sui
   baseline non provati, piu le voci baseline *uscite dal path*: ognuna consuma
   un callable distinto, interamente aggiunto, con stesso nome, fingerprint e
   metriche, di un modulo importato dal sorgente corrente (import relativo o
   alias `@/`): lo spostamento in un hook o modulo. Un callable identico in un
   file non importato non prova nulla. I callable usati come prova di uscita
   restano consumati per tutto il confronto.
5. **Ricerca limitata.** La ricerca e in profondita, deterministica (ordine di
   riga) e si ferma al primo assegnamento valido; oltre
   `ANONYMOUS_ASSIGNMENT_MAX_STEPS = 20000` passi rifiuta (fail-closed).

Le voci baseline non assegnate sono rimosse o spostate. I callable assegnati
non ricevono un owner: il verdetto e quello dell'assegnamento trovato. La voce
`tolerated` riporta path, simbolo, numero di conservati, coppie provate,
`assignment` (`[riga corrente, riga baseline | null]`), `unassigned_baseline`,
`departed` (`[path, riga]` dei callable di arrivo), `new_allowed`, `explored` e
`limit`. Baseline, soglie ed eccezioni non cambiano; il ratchet resta read-only.

Restano finding (test `tests/code_quality/test_complexity_anonymous_assignment.py`):

- un callback modificato sul posto che guadagna un parametro o una decisione,
  anche se un altro callback e uscito nel custom hook;
- un callback rimosso senza traccia in un modulo importato, con un altro
  aggiunto: nessuno slot libero per il nuovo;
- assenza del diff (nessun callable e "nuovo"), snapshot non verificabile,
  limite di passi raggiunto;
- tutti gli scenari K815 con crescita (scambi, rotazioni, deps lasciate nello
  slot, T01 `v3_swap_dup_among_homonyms`, error-level nuovi o riscritti).

Esiti cambiati rispetto al matcher precedente, tutti senza crescita: gli
scenari K815 `structure_crosses_slot` e `two_unproven_in_one_slot` (exit `2`,
ora `0`: ogni corpo e piu piccolo della sua origine di contenuto), la copia
interamente aggiunta di R146 (`test_duplicate_slot_copy_outside_the_fence...`
con diff: exit `1` per owner indovinato, ora `0` come callable nuovo pulito) e
il gestore spostato e ridotto di R39
(`test_moved_source_slot_cannot_gain_context_from_neighbor`: ora `0`, legato al
suo owner dalla riga `onChange` distintiva; la prova posizionale R39 da sola
continua a rifiutare).

Limiti noti:

- *Spostamento con crescita nello stesso file.* Un callable anonimo
  interamente riscritto in un'altra regione, senza righe distintive in comune
  con l'origine, puo essere contato come nuovo se c'e un posto libero
  (eccedenza o uscita provata): vale gia per il matcher precedente, che tratta
  come nuovo un callable interamente aggiunto in un pareggio. Le soglie
  error-level restano attive.
- *Scambio di budget fra regioni.* Un callable modificato puo prendere il
  budget di un'altra voce non provata della stessa regione o con il suo stesso
  fingerprint se non ha righe distintive: e l'assegnamento esistenziale
  approvato dall'utente, non una scelta del candidato piu vicino.
- *Rimozione + aggiunta senza traccia.* Fallisce (fail-closed) anche quando non
  c'e crescita: va spezzata in change separate o dimostrata dal move.

## Render callback usciti da un callback anonimo — K1214 (decisione utente 2026-11-07)

Problema: un callback `.map` sostituito da una freccia render callback passata
come attributo JSX a un componente condiviso (`renderItem={(item) => <Row .../>}`)
diventa un `Program<anonymous>` che contiene il JSX spostato dal callback
originale. K1171 non lo considera nuovo (non e interamente aggiunto) e il
gruppo `Program<anonymous>` lo abbina a un gestore baseline da 1 LOC (un
`onClick`): falso `legacy_metric_regression` (cyc `1 -> 2`, loc `1 -> 32`,
params `0 -> 1`) o `ambiguous_identity`, senza crescita reale (caso R1210,
`WikiRequestDetailPanel.tsx`: `linkedDuplicates.map[0]<callback>` e
`duplicates.map[0]<callback>` diventati `renderItem` di `WikiRequestAsyncList`).

Regola (estensione dell'assegnamento K1171: stessa reason
`anonymous_assignment_settled`, stesse condizioni di ingresso, stessa ricerca
iniettiva e limitata). Un callable corrente non provato del gruppo che non ha
ancore di contenuto verso voci baseline dello stesso nome puo prendere anche
una **voce uscita**: un callable anonimo baseline dello stesso path, di altro
nome, tale che

1. nessun callable corrente del path ne conserva il nome o il fingerprint (non
   ha piu controparte) e nessun assegnamento precedente dello stesso confronto
   l'ha gia presa: ogni voce uscita presta il budget una sola volta;
2. il callable corrente condivide con essa almeno un testo di riga,
   normalizzato solo per indentazione, che nessun callable non correlato (ne
   annidato ne contenitore) dei due snapshot contiene: il contenuto proviene da
   li;
3. nessuna metrica PRIMARY (cyc, cog, loc, params, nesting) del callable
   corrente supera quella della voce uscita.

L'opzione si prova dopo le voci dello stesso nome e prima dell'opzione "nuovo".
La voce `tolerated` riporta in piu `exits` (`[riga corrente, riga baseline, nome
baseline]`, `[]` quando non serve; il campo compare quindi anche nelle voci
K1171 esistenti); `assignment` mostra la coppia con la riga della voce uscita.

Allentamento dichiarato: un callable anonimo puo ereditare il budget di una
voce baseline di **altro nome** (con K1171 solo dello stesso nome), purche
quella voce non abbia piu controparte nel file e il contenuto lo dimostri; il
gestore baseline indovinato resta non assegnato (rimosso). Nessuna soglia,
eccezione o baseline cambia; gli esiti gia a `0` restano a `0`.

Restano finding (test `tests/code_quality/test_complexity_render_callbacks.py`):

- crescita vera del render callback rispetto alla voce uscita: una decisione in
  piu (cyc), righe oltre quelle del callback (loc), un parametro in piu;
- render callback interamente nuovo senza righe in comune con il callback
  rimosso (nessuno slot libero);
- contenuto copiato da un callable ancora presente (il nome resta nel file);
- due render callback con righe della stessa voce uscita: solo uno ne discende;
- un callable legato per contenuto a una voce dello stesso nome resta misurato
  contro di essa (K1171).

Non coperto (decisione separata): un render callback che *avvolge* un callback
`.map` ancora presente e porta righe del ramo di un ternario del componente
nominato (variante parcheggiata di R1212, `LoadingOrEmpty` in
`ParticellaDetailDialog.tsx`, loc `1 -> 2` e `1 -> 29`): `units.map[0]<callback>`
e `utenze.map[0]<callback>` hanno ancora controparte e le righe non vengono da
un callable anonimo, quindi coprirlo vorrebbe dire prestare il budget di un
callable ancora presente, cioe il caso negativo qui sopra.

## Debt laundering da bloccare

- rinominare un simbolo per farlo apparire nuovo o sparito;
- spostare una funzione senza trasferire la baseline;
- dividere una funzione in wrapper banali mantenendo lo stesso debito totale;
- copiare rami complessi in piu file;
- eliminare una violation aggiornando soltanto il JSON;
- escludere cartelle applicative.

Per i file modificati confrontare:

- somma e massimo delle complessita;
- densita;
- numero di violation;
- LOC effettive;
- numero di callable;
- variazioni sospette tra file coinvolti nello stesso diff.

## Eccezioni

Le eccezioni possono coprire solo strutture prevalentemente dichiarative, per
esempio:

- modelli/schema Pydantic o SQLAlchemy con poca logica;
- mapping e costanti;
- file di tipi TypeScript;
- configurazioni;
- codice generato identificabile;
- migration, limitatamente alla complessita funzionale.

Ogni eccezione deve avere:

- percorso esatto o pattern stretto;
- regola/metrica;
- motivazione concreta;
- owner;
- data di introduzione;
- data di scadenza o motivazione dell'assenza;
- riferimento a issue/decisione quando disponibile.

Vietati wildcard di intere directory runtime e ignore senza scadenza per codice
imperativo.

## Aggiornamento

`complexity-check`, `complexity-changed` e `complexity-ratchet` sono read-only.
Il controllo autorevole e `complexity-ratchet`: carica la baseline dal
merge-base. Una baseline modificata nella stessa change non puo autorizzare il
codice che la modifica.

`complexity-baseline` propone una nuova baseline, ma deve fallire se questa:

- aggiunge una violation;
- aumenta una metrica legacy;
- amplia un'esclusione;
- perde il matching senza spiegazione;
- usa versioni di motore non compatibili senza migrazione dichiarata.

L'aggiornamento deve inoltre fallire per ogni variazione non approvata di
`scope.include` o `scope.exclude`, anche quando la versione del motore non
cambia.

Il diff della baseline fa parte della review del codice.

## Classificazione di un hotspot

Una iterazione e `IMPROVED` solo quando cala la metrica obiettivo e gli
aggregati dimostrano che il debito non e stato spostato. Se testabilita o
struttura migliorano ma la metrica obiettivo e le violation restano invariate,
l'esito corretto e `REORGANIZED_AND_CHARACTERIZED`.
