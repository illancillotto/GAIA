"""Find which INAZ causali reproduce a GAIA daily minute field.

INAZ ``pr_rapp_riepgio`` quantities are minutes (``um_riepgio = 1`` on the
tenant). A day counts only when the GAIA value or the candidate value is not
zero: two zeros prove nothing. Each counted day scores +1 when the values match
within ``TOLERANCE`` minutes and -1 otherwise.
"""

TOLERANCE = 1
MAX_TERMS = 6
SINGLES = 3


def day_score(value, target):
    if not round(value) and not target:
        return 0
    return 1 if abs(round(value) - target) <= TOLERANCE else -1


def outcome(sums, targets):
    hits = sum(1 for k in targets if day_score(sums[k], targets[k]) > 0)
    misses = sum(1 for k in targets if day_score(sums[k], targets[k]) < 0)
    return {
        "uguali": hits,
        "diversi": misses,
        "quota": round(hits / (hits + misses), 4) if hits + misses else 0.0,
    }


def gain(term, sums, targets, moves):
    causale, sign = term
    return sum(
        day_score(sums[k] + sign * moves[k][causale], targets[k]) - day_score(sums[k], targets[k])
        for k in targets
        if causale in moves.get(k, {})
    )


def best_term(terms, sums, targets, moves):
    """Largest gain; ties prefer addition, then the first causale alphabetically."""
    scored = [(gain(term, sums, targets, moves), term) for term in terms]
    return min(scored, key=lambda item: (-item[0], -item[1][1], item[1][0]), default=(0, None))


def fit_field(field, shared, moves, gaia_days):
    targets = {k: gaia_days[k][field] or 0 for k in shared}
    causali = sorted({c for k in shared for c in moves.get(k, {})})
    singles = []
    for causale in causali:
        sums = {k: moves.get(k, {}).get(causale, 0.0) for k in shared}
        singles.append({"causale": causale} | outcome(sums, targets))
    singles.sort(key=lambda s: (-(s["uguali"] - s["diversi"]), s["causale"]))
    return {
        "giorni_con_valore": sum(1 for value in targets.values() if value),
        "singole": singles[:SINGLES],
        "somma": greedy_sum(causali, shared, moves, targets),
    }


def greedy_sum(causali, shared, moves, targets):
    """Add or subtract one causale at a time while the score improves."""
    sums = dict.fromkeys(shared, 0.0)
    chosen = []
    terms = [(c, sign) for c in causali for sign in (1, -1)]
    while len(chosen) < MAX_TERMS:
        improvement, term = best_term(terms, sums, targets, moves)
        if improvement <= 0:
            break
        causale, sign = term
        chosen.append({"causale": causale, "segno": "+" if sign > 0 else "-"})
        terms = [t for t in terms if t[0] != causale]
        for k in shared:
            sums[k] += sign * moves.get(k, {}).get(causale, 0.0)
    return {"termini": chosen} | outcome(sums, targets)


def formula(fit):
    terms = fit["somma"]["termini"]
    if not terms:
        return "nessuna causale"
    text = " ".join(t["segno"] + " " + t["causale"] for t in terms).removeprefix("+ ")
    return f"{text} {fit['somma']['quota']}"
