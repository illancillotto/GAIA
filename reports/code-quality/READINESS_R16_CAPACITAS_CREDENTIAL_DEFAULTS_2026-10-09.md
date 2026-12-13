# R16 Capacitas — Credential Defaults Readiness

## Decision and ownership

**MEASURED_DESIGN_ONLY**: one responsibility-coherent exterior candidate retained
for independent review. No runtime improvement or fresh application gate claimed.
Actual source/test/config state is **NO_CHANGE**. Original characterization,
independent replay, full-context comparison and explicit source permission must
precede implementation. Global campaign remains ACTIVE / INCOMPLETE.

Registry committed `5582b189` BEFORE this successor allocation:
`docs/code-quality/MULTI_AGENT_OWNERSHIP_R16_CAPACITAS_CREDENTIAL_DEFAULTS_2026-10-09.md`
in the integration worktree. This is a separate slice; rejected R15 create-job
designs and their frozen reports/artifacts were not reopened or edited.

Worktree: `/home/cbo/CursorProjects/GAIA-campaign-20261009-r16-capacitas-credential-defaults`.
Branch: `refactor/complexity-r16-capacitas-credential-defaults`.
Sole writable checkout artifact: this new report, untracked/uncommitted.
Exactly four functional form-updater bodies inside `loadCredentials` in
`frontend/src/components/elaborazioni/capacitas-workspace.tsx` are designed.
All runtime, all21 existing specs, fraction policy, configuration, scanner,
baseline, other reports and shared files remain read-only.

Create/harvest/commands/monitors/polling/parsers/render and the remainder of
loadCredentials are excluded. No hook/state/reducer/import/export/API changes.
R14 owns heavy gates; R16 never acquired a heavy window.

## Preflight and source baseline

Fresh status/diff/diff-check, HEAD/merge-base/branch, owned-path log and relevant
worktree ownership were inspected. Initial checkout clean; no other runtime
writer is allocated this file. HEAD:
`8ccaf5489dc9ccd0a3c0b619ba9b45c301cb6bc1`.
Main/merge-base:
`55a1b1d35911451e018b662c2acc450bf5994ea2`.
Owned history includes R13 `9e9e5421`, R12 `673026e7`, R11 `01a9ada4`;
these are attributed prior improvements, not R16 evidence.

Workspace SHA256:
`8111c1a4658055f29a4c0b56fb1113f8b06677f9e1e622e33d596ae3d9514f48`.
Fraction policy:
`0d635381b311c18477aeef375713cf336114329350bd74791a4d6da447c574eb`.
Concurrent main binary diff and status remain exact:
`9f85e574012050218a76c9e65f38248cb2e21f520adb338f90e07a969114664b` /
`0d54d4eb816db5afeaaf183918f3719aefd6c725eebf26af561d96261c735e87`.

Checkpoint/complexity/Graphify skills remain active. Nine rule/reference files
already loaded in preceding allocation were SHA-verified identical in R16;
current PROGRESS top and registry were freshly read. No nested owned-path
AGENTS found. No reset/rebase/stash/commit/pick/merge or baseline operation.

Bounded original scanner on workspace and fraction policy ONLY:

| Scope | Cognitive sum | Cyclomatic sum | Decisions sum | Callable | Effective LOC |
| --- | ---: | ---: | ---: | ---: | ---: |
| Workspace | 858 | 998 | 749 | 249 | 3091 |
| Fraction policy | 3 | 9 | 3 | 6 | 35 |
| Combined | 861 | 1007 | 752 | 255 | 3126 |

| Callable | Cognitive | Cyclomatic | LOC | Nesting | Params |
| --- | ---: | ---: | ---: | ---: | ---: |
| ElaborazioniCapacitasWorkspace | 347 | 324 | 2455 | 2 | 1 |
| loadCredentials | 12 | 12 | 30 | 1 | 0 |
| Each of four default-credential updater callbacks | 2 | 3 | 5 | 0 | 1 |

Actual AST70 useState/2 useEffect; scanner regex31/2 omits39 generic state calls.
Both remain unchanged. Unique scanner-style source decisions432 combined versus
R13-compatible semantic census430: the latter excludes SwitchStatement and
default SwitchCase, not nested callback decisions. Summed decisions752 count
nested decisions inclusively across enclosing callables. All perimeters retained;
no scanner/baseline alteration to reconcile them.

## Behavioral invariants

1. Keep token lookup/absent-token return, awaited imported credentials API,
   setCredentials dispatch, catch/fallback and error channel exactly unchanged.
2. Dispatch four FUNCTIONAL updaters in the exact existing order:
   Terreni, Particelle, History, inCASS standard. Harvest form is NOT included.
3. Each updater evaluates against its React-supplied current state when React
   applies it, not a render-captured form or an eagerly computed result.
4. Preserve object spread BEFORE credential condition; return a fresh ordinary
   object, preserving all unrelated values/references, enumerable symbol keys
   and property ordering exactly as the existing spread does.
