"""Fit the payer identity and address within the v1 TD 896 slip."""

import logging
import textwrap

logger = logging.getLogger("app.modules.ruolo.services.tributi_reminder_service")
# Payer-name font steps (pt) and the "eseguito da" box on the narrower versamento slip.
_BOLLETTINO_PAYER_FONT_STEPS = (8.25, 7.5, 6.75, 6.0)
_BOLLETTINO_PAYER_BOX_WIDTH_MM = 63.5
# max-height 17mm minus a 0.3mm margin so the last line is never clipped.
_BOLLETTINO_PAYER_BOX_HEIGHT_MM = 16.7
_BOLLETTINO_ADDRESS_FONT_PT = 7.05
_BOLLETTINO_ADDRESS_GAP_MM = 0.7
# The slip text is OCR-B, a monospaced face with a 0.723 em advance (measured on the rendered PDF).
_BOLLETTINO_GLYPH_WIDTH_EM = 0.723
_PT_TO_MM = 25.4 / 72


def payer_address(field_values: dict[str, str]) -> str:
    return " ".join(field_values.get("INDIRIZZO_SPEDIZIONE", "").split())


def payer_name(value: str) -> str:
    return " ".join(value.split())


def payer_fit_class(field_values: dict[str, str], *, notice_number: str) -> str:
    name = payer_name(field_values["Denominazione"])
    address = payer_address(field_values)
    cumulative = "Qualifica" in field_values
    address_height = 0.0
    if address:
        address_lines = _estimated_text_lines(address, font_pt=_BOLLETTINO_ADDRESS_FONT_PT)
        address_height = _BOLLETTINO_ADDRESS_GAP_MM + address_lines * _line_height_mm(
            _BOLLETTINO_ADDRESS_FONT_PT, 1.04
        )
    name_text = f"eseguito da: {name}"
    for step, font_pt in enumerate(_BOLLETTINO_PAYER_FONT_STEPS):
        name_height = _estimated_text_lines(name_text, font_pt=font_pt) * _line_height_mm(
            font_pt, 1.05
        )
        if name_height + address_height <= _BOLLETTINO_PAYER_BOX_HEIGHT_MM:
            placement = f" payer-fit-{step}" if step else ""
            return f" payer-cumulative{placement}" if cumulative else placement
    if cumulative:
        raise ValueError("La qualifica completa non entra nello spazio del bollettino TD 896")
    logger.warning(
        "Bollettino TD 896 avviso %s: nome e indirizzo del versante potrebbero non entrare nel riquadro a %spt",
        notice_number,
        _BOLLETTINO_PAYER_FONT_STEPS[-1],
    )
    return f" payer-fit-{len(_BOLLETTINO_PAYER_FONT_STEPS) - 1}"


def _estimated_text_lines(text: str, *, font_pt: float) -> int:
    chars_per_line = int(
        _BOLLETTINO_PAYER_BOX_WIDTH_MM / (font_pt * _PT_TO_MM * _BOLLETTINO_GLYPH_WIDTH_EM)
    )
    return len(textwrap.wrap(text, width=chars_per_line))


def _line_height_mm(font_pt: float, line_height: float) -> float:
    return font_pt * _PT_TO_MM * line_height
