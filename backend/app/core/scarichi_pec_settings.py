from pydantic import Field

from app.core.ruoli_export_settings import RuoliExportSettings


class ScarichiPecSettings(RuoliExportSettings):
    """Real test PECs of the drainage notices; both backend and communications worker read them."""

    scarichi_pec_test_enabled: bool = Field(default=False, alias="SCARICHI_PEC_TEST_ENABLED")
    # Exact addresses, comma separated: a test PEC never reaches anyone else.
    scarichi_pec_test_recipients: str = Field(default="", alias="SCARICHI_PEC_TEST_RECIPIENTS")

    @property
    def scarichi_pec_test_allowlist(self) -> frozenset[str]:
        return frozenset(
            item.strip().lower()
            for item in self.scarichi_pec_test_recipients.split(",")
            if item.strip()
        )
