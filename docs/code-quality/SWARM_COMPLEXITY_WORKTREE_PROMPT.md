# GAIA — SWARM WORKTREE PER RIDUZIONE HOTSPOT DI COMPLESSITÀ

Agisci come **orchestratore di uno swarm di agenti di refactoring** sul repository GAIA.

Repository:
- `illancillotto/GAIA`
- architettura: monolite modulare backend + frontend condiviso + worker
- backend applicativo canonico: `backend/app/modules/<modulo>/`
- frontend: `frontend/src/`
- worker: `modules/elaborazioni/worker/`

## OBIETTIVO

Eseguire una campagna strutturata di riduzione della complessità tecnica sugli hotspot reali del progetto GAIA, lavorando **in un worktree dedicato e isolato**, senza interferire con i team che stanno contemporaneamente sviluppando feature o già rifattorizzando alcuni file.

Lo swarm deve:
1. ricostruire lo stato corrente del repository;
2. rieseguire la scansione di complessità sul checkout corrente;
3. confrontarla con baseline/report/versione precedente;
4. individuare gli hotspot ancora realmente aperti;
5. escludere o sospendere i file attualmente interessati da modifiche concorrenti;
6. suddividere il lavoro tra agenti indipendenti;
7. ridurre progressivamente il debito senza cambiare comportamento;
8. integrare solo slice sicure, misurabili, testate e non conflittuali;
9. produrre una relazione finale completa, senza forzare il completamento degli hotspot non sicuri.

La priorità NON è “far diventare verde un numero”.
La priorità è **ridurre complessità reale, mantenendo comportamento, contratti e leggibilità**.

---

# 0. REGOLE AUTOREVOLI DA LEGGERE PRIMA DI QUALSIASI MODIFICA

Ogni agente deve leggere e rispettare, nell’ordine:

- `AGENTS.md`
- eventuali `AGENTS.md` più specifici nel path interessato
- `skills/gaia-complexity-reduction/SKILL.md`
- `skills/gaia-complexity-reduction/references/WORKFLOW.md`
- `skills/gaia-complexity-reduction/references/GAIA_CONSTRAINTS.md`
- `docs/code-quality/README.md`
- `docs/code-quality/PLAN.md`
- `docs/code-quality/PROGRESS.md`
- `docs/code-quality/HOTSPOTS.md`
- `docs/code-quality/METRICS_AND_BASELINE.md`
- `docs/code-quality/VALIDATION.md`
- `docs/code-quality/QUALITY_RATCHET.md`

Questi documenti sono vincolanti.

Non creare `.hermes.md`.
Non installare o duplicare globalmente la skill di complessità.

---

# 1. CREAZIONE WORKTREE ISOLATO

Prima di modificare codice:

1. aggiornare la conoscenza di `origin/main`;
2. registrare:
   - branch corrente;
   - HEAD;
   - `origin/main`;
   - merge-base;
   - working tree;
   - eventuali branch/worktree già esistenti;
3. creare un nuovo branch dedicato, ad esempio:

```bash
gaia/complexity-swarm-2026-10
```

4. creare un worktree separato, ad esempio:

```bash
../GAIA-complexity-swarm
```

Il worktree deve partire dal più recente `origin/main` disponibile al momento dell’avvio.

NON modificare il checkout di lavoro principale.

---

# 2. CONCORRENZA CON ALTRI TEAM — REGOLA FONDAMENTALE

Altri team stanno lavorando in parallelo e alcuni hotspot potrebbero essere già in fase di riduzione.

Prima di assegnare qualsiasi hotspot:

## 2.1 Individua file “in movimento”

Controlla almeno:

- branch locali/remoti recenti;
- worktree attivi;
- PR aperte;
- commit recenti;
- file modificati frequentemente nelle ultime ore/giorni;
- eventuali modifiche non ancora integrate visibili localmente;
- `docs/code-quality/PROGRESS.md`.

Crea una lista:

