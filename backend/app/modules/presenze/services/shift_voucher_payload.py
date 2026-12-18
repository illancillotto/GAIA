"""Shift diagnostics of a day with the night pairing GATE needs for the voucher."""

from app.modules.presenze.services.afternoon_shift_voucher import avventizio_shift_code
from app.modules.presenze.services.overnight_shift import overnight_payload_values
from app.modules.presenze.services.shift_voucher_policy import shift_voucher_profile
from app.modules.presenze.services.shift_worker_rules import shift_record_values


def shift_voucher_record_values(record):
    relevant = shift_voucher_profile(record) or avventizio_shift_code(record)
    return shift_record_values(record) | overnight_payload_values(record, relevant)
