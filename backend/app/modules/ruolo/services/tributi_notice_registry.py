from __future__ import annotations

import hashlib
import json
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.ruolo.models import (
    RuoloTributiNoticeNumber,
    RuoloTributiReminderBatch,
    RuoloTributiReminderBatchItem,
)

MAX_NOTICE_PROGRESSIVE = 99_999
# The TD 896 customer code carries the notice number plus a "9" discriminant in 16 digits.
TD896_MAX_NOTICE_DIGITS = 15
_REISSUABLE_STATUSES = frozenset({"reserved", "generation_failed"})


def build_notice_number(*, emission_year: int, reference_years: list[int], progressive: int) -> str:
    # Only first and last year: 3+ years must still fit the 15-digit TD 896 limit.
    years = sorted(set(reference_years))
    years_suffix = "".join(f"{year % 100:02d}" for year in years[:1] + years[1:][-1:])
    return f"1{emission_year}{years_suffix}{progressive:05d}"


def notice_number_variants(number: str) -> list[str]:
    # Distinct spellings with leading zeros can share a TD 896 code.
    digits = number.lstrip("0")
    return [digits.zfill(length) for length in range(len(digits), TD896_MAX_NOTICE_DIGITS + 1)]


def _candidate_identity(
    candidate: dict[str, Any],
    *,
    reference_years: list[int],
) -> tuple[str, tuple[int, ...], tuple[str, ...]]:
    tax_code = _normalise_tax_code(candidate["codice_fiscale"])
    years = tuple(sorted(set(reference_years)))
    avviso_ids = tuple(sorted({str(avviso["id"]) for avviso in candidate["avvisi"]}))
    return tax_code, years, avviso_ids


def build_notice_identity_key(
    candidate: dict[str, Any],
    *,
    emission_year: int,
    reference_years: list[int],
) -> str:
    identity = _candidate_identity(candidate, reference_years=reference_years)
    encoded = json.dumps(
        (emission_year, *identity), ensure_ascii=True, separators=(",", ":")
    )
    return hashlib.sha256(encoded.encode("ascii")).hexdigest()


# Kept as a private alias for callers/tests that still use the pre-public name.
_identity_key = build_notice_identity_key


def _normalise_tax_code(value: object) -> str:
    return "".join(
        character
        for character in str(value or "").upper()
        if character in "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
    )


def _payload_identity(
    payload: dict[str, Any],
) -> tuple[str, tuple[int, ...], tuple[str, ...]]:
    years = payload.get("years") if isinstance(payload.get("years"), list) else []
    parsed_years = tuple(
        sorted(
            {
                int(year)
                for year in years
                if isinstance(year, int) or str(year).strip().isdigit()
            }
        )
    )
    avvisi = payload.get("avvisi") if isinstance(payload.get("avvisi"), list) else []
    avviso_ids = tuple(
        sorted(
            {
                str(avviso["id"])
                for avviso in avvisi
                if isinstance(avviso, dict) and avviso.get("id")
            }
        )
    )
    return _normalise_tax_code(payload.get("codice_fiscale")), parsed_years, avviso_ids


def _payload_int(payload: dict[str, Any], key: str) -> int | None:
    value = payload.get(key)
    if isinstance(value, bool):
        return None
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def find_existing_notice_payload(
    db: Session,
    *,
    emission_year: int,
    candidate: dict[str, Any],
    reference_years: list[int],
) -> dict[str, Any] | None:
    expected_identity = _candidate_identity(candidate, reference_years=reference_years)
    payloads = db.scalars(
        select(RuoloTributiReminderBatchItem.payload_json)
        .join(
            RuoloTributiReminderBatch,
            RuoloTributiReminderBatch.id == RuoloTributiReminderBatchItem.batch_id,
        )
        .order_by(RuoloTributiReminderBatchItem.created_at.desc())
    ).all()
    for payload in payloads:
        if (
            not isinstance(payload, dict)
            or _payload_int(payload, "notice_emission_year") != emission_year
        ):
            continue
        notice_number = str(payload.get("notice_number") or "")
        notice_progressive = _payload_int(payload, "notice_progressive")
        if (
            notice_number
            and notice_progressive is not None
            and _payload_identity(payload) == expected_identity
        ):
            return {
                "notice_number": notice_number,
                "notice_progressive": notice_progressive,
            }
    return None