5. Retain any truthy credential string exactly, including whitespace/"0"/stale
   strings. Do not normalize, validate membership/activity or reset an existing
   selection when the returned credential pool changes.
6. Only if current credential is falsy, inspect returned array length; only for
   length1 access [0].id and String-convert it. Zero/multiple credentials keep
   empty string. Sole inactive credential still selects; activity is not a filter.
7. Preserve getter/read/conversion counts and order: spread reads first, then
   credential conditional reads; no selected-ID conversion before the updater.
8. Use the SAME returned nextCredentials array reference captured by each
   callback. Do not clone it, cache its selected ID, freeze it or change stale
   response handling. Pending form edits and later replay responses retain
   current truthy selections; empty forms can still default from a singleton.
9. Preserve exceptions in updater evaluation rather than moving conversion to
   the loader's try/catch. No added await, cancellation, token reread, auth check,
   last-request-wins rule or effect dependency change.

## Selected exterior design

Private same-file `withCapacitasDefaultCredential<Form extends { credential_id:
string }>(current: Form, credentials: readonly CapacitasCredential[]): Form`.
It contains the original spread and exact conditional, replacing four duplicated
copies. Each existing setter remains `(current) =>
withCapacitasDefaultCredential(current, nextCredentials)`.

The mapper has2 cognitive/3 cyclomatic/10LOC/nesting0/2params, all below warnings.
It owns precisely one domain responsibility: apply the existing lazy singleton
credential default while preserving form state. No setter wrapper/context/hook,
no new state or generic manager, no change to the loader lifecycle.

Full exterior workspace:
`~/.cache/gaia-campaign/20261009-r16-capacitas-credential-defaults/readiness/selected-workspace.tsx`.
SHA256:
`34afe117a828dca307e90f72f1318ac17b4597e14f0e80a897601c8911fe8913`.
This file was NEVER copied into the checkout.

| Metric | Original | Exterior projection | Delta |
| --- | ---: | ---: | ---: |
| Principal cognitive | 347 | 339 | -8 |
| Principal cyclomatic | 324 | 316 | -8 |
| Principal LOC | 2455 | 2439 | -16 |
| loadCredentials cognitive/cyclomatic | 12/12 | 4/4 | -8/-8 |
| loadCredentials LOC | 30 | 14 | -16 |
| Combined cognitive | 861 | 839 | -22 |
| Combined summed decisions | 752 | 730 | -22 |
| Combined cyclomatic sum | 1007 | 986 | -21 |
| Combined effective file LOC | 3126 | 3120 | -6 |
| Combined callables | 255 | 256 | +1 |
| R13-compatible unique source decisions | 430 | 424 | -6 |
| Scanner-style unique source decisions | 432 | 426 | -6 |
| Actual useState/useEffect | 70/2 | 70/2 | 0/0 |

Eight unique credential decisions become TWO in one mapper; reduction is not
just loss of enclosing ancestry. All243 unallocated callable fingerprint/metric
signatures are identical. Whole ASTs match after masking exactly the four
allocated updater bodies and removing the sole added private mapper; original
callback parameter and synchronous functional-updater shape asserted. No debt
transferred into a large helper or hidden in another file.

This is NOT an authoritative ratchet PASS or proof of project type/lint validity.
Scoped metrics screen the new mapper below all thresholds, but complete immutable
baseline matching still requires its separately allocated fresh full-context gate.

## Rejected alternative

Eager cached default ID inside loadCredentials, then reused by four updaters:
`rejected-eager-workspace.tsx`, SHA256
`d227e0e6a15526bf439c21aaab660ac6f427ad47c6c2873bd9b07c361b02bf3d`.

Projection combined851cognitive742summed decisions3127LOC; principal344/321/2456.
REJECTED: increases effective file/principal LOC and computes String even when
every current form retains a truthy selection. It moves property/conversion
timing ahead of updater application and can move an exception into loader catch.
No value assigned to its lower principal complexity.

Supplementary counterexample: all-current-selected with observed ID conversion
that throws. Original updater reads/spreads form and never accesses credentials;
eager design reads length/index/id, converts and throws before those updater
reads. This untyped boundary case is NOT a fabricated production DB fixture.
Ordinary typed numeric IDs are separately covered by60 result/clone cases;
detailed getter/conversion traces are explicitly defensive supplementary evidence.

## Characterization and test matrix

All21 existing Capacitas campaign spec hashes freshly checked against frozen
inventory;206 static assertion bodies are identical. Prior R13's492 expanded
cases/full100% are attributed only; no R16 rendered test was run. Relevant
assertions in seven specs were read, including the complete credentials spec.