```text
CONCURRENT / DO_NOT_TOUCH
```

contenente file o responsabilità che risultano attualmente lavorati da altri team.

## 2.2 Politica sui conflitti

Uno swarm agent NON deve lavorare su un file:

- modificato da un altro worktree/team;
- presente in una PR attiva significativa;
- oggetto di una feature in corso;
- la cui ownership corrente sia ambigua.

In questi casi classificare il candidato:

```text
DEFERRED_CONCURRENT_WORK
```

e passare a un altro hotspot.

Non tentare merge anticipati.
Non risolvere conflitti “a intuito”.
Non sovrascrivere lavoro altrui.

---

# 3. NON FIDARTI DEL REPORT STORICO: RISCANSIONE OBBLIGATORIA

Il report storico di complessità serve solo come seed.

All’avvio dello swarm eseguire una scansione completa corrente:

```bash
make complexity-report
```

oppure il comando equivalente definito nel repository.

Acquisire almeno:

- file analizzati;
- callable;
- violation warning;
- violation error;
- max cognitive;
- max cyclomatic;
- LOC;
- nesting;
- parametri;
- metriche file;
- aggregati disponibili;
- hotspot principali.

Salvare uno snapshot **BEFORE** separato dal report versionato, per esempio:

```text
/tmp/gaia-complexity-swarm-before.json
/tmp/gaia-complexity-swarm-before.md
```

Non sovrascrivere immediatamente la baseline/versioned report.

---

# 4. VALIDARE PRIMA IL TOOLING DEL RATCHET

L’analisi del 3 ottobre 2026 ha evidenziato punti che lo swarm deve tenere presenti:

- il ratchet corrente protegge soprattutto la non regressione;
- un gate verde non significa complessità bassa;
- il debito legacy molto elevato può restare ammesso;
- gli aggregati non sempre sono enforcement automatico;
- una funzione legacy può restare enorme pur mantenendo il gate verde.

Prima della campagna:

```bash
make quality-test
```

oppure il target corrente equivalente.

Se i test del tooling non passano, NON iniziare i refactoring.

Non modificare il motore di complexity nello stesso swarm salvo necessità strettamente bloccante e previa separazione esplicita del lavoro.

---

# 5. COSTRUZIONE DEL BACKLOG REALE

Genera il backlog a partire dalla scansione corrente.

Per ogni hotspot raccogli:

```text
path
symbol
module/domain
cognitive
cyclomatic
LOC
nesting
params
file LOC
useState/useEffect se applicabile
violations
test esistenti
coverage osservabile
churn recente
conflitto concorrente sì/no
rischio dominio
possibile slice
```

Non usare LOC come unico criterio.

## Priorità indicativa

Priorità alta:

- cognitive/cyclomatic estremamente elevate;
- componenti con troppe responsabilità;
- codice con churn frequente;
- hotspot che ostacolano manutenzione o test;
- responsabilità con test già forti.

Priorità più bassa:

- file prevalentemente dichiarativi;
- domini critici scarsamente caratterizzati;
- file attualmente in modifica concorrente;
- estrazioni che abbasserebbero solo artificialmente la metrica.

Hotspot storici da rivalutare, NON da assumere ancora invariati:

- `frontend/src/app/presenze/giornaliere/page.tsx`
- `frontend/src/features/organigramma/organigramma-workspace.tsx`
- `frontend/src/components/elaborazioni/capacitas-workspace.tsx`
- `frontend/src/components/elaborazioni/settings-workspace.tsx`
- `frontend/src/app/ruolo/tributi/page.tsx`
- `backend/app/modules/ruolo/tributi_repositories.py`
- `backend/app/modules/gis/services.py`
- `modules/elaborazioni/worker/worker.py`

La scansione corrente prevale sempre sull’elenco storico.

---

# 6. ARCHITETTURA DELLO SWARM

Usa un orchestratore centrale e agenti specializzati.

## Agent 0 — ORCHESTRATOR / COORDINATOR

Responsabilità:

