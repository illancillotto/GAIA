# Experiment Metrics — Freeze Gate 4A.1

## Primary outcome

**Primary metric:** Fact Coverage / Answer Correctness at Fixed Final Context Budget.

The main paired comparison is Static RAG vs Agentic at each budget B1/B2/B3, using the same query set and the same max final context budget.

## Accuracy

| Metric | Formula | Range | Aggregation | Meaning | Limits |
|---|---|---:|---|---|---|
| Fact Coverage | `present_correct / required_facts_total` | 0..1 | query, category, config, budget | required facts correctly present | complex facts require human review |
| Penalized Fact Score | `max((present_correct - contradicted - unsupported_factual_claims) / required_facts_total, 0)` | 0..1 | query, category, config, budget | correctness penalized for contradictions/unsupported claims | unsupported claims require review |

Penalty weights are frozen before final runs: correct fact = +1, contradicted fact = -1, unsupported factual claim = -1, missing fact = 0.

## Source selection

| Metric | Formula |
|---|---|
| Source Selection Accuracy | `1` if `consulted_sources == expected_sources`, else `0` |
| First Source Accuracy | `1` if first consulted source is expected |
| Unnecessary Source Rate | `unexpected_sources / max(consulted_sources, 1)` |
| Source Recall | `expected_sources_consulted / expected_sources` |

## Retrieval/context

| Metric | Formula | Unit | Note |
|---|---|---:|---|
| Retrieved Tokens | sum of tokens/equivalent returned by retrieval sources | tokens | retrieval cost |
| Final Context Tokens | tokens supplied to answer model | tokens | fairness budget |
| Evidence Utilization Rate | `used_evidence_count / retrieved_evidence_count` | ratio | count-based |
| Context Token Utilization Rate | `final_context_tokens / retrieved_tokens` | ratio | token-based, distinct from evidence utilization |

## Model/cost accounting

Track separately when available:

- `routing_input_tokens`
- `routing_output_tokens`
- `answer_input_tokens`
- `answer_output_tokens`

This distinguishes context efficiency from total model inference cost.

## Tool/iteration

- tool calls;
- iterations;
- sources consulted;
- source switches;
- tool failures;
- average tool latency;
- total retrieval latency.

## Citation

| Metric | Formula |
|---|---|
| Citation Validity | `valid_citations / all_citations` |
| Citation Support | `required_facts_supported_by_cited_evidence / required_facts_total` |

## Abstention

- Correct abstention.
- False answer.
- Unnecessary tool calls on unsupported queries.

## Efficiency

| Metric | Formula |
|---|---|
| Correctness per 1K Final Context Tokens | `fact_coverage / (final_context_tokens / 1000)` |
| Tokens per Correct Answer | `final_context_tokens / answered_correctly` |
| Accuracy at Fixed Budget | mean Fact Coverage by B1/B2/B3 |
