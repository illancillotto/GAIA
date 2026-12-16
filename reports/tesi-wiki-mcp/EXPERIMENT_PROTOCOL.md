# Experiment Protocol — Freeze Gate 4A.1

## Research question

La selezione dinamica delle fonti effettuata da un agente consente risposte più accurate, a parità o con minore budget di contesto, rispetto a RAG statico su corpus unificato?

## Hypotheses

- H1: a parità di final context budget, Agentic ottiene maggiore accuratezza di Static RAG.
- H2: a parità di accuratezza, Agentic utilizza un final context inferiore.
- H3: Agentic riduce informazione non pertinente recuperata rispetto al RAG statico.

## Configurations

A. Static RAG: unified corpus, PostgreSQL FTS, no MCP calls.
B. Agentic Dynamic Context: GAIA Docs MCP + GAIA Data MCP through stdio, `agent-policy-llm-v1`.
C. gbrain.io: external commercial baseline, synthetic/cloud-safe subset only.

## Data

- Synthetic dataset: `synthetic-1b7994ed34542322`.
- Docs corpus candidate: `candidate-c2257c9edfaf4805`.
- Static synthetic corpus hash: `9def8b0e328a1ad9e225d322c7055cbb1d4bb2c866e356f564e8b7e547fdba6b`.

## Budgets

- B1 LOW: retrieved 1200, final context 600, tool calls 3, iterations 2.
- B2 MEDIUM: retrieved 2400, final context 1200, tool calls 5, iterations 3.
- B3 HIGH: retrieved 4000, final context 1800, tool calls 7, iterations 4.

Static and Agentic use the same `max_final_context_tokens` for each budget.

## Primary outcome

Fact Coverage / Answer Correctness at Fixed Final Context Budget, evaluated paired query-by-query for Static vs Agentic at B1/B2/B3.

## Scoring

Raw execution and scoring are separated. Facts can be marked:

- PRESENT_CORRECT;
- MISSING;
- CONTRADICTED;
- NOT_APPLICABLE.

Deterministic metrics are separate from human-assisted correctness review. Fuzzy matching is not the sole criterion for complex required facts.

## Failure policy

### Infrastructure failure

Examples: provider timeout, MCP transport crash, temporary network error.

Policy: max `1` infrastructure retry. Always record `attempt_count`, `failure_type`, and `retry_reason`.

### Model/agent failure

Examples: wrong source, wrong tool, wrong answer, insufficient answer.

Policy: no retry to improve result.

### Malformed structured output

Policy: one deterministic parse/repair attempt or one provider retry; no indefinite retries.

## Provider/model candidate

Candidate config remains pending manual approval:

- provider: `codex-lb`;
- model: `configured-wiki-model` placeholder until exact identifier approval;
- temperature: `0.0`;
- execution_location: `local` for core internal comparison.

## Cost accounting

Collect routing and answer token usage separately when available: routing input/output and answer input/output.

## Statistical plan

Paired query-by-query comparison, aggregate by configuration/category/budget, media/mediana/dispersione and confidence intervals if appropriate. No statistical test chosen after seeing final results.

## Privacy

No real data in cloud. gbrain.io subset only `CLOUD_SAFE_SYNTHETIC`; no automatic transfer.
