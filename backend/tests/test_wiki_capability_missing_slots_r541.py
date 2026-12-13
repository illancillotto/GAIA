from __future__ import annotations

import pytest

from app.modules.wiki.capabilities.registry_schema import CapabilityDefinition


class _RecordingSlots(dict[str, object]):
    def __init__(self, *args: object, **kwargs: object) -> None:
        super().__init__(*args, **kwargs)
        self.lookups: list[str] = []

    def get(self, key: str, default: object = None) -> object:
        self.lookups.append(key)
        return super().get(key, default)


def _capability(*required_slots: tuple[str, ...]) -> CapabilityDefinition:
    return CapabilityDefinition(
        name="test.capability",
        task_type="test",
        module_key=None,
        required_slots=required_slots,
    )


@pytest.mark.parametrize("extracted_slots", [{}, {"comune": None}, {"comune": "Oristano"}])
def test_missing_slots_without_required_slots_is_empty(
    extracted_slots: dict[str, str | None],
) -> None:
    assert _capability().missing_slots(extracted_slots) == ()


def test_missing_slots_empty_when_preferred_group_is_filled() -> None:
    capability = _capability(("comune", "foglio"), ("uuid",))

    assert capability.missing_slots({"comune": "Oristano", "foglio": "24"}) == ()


def test_missing_slots_empty_when_alternative_group_is_filled() -> None:
    capability = _capability(("comune", "foglio"), ("uuid",))

    assert capability.missing_slots({"comune": "Oristano", "foglio": None, "uuid": " x "}) == ()


def test_missing_slots_empty_when_a_group_has_no_slots() -> None:
    assert _capability(("comune",), ()).missing_slots({}) == ()


def test_missing_slots_reports_preferred_group_in_declared_order() -> None:
    capability = _capability(("particella", "comune", "foglio", "comune"), ("uuid",))

    missing = capability.missing_slots(
        {"comune": "  ", "foglio": "24", "particella": None, "uuid": ""}
    )

    assert missing == ("particella", "comune", "comune")


def test_missing_slots_treats_absent_none_empty_and_blank_as_missing() -> None:
    capability = _capability(("a", "b", "c", "d", "e"))

    missing = capability.missing_slots({"b": None, "c": "", "d": " \t\n", "e": "0"})

    assert missing == ("a", "b", "c", "d")


def test_missing_slots_lookup_sequence_short_circuits_per_group() -> None:
    capability = _capability(("a", "b", "c"), ("d", "e"), ("f",))
    extracted_slots = _RecordingSlots(
        {"a": "1", "b": None, "c": "3", "d": "4", "e": " ", "f": None}
    )

    assert capability.missing_slots(extracted_slots) == ("b",)  # type: ignore[arg-type]
    assert extracted_slots.lookups == ["a", "b", "d", "e", "f", "a", "b", "c"]


def test_missing_slots_stops_at_first_filled_group() -> None:
    capability = _capability(("a", "b"), ("c",), ("d",))
    extracted_slots = _RecordingSlots({"a": None, "b": 7, "c": "x", "d": 9})

    assert capability.missing_slots(extracted_slots) == ()  # type: ignore[arg-type]
    assert extracted_slots.lookups == ["a", "c"]