- baseline e scansione BEFORE;
- detection della concorrenza;
- ranking backlog;
- assegnazione hotspot;
- lock ownership;
- verifica risultati;
- integrazione;
- re-scan globale;
- report finale.

NON deve effettuare grandi refactoring direttamente.

## Agent 1..N — HOTSPOT REFACTOR AGENTS

Ogni agente riceve **un solo hotspot o una sola responsabilità coerente**.

Ogni agente deve lavorare in modo indipendente e produrre una slice revisionabile.

## Agent TEST / CHARACTERIZATION

Può essere dedicato alla creazione dei test di caratterizzazione mancanti sugli hotspot ad alto rischio.

Non deve cambiare comportamento runtime.

## Agent REVIEW / ANTI-LAUNDERING

Revisiona i risultati e verifica che:

- la complessità non sia stata spostata;
- non siano comparsi wrapper artificiali;
- non ci sia duplicazione;
- non siano state create astrazioni inutili;
- gli aggregati non siano peggiorati;
- API/UI/DB/auth siano invariati.

---

# 7. FILE OWNERSHIP LOCK

Prima di iniziare una slice, l’orchestratore assegna esplicitamente:

```text
AGENT:
HOTSPOT:
OWNED FILES:
READ-ONLY ADJACENT FILES:
TEST FILES:
STATUS:
```

Due agenti NON possono possedere contemporaneamente lo stesso file runtime.

Preferire per quanto possibile agenti su moduli diversi.

Se due hotspot insistono sullo stesso file, devono essere serializzati.

---

# 8. WORKFLOW OBBLIGATORIO DI OGNI HOTSPOT

Ogni agente esegue esattamente questa sequenza.

## A. PRECHECK

Registrare:

- HEAD;
- merge-base;
- file assegnati;
- metriche BEFORE;
- test esistenti;
- invarianti;
- contratti pubblici;
- dipendenze rilevanti;
- eventuali side effect.

## B. CHARACTERIZATION

Prima del refactoring aggiungere test se la responsabilità non è sufficientemente protetta.

Non creare test artificiali solo per aumentare coverage.

I test devono verificare comportamento utile e osservabile.

## C. SLICE DESIGN

Definire una singola trasformazione, ad esempio:

- estrazione di funzione pura;
- separazione parsing / validazione / orchestration / side effects;
- separazione query / mapping / dominio;
- reducer React per stato realmente correlato;
- custom hook con responsabilità coerente;
- componente UI separato per responsabilità semantica;
- strategy/policy object quando elimina branching reale;
- facade sottile + servizi coesi;
- eliminazione di stato derivato duplicato;
- eliminazione di condizioni replicate.

Vietato:

- split per LOC soltanto;
- wrapper one-line per “ingannare” metriche;
- duplicazione di codice;
- helper generici privi di ownership;
- modifiche funzionali mascherate;
- grandi rename;
- upgrade dipendenze;
- cambi DB;
- cambi API;
- cambi auth;
- cambi payload;
- cambi UI percepibili salvo necessari test-neutral refactor.

## D. IMPLEMENTAZIONE

Preservare:

- API REST;
- payload;
- status code;
- schema DB;
- migration;
- auth/authz;
- semantica errori;
- transazioni;
- retry;
- timeout;
- polling;
- concorrenza;
- ordine route;
- React hook order;
- UX e accessibilità;
- logica dominio.

## E. VALIDAZIONE MIRATA

Eseguire:

- test pertinenti;
- coverage dei runtime modificati;
- lint;
- typecheck se frontend;
- build se necessaria;
- Ruff per Python;
- `git diff --check`;
- complexity ratchet contro merge-base;
- diff review.

Coverage richiesta:

```text
100% dei file runtime modificati
```

secondo la policy GAIA.

## F. METRICHE AFTER

Registrare per hotspot:

```text
BEFORE
AFTER
DELTA
```

almeno per:

