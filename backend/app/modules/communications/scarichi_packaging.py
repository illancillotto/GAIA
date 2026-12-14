"""New Scarichi PECs travel as ``pdf_zip_v1``: the notice PDF and one ZIP of maps and details.

Applied when the message row is first inserted, whatever command creates it (draft or
resend). A value already chosen, such as by a test PEC, is kept; existing rows and
every other module or channel keep the ``pdf_parts`` column default.
"""

from sqlalchemy import event, select

from app.modules.ruolo.scarichi.models import ScarichiNotice

from .models import CommunicationMessage
from .packaging import PDF_ZIP_V1, zip_filename
from .scarichi_source import MODULE


@event.listens_for(CommunicationMessage, "before_insert")
def _new_scarichi_pec(mapper, connection, target):
    if target.packaging or target.source_module != MODULE or target.channel != "pec":
        return
    query = select(ScarichiNotice.tax_code).where(ScarichiNotice.id == target.source_entity_id)
    target.packaging = PDF_ZIP_V1
    target.package_filename = zip_filename(target.notice_number, connection.scalar(query))
