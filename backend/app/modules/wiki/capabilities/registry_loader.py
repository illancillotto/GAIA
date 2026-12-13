from __future__ import annotations

from app.modules.wiki.capabilities.catalog import CAPABILITIES
from app.modules.wiki.capabilities.registry_schema import CapabilityDefinition


def select_capability(
    *,
    task_type: str,
    module_hint: str | None,
    extracted_slots: dict[str, str | None],
) -> CapabilityDefinition | None:
    candidates: list[tuple[int, CapabilityDefinition]] = []
    for capability in CAPABILITIES:
        if capability.task_type != task_type:
            continue
        other_module = capability.module_key is not None and capability.module_key != module_hint
        if other_module and module_hint is not None:
            continue
        # Without a hint, module-specific capabilities rank one point below generic ones.
        filled_bonus = 1 if not capability.missing_slots(extracted_slots) else 0
        candidates.append((filled_bonus - int(other_module), capability))
    if not candidates:
        return None
    # max() keeps the first of equal scores, like the former stable reverse sort.
    return max(candidates, key=lambda item: item[0])[1]