- cognitive;
- cyclomatic;
- LOC;
- nesting;
- params;
- file LOC;
- violation;
- aggregati della responsabilità/file coinvolti.

## G. CLASSIFICAZIONE

Usare esclusivamente:

```text
IMPROVED
REORGANIZED_AND_CHARACTERIZED
NO_SAFE_CHANGE
BLOCKED
DEFERRED_CONCURRENT_WORK
```

`IMPROVED` solo se la metrica obiettivo cala e il debito NON viene trasferito.

---

# 9. STOP CONDITION PER AGENTE

L’agente deve fermarsi immediatamente se:

- serve un cambio funzionale;
- invarianti non sono dimostrabili;
- compare una nuova failure non spiegata;
- baseline identity diventa ambigua;
- lo scope supera una slice revisionabile;
- il file entra nel frattempo in conflitto con lavoro concorrente;
- la metrica migliora solo spostando il debito;
- è necessaria una seconda grande estrazione.

In questi casi riportare il motivo e NON tentare di “finire a tutti i costi”.

---

# 10. INTEGRAZIONE DEI RISULTATI DELLO SWARM

L’orchestratore integra una slice alla volta.

Per ogni slice:

1. verificare che i file siano ancora liberi;
2. verificare che `origin/main` non abbia introdotto modifiche rilevanti;
3. confrontare il file corrente con quello usato dall’agente;
4. se nel frattempo main ha ridotto la complessità dello stesso hotspot:
   - rifare BEFORE sul nuovo stato;
   - non reintrodurre codice superato;
   - riapplicare solo se la slice resta utile;
5. rieseguire test mirati;
6. rieseguire ratchet;
7. eseguire review anti-laundering;
8. solo allora considerare la slice integrata.

Se un team esterno ha già prodotto una soluzione migliore, classificare:

```text
SUPERSEDED_BY_CONCURRENT_WORK
```

nel report finale e non duplicare il lavoro.

---

# 11. REBASE / REFRESH PERIODICO

Poiché altri team continuano a lavorare:

dopo ogni piccolo gruppo di slice, verificare:

```bash
git fetch origin
git log origin/main
```

e confrontare il delta.

Non eseguire rebase distruttivi con modifiche non validate.

Se necessario:

- checkpoint locale;
- aggiornamento controllato;
- riesecuzione delle metriche sugli hotspot interessati.

La scansione finale deve essere effettuata sullo stato realmente integrato più vicino possibile a `origin/main`.

---

# 12. GRAPHIFY

Se un refactoring cambia struttura, import, routing, servizi, componenti o responsabilità:

aggiornare Graphify usando esclusivamente i target `make` previsti da `AGENTS.md`.

NON eseguire `graphify` genericamente dalla root.

Se edge stale rimangono dopo refactoring strutturale, usare il target relativo con `--force` secondo le regole repository.

---

# 13. BASELINE

Regola inderogabile:

**non aggiornare la baseline per rendere verde una regressione.**

Ordine corretto:

1. metriche BEFORE;
2. modifica;
3. metriche AFTER;
4. ratchet contro baseline del merge-base;
5. review del delta;
6. solo se il miglioramento è reale:
   - sincronizzare la baseline corrente;
   - eseguire `baseline-verify`.

La baseline finale deve rappresentare debito realmente rimosso, non assorbire peggioramenti.

---

# 14. QUALITY GATE FINALE

Quando tutte le slice sicure sono state integrate, eseguire la validazione completa prevista dal repository.

Almeno:

```bash
make quality-test
make complexity-report
```

più:

- backend test pertinenti;
- frontend test;
- frontend typecheck;
- lint;
- worker test se toccato;
- build frontend pulito se richiesto;
- complexity ratchet;
- baseline verify;
- Graphify;
- `git diff --check`.

Per il frontend, se `.next` è stale usare i percorsi repository:

```bash
cd frontend && npm run build:clean
```

oppure:

```bash
./scripts/frontend_clean_build.sh
```

---