| Behavior | Existing assertion evidence | Missing original characterization | Added | Result |
| --- | --- | --- | --- | --- |
| Empty/singleton/multiple pool in four forms | credentials.test.tsx:119/131/146, including inactive singleton | Mixed empty/selected states during singleton replay | None | Static existing evidence |
| Preserve independent selections/delegation | credentials:164/271; Particelle commands:164; storico-input:169 | Existing selected ID absent from later pool, proven through next actual payload rather than select DOM alone | None | Static existing evidence |
| Pending response preserves manual selections | credentials:180 StrictMode delayed replay | Mixed selected/cleared forms with singleton replay and later repeated response order | None | Static existing evidence |
| Pending singleton initializes all empty forms | credentials:197 | Pending edits to each form's unrelated flags/input retained after default updater | None | Static existing evidence |
| Default reaches correct create payload | Particelle commands:146; storico-input:169; batch:119; incass:131 | One cross-family pending-load scenario verifying unrelated fields and selected credentials via all four real command payloads | None | Static existing evidence |
| Token/error lifecycle unchanged | credentials:207/223/239 | No fresh gate; loader callbacks must remain exact by source proof | None | Static proof plus supplementary ports |
| Functional deferred current-state semantics | credentials:180/197 | Pure queued updater proof supplements, cannot replace a public-UI async transition test | None | Pure proof only |
| Lazy property access/String/spread ordering | No explicit original public-UI assertion isolated these reads | Keep defensive actual-source contract supplementary; do not export private mapper or mock React setters merely for coverage | None | Pure proof only |
| Clone/unrelated reference/symbol preservation | No direct assertion of all spread semantics | Defensive actual-source contract; public UI payloads verify ordinary unrelated fields | None | Pure proof only |
| Harvest exclusions/navigation/settings | credentials:131/251/288; R13 execution controls | Existing assertions remain frozen; no slice extension | None | Static existing evidence |

## Bounded pure evidence

`pure-contract.cjs` extracts ORIGINAL updater/loader source and transpiles ONLY
those tiny snippets; it does not execute project typechecking or rendered tests.
118 cases terminal0:
-60 ordinary combinations: four original updaters × five current credential
 strings × zero/one/multiple returned credentials. Exact result/new-object,
 unrelated nested-reference/symbol preservation and own-key order verified.
-48 defensive access traces: four updaters × selected/empty × cardinalities ×
 conversion normal/throw. Original and mapper getter/array/ID/String sequences,
 result and exception match; selected states never access returned credentials.
-10 actual-source loader port scenarios: singleton, empty, multiple, edits while
 response pending, queued updater applied to later current state, captured-array
 ID/cardinality mutation between queued updater applications, Error,
 non-Error, missing token and synchronous API throw. Original/candidate dispatch
 order, setter traces, ticks and retained forms equal; strict API receiver stays
 undefined. Credential-array reference captured, not a cached selected value.

These are supplementary pure/source tests only. They provide neither React
coverage nor a fresh full-file100% result, and do not establish all browser races.
No monkeypatched runtime, setter mock production import, test waiver or suite
configuration change was made.

## Gates, Graphify and integrity

| Verification | Allocation result |
| --- | --- |
| One-file original/candidate/policy scanner with all nested records | Executed terminal0 |
| AST scope and243 unallocated fingerprints/metrics | Executed terminal0 |
| All21 frozen spec hashes/static assertions | Executed terminal0 |
|118 supplementary pure cases and rejected-eager counterexample | Executed terminal0 |
| Rendered tests/type/lint/fullscan/coverage/build/full-context ratchet | NOT RUN; heavy explicitly prohibited |
| Source implementation/Graphify refresh | NOT AUTHORIZED / NOT RUN |

Own ignored graph absent; permitted read-only dedicated INTEGRATION target used.
`make graphify-frontend-query Q="loadCredentials"` terminal0 but NO MATCH: nested
symbol not indexed, not relationship proof. Narrowed dedicated query
Q="capacitas-workspace" terminal0, BFSdepth2 from workspace file,177 nodes.
Auth/types/API/chrome orientation only; truncated output is NOT timing/complexity
evidence. No raw-root query, graph copy, refresh or committed graph artifact.

Exterior cache:
`~/.cache/gaia-campaign/20261009-r16-capacitas-credential-defaults/readiness/`.
`design-summary.json`/four full nested metrics records, `snippets.json`,
`pure-contract-results.json`, `scope-integrity.json`, `fresh-test-inventory.json`,
protected tracked manifest and logs retain reproducible evidence.
All original runtime/test/config paths remain exact; no dependency symlink,
server, browser, build, full scan or heavy suite launched. No failed application
test hidden; exact-symbol Graphify no-match recorded, not called a successful
symbol lookup. R15 frozen artifacts were read-only and remain unchanged.

## Stop condition and next action

Stop terminal READINESS with exterior candidate frozen; no commit or runtime
permission. Heavy window never acquired and not requested in this allocation.
Recommend independent STATIC readiness review, then explicitly owned persistent
ORIGINAL characterization of the missing ordinary public-UI transitions. Fresh
full21-union/full2file100%, type/lint and immutable55a full-context comparison
require a separately transferred heavy window. Independent original replay
must precede exact-candidate runtime approval, review and distinct certification.

Actual after metrics equal before, delta0. Projected reductions are NOT booked
as campaign gains. Main/baseline, scope, thresholds, exclusions and ignores
remain unchanged; extreme-tail and global final suites remain outstanding.
