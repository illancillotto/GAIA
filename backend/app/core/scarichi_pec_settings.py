from pydantic import Field

from app.core.ruoli_export_settings import RuoliExportSettings


class ScarichiPecSettings(RuoliExportSettings):
    """Real test PECs of the drainage notices; both backend and communications worker read them."""

    scarichi_pec_test_enabled: bool = Field(default=False, alias="SCARICHI_PEC_TEST_ENABLED")
    # Exact addresses, comma separated: the only recipients, unless the next switch is on.
    scarichi_pec_test_recipients: str = Field(default="", alias="SCARICHI_PEC_TEST_RECIPIENTS")
    # An address written by the approver too, never one of a scarichi taxpayer.
    scarichi_pec_test_free_recipient: bool = Field(
        default=False, alias="SCARICHI_PEC_TEST_FREE_RECIPIENT"
    )

    @property
    def scarichi_pec_test_allowlist(self) -> frozenset[str]:
        return frozenset(
            item.strip().lower()
            for item in self.scarichi_pec_test_recipients.split(",")
            if item.strip()
        )