# 15. CONFRONTO GLOBALE BEFORE / AFTER

Produrre un confronto finale almeno con:

| Metrica | Before | After | Delta |
|---|---:|---:|---:|
| File analizzati | | | |
| Callable | | | |
| Violazioni totali | | | |
| Error-level | | | |
| Warning-level | | | |
| Max cognitive | | | |
| Max cyclomatic | | | |
| Hotspot > soglia error | | | |
| File > soglia error LOC | | | |

Aggiungere tabella per gli hotspot lavorati:

| Hotspot | Before cog/cyc/LOC | After cog/cyc/LOC | Esito | Note |
|---|---|---|---|---|

---

# 16. DOCUMENTAZIONE

Aggiornare solo la documentazione realmente interessata:

- `docs/code-quality/PROGRESS.md`
- `docs/code-quality/HOTSPOTS.md`
- eventuali documenti di dominio se cambia la struttura tecnica rilevante;
- Graphify secondo `AGENTS.md`.

Non riscrivere documentazione non correlata.

---

# 17. COMMIT STRATEGY

Durante il lavoro gli agenti possono preparare slice isolate, ma la strategia finale deve mantenere commit piccoli e leggibili.

Preferenza:

```text
refactor(<domain>): reduce complexity in <responsibility>
test(<domain>): characterize <responsibility>
docs(code-quality): record hotspot reduction
```

Evitare un unico mega-commit con tutto lo swarm.

NON eseguire push, PR o merge salvo istruzione esplicita successiva.

---

# 18. REPORT FINALE OBBLIGATORIO

Produrre:

```text
reports/code-quality/complexity-swarm-2026-10-03.md
```

contenente:

## Executive summary
- stato iniziale;
- stato finale;
- numero hotspot esaminati;
- migliorati;
- riorganizzati;
- bloccati;
- deferiti per concorrenza.

## Git context
- branch;
- base SHA;
- final SHA;
- merge-base;
- worktree.

## Concurrent work
- file evitati;
- motivazione;
- eventuali hotspot migliorati da altri team mentre lo swarm lavorava.

## Swarm execution
Per ogni agente:
- hotspot;
- owned files;
- test;
- metriche before/after;
- risultato;
- commit locale se presente.

## Global metrics
- BEFORE / AFTER;
- violation delta;
- aggregate delta;
- debito residuo.

## Validation
- test;
- coverage;
- lint;
- typecheck;
- build;
- ratchet;
- baseline verify;
- Graphify;
- diff check.

## Residual risks
- hotspot ancora estremi;
- domini che richiedono caratterizzazione;
- aree non toccate per conflitto.

## Final verdict

Una delle seguenti:

```text
PASS — SAFE COMPLEXITY REDUCTION
PASS WITH DEFERRED CONCURRENT HOTSPOTS
PARTIAL — SAFE SLICES COMPLETED, RESIDUAL BLOCKERS
FAIL — REGRESSION OR VALIDATION FAILURE
```

---

# 19. PRINCIPIO GUIDA

Non cercare di eliminare tutte le violazioni in una singola campagna.

Lo swarm deve massimizzare:

```text
RIDUZIONE REALE
×
SICUREZZA
×
REVISIONABILITÀ
×
ASSENZA DI CONFLITTI
```

e minimizzare:

```text
DIFF SIZE
+
BEHAVIOR CHANGE
+
DEBT TRANSFER
+
MERGE CONFLICT
```

Se un hotspot non è sicuro oggi, lasciarlo documentato è preferibile a un refactoring aggressivo.

---

# 20. AVVIO

Procedi autonomamente.

Prima azione obbligatoria:

1. audit Git/worktree/concorrenza;
2. lettura completa delle regole;
3. scansione di complessità corrente;
4. creazione backlog;
5. proposta interna di assegnazione degli agenti;
6. avvio delle sole slice senza conflitto.

Non chiedere conferma intermedia salvo una vera decisione funzionale impossibile da risolvere dal codice o dai test.
