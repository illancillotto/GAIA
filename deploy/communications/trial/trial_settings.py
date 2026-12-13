"""Each rehearsal process serves a single channel and its dedicated database."""

from os import environ

CHANNEL = environ.get("GAIA_TRIAL_CHANNEL", "pec")
LABEL, SENDER, DATABASE, PREFIX, TAX_PREFIX = {
    "pec": ("PEC", "tributi.cbo@pec.it", "collaudo_colleghi", "9902100", "PROVAPEC"),
    "email": ("Email", "tributi@bonificaoristanese.it", "collaudo_email", "9902200", "PROVAEML"),
}[CHANNEL]
BATCH = f"Prove ripetibili {LABEL} 2021"