def next_notice_progressive(db: Session, *, emission_year: int) -> int:
    year_start = datetime(emission_year, 1, 1, tzinfo=UTC)
    year_end = datetime(emission_year + 1, 1, 1, tzinfo=UTC)
    payloads = db.scalars(
        select(RuoloTributiReminderBatchItem.payload_json)
        .join(
            RuoloTributiReminderBatch,
            RuoloTributiReminderBatch.id == RuoloTributiReminderBatchItem.batch_id,
        )
        .where(
            RuoloTributiReminderBatch.generated_at >= year_start,
            RuoloTributiReminderBatch.generated_at < year_end,
        )
    ).all()
    max_progressive = (
        db.scalar(
            select(func.max(RuoloTributiNoticeNumber.progressive)).where(
                RuoloTributiNoticeNumber.emission_year == emission_year
            )
        )
        or 0
    )
    for payload in payloads:
        if (
            not isinstance(payload, dict)
            or _payload_int(payload, "notice_emission_year") != emission_year
        ):
            continue
        max_progressive = max(
            max_progressive, _payload_int(payload, "notice_progressive") or 0
        )
    return max_progressive + 1


def insert_notice_reservation(
    db: Session,
    *,
    emission_year: int,
    progressive: int,
    notice_number: str,
    identity_key: str,
) -> RuoloTributiNoticeNumber | None:
    try:
        with db.begin_nested():
            reservation = RuoloTributiNoticeNumber(
                emission_year=emission_year,
                progressive=progressive,
                notice_number=notice_number,
                identity_key=identity_key,
                status="reserved",
            )
            db.add(reservation)
            db.flush()
        return reservation
    except IntegrityError:
        return None


def _reservation_for_identity(
    db: Session, identity_key: str
) -> RuoloTributiNoticeNumber | None:
    return db.scalar(
        select(RuoloTributiNoticeNumber).where(
            RuoloTributiNoticeNumber.identity_key == identity_key
        )
    )


def _next_generated_progressive(
    db: Session, *, emission_year: int, reference_years: list[int]
) -> int:
    first = next_notice_progressive(db, emission_year=emission_year)
    for progressive in range(first, MAX_NOTICE_PROGRESSIVE + 1):
        number = build_notice_number(
            emission_year=emission_year, reference_years=reference_years, progressive=progressive
        )
        aliases = notice_number_variants(number)[1:]
        used_alias = select(RuoloTributiNoticeNumber.id).where(
            RuoloTributiNoticeNumber.notice_number.in_(aliases)
        )
        if db.scalar(used_alias.limit(1)) is None:
            return progressive
    return MAX_NOTICE_PROGRESSIVE + 1


def _reissue_if_over_td896_limit(
    db: Session,
    reservation: RuoloTributiNoticeNumber,
    reference_years: list[int],
) -> RuoloTributiNoticeNumber:
    """Rewrite numbers reserved before the first/last-year rule that never produced a document."""
    if (
        len(reservation.notice_number) > TD896_MAX_NOTICE_DIGITS
        and reservation.status in _REISSUABLE_STATUSES
    ):
        reservation.notice_number = build_notice_number(
            emission_year=reservation.emission_year,
            reference_years=reference_years,
            progressive=reservation.progressive,
        )
        db.flush()
    return reservation


def reserve_notice_number(
    db: Session,
    *,
    emission_year: int,
    candidate: dict[str, Any],
    reference_years: list[int],
) -> RuoloTributiNoticeNumber:
    identity_key = _identity_key(
        candidate,
        emission_year=emission_year,
        reference_years=reference_years,
    )
    existing = _reservation_for_identity(db, identity_key)
    if existing is not None:
        return _reissue_if_over_td896_limit(db, existing, reference_years)

    legacy = find_existing_notice_payload(
        db,
        emission_year=emission_year,
        candidate=candidate,
        reference_years=reference_years,
    )
    if legacy is not None:
        adopted = insert_notice_reservation(
            db,
            emission_year=emission_year,
            progressive=legacy["notice_progressive"],
            notice_number=legacy["notice_number"],
            identity_key=identity_key,
        )
        if adopted is not None:
            return adopted
        existing = _reservation_for_identity(db, identity_key)
        if existing is not None:
            return existing

    for _attempt in range(100):
        progressive = _next_generated_progressive(db, emission_year=emission_year, reference_years=reference_years)
        if progressive > MAX_NOTICE_PROGRESSIVE:
            raise RuntimeError(
                f"Progressivi sollecito esauriti per l'anno {emission_year}"
            )
        reservation = insert_notice_reservation(
            db,
            emission_year=emission_year,
            progressive=progressive,
            notice_number=build_notice_number(
                emission_year=emission_year,
                reference_years=reference_years,
                progressive=progressive,
            ),
            identity_key=identity_key,
        )
        if reservation is not None:
            return reservation
        existing = _reservation_for_identity(db, identity_key)
        if existing is not None:
            return existing
    raise RuntimeError("Impossibile prenotare un progressivo univoco per il sollecito")
