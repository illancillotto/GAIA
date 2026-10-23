"""Characterization and differential tests for ``select_capability`` (R471).

The reference oracle below is a verbatim copy of the scoring algorithm as it
stood at base 75071b3a; generated catalogs must yield the very same object
(identity, so tie order is pinned too) from the oracle and the runtime code.
"""

from __future__ import annotations

import itertools
import random

import pytest

from app.modules.wiki.capabilities import registry_loader
from app.modules.wiki.capabilities.catalog import CAPABILITIES
from app.modules.wiki.capabilities.registry_loader import select_capability
from app.modules.wiki.capabilities.registry_schema import CapabilityDefinition

TASK_TYPES = ("owner_lookup", "entity_lookup", "overview")
MODULE_KEYS = (None, "catasto", "utenze", "")
SLOT_NAMES = ("comune", "foglio", "particella", "uuid")
SLOT_VALUES = (None, "", "  ", "x")


def _reference_select(
    capabilities: tuple[CapabilityDefinition, ...],
    *,
    task_type: str,
    module_hint: str | None,
    extracted_slots: dict[str, str | None],
) -> CapabilityDefinition | None:
    candidates: list[tuple[int, CapabilityDefinition]] = []
    for capability in capabilities:
        if capability.task_type != task_type:
            continue
        module_score = 1 if module_hint is not None and capability.module_key == module_hint else 0
        generic_score = 0 if capability.module_key is None else -1
        if (
            capability.module_key is not None
            and module_hint is not None
            and capability.module_key != module_hint
        ):
            continue
        filled_bonus = 1 if not capability.missing_slots(extracted_slots) else 0
        candidates.append((module_score + generic_score + filled_bonus, capability))
    if not candidates:
        return None
    candidates.sort(key=lambda item: item[0], reverse=True)
    return candidates[0][1]


def _random_capability(rng: random.Random, index: int) -> CapabilityDefinition:
    required_slots = tuple(
        tuple(rng.sample(SLOT_NAMES, rng.randint(1, 2))) for _ in range(rng.randint(0, 2))
    )
    return CapabilityDefinition(
        name=f"cap-{index}",
        task_type=rng.choice(TASK_TYPES),
        module_key=rng.choice(MODULE_KEYS),
        required_slots=required_slots,
    )


def _random_slots(rng: random.Random) -> dict[str, str | None]:
    return {
        name: rng.choice(SLOT_VALUES)
        for name in rng.sample(SLOT_NAMES, rng.randint(0, len(SLOT_NAMES)))
    }


def _cap(
    name: str, module_key: str | None, *, slots: tuple[tuple[str, ...], ...] = ()
) -> CapabilityDefinition:
    return CapabilityDefinition(
        name=name, task_type="t", module_key=module_key, required_slots=slots
    )


def test_differential_on_generated_catalogs(monkeypatch: pytest.MonkeyPatch) -> None:
    rng = random.Random(471)
    for _ in range(4000):
        catalog = tuple(_random_capability(rng, index) for index in range(rng.randint(0, 7)))
        monkeypatch.setattr(registry_loader, "CAPABILITIES", catalog)
        task_type = rng.choice(TASK_TYPES)
        module_hint = rng.choice((*MODULE_KEYS, "altro"))
        slots = _random_slots(rng)
        expected = _reference_select(
            catalog, task_type=task_type, module_hint=module_hint, extracted_slots=slots
        )
        actual = select_capability(
            task_type=task_type, module_hint=module_hint, extracted_slots=slots
        )
        assert actual is expected


def test_differential_exhaustive_on_small_catalogs(monkeypatch: pytest.MonkeyPatch) -> None:
    pool = (
        _cap("generic-open", None),
        _cap("generic-slots", None, slots=(("uuid",),)),
        _cap("catasto-open", "catasto"),
        _cap("catasto-slots", "catasto", slots=(("uuid",),)),
        _cap("empty-key", ""),
        _cap("utenze-open", "utenze"),
    )
    for size in range(4):
        for catalog in itertools.permutations(pool, size):
            monkeypatch.setattr(registry_loader, "CAPABILITIES", catalog)
            for module_hint in (None, "catasto", "", "altro"):
                for slots in ({}, {"uuid": "1"}):
                    expected = _reference_select(
                        catalog, task_type="t", module_hint=module_hint, extracted_slots=slots
                    )
                    actual = select_capability(
                        task_type="t", module_hint=module_hint, extracted_slots=slots
                    )
                    assert actual is expected


def test_differential_on_real_catalog() -> None:
    task_types = [*sorted({capability.task_type for capability in CAPABILITIES}), "unknown"]
    module_hints = [
        None,
        "altro",
        *sorted({c.module_key for c in CAPABILITIES if c.module_key is not None}),
    ]
    slot_names = sorted(
        {slot for c in CAPABILITIES for group in c.required_slots for slot in group}
    )
    slot_sets = [{}, dict.fromkeys(slot_names, "x"), dict.fromkeys(slot_names, " ")]
    for task_type, module_hint, slots in itertools.product(task_types, module_hints, slot_sets):
        expected = _reference_select(
            CAPABILITIES, task_type=task_type, module_hint=module_hint, extracted_slots=slots
        )
        actual = select_capability(
            task_type=task_type, module_hint=module_hint, extracted_slots=slots
        )
        assert actual is expected


def test_returns_none_without_task_type_match(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(registry_loader, "CAPABILITIES", (_cap("a", None),))

    assert select_capability(task_type="other", module_hint=None, extracted_slots={}) is None


def test_returns_none_when_only_other_modules_match_hint(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(registry_loader, "CAPABILITIES", (_cap("u", "utenze"),))

    assert select_capability(task_type="t", module_hint="catasto", extracted_slots={}) is None


def test_without_hint_specific_capability_is_penalized(monkeypatch: pytest.MonkeyPatch) -> None:
    specific = _cap("specific", "catasto")
    generic = _cap("generic", None)
    monkeypatch.setattr(registry_loader, "CAPABILITIES", (specific, generic))

    assert select_capability(task_type="t", module_hint=None, extracted_slots={}) is generic


def test_without_hint_specific_capability_wins_only_alone(monkeypatch: pytest.MonkeyPatch) -> None:
    specific = _cap("specific", "catasto")
    monkeypatch.setattr(registry_loader, "CAPABILITIES", (specific,))

    assert select_capability(task_type="t", module_hint=None, extracted_slots={}) is specific


def test_filled_slots_break_ties_and_first_wins_among_equals(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    unfilled = _cap("unfilled", "catasto", slots=(("uuid",),))
    first = _cap("first", None)
    second = _cap("second", "catasto")
    monkeypatch.setattr(registry_loader, "CAPABILITIES", (unfilled, first, second))

    assert select_capability(task_type="t", module_hint="catasto", extracted_slots={}) is first


def test_tie_between_penalized_specific_and_unfilled_generic_keeps_order(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    specific = _cap("specific", "catasto")
    generic = _cap("generic", None, slots=(("uuid",),))
    monkeypatch.setattr(registry_loader, "CAPABILITIES", (specific, generic))

    # specific: 1 (filled) - 1 (no hint) == generic: 0 (unfilled) -> first wins.
    assert select_capability(task_type="t", module_hint=None, extracted_slots={}) is specific
