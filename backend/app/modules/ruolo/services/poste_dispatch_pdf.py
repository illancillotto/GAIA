"""One A4 PDF for Posta Online, which prints every page on A4.

Pages already A4 are copied as they are. Larger or smaller pages, such as the A2
maps exported from QGIS, are scaled to fit an A4 portrait sheet keeping their
proportions; landscape pages are turned a quarter so they use the long side.
Nothing is resampled: images keep their resolution and the size is not reduced.
"""

from io import BytesIO

from pypdf import PageObject, PdfReader, PdfWriter, Transformation
from pypdf.errors import PyPdfError

from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict

A4_WIDTH, A4_HEIGHT = 595.276, 841.89
TOLERANCE = 2.0


def _is_a4(width: float, height: float) -> bool:
    return abs(width - A4_WIDTH) <= TOLERANCE and abs(height - A4_HEIGHT) <= TOLERANCE


def a4_page(page: PageObject) -> PageObject:
    # Applies /Rotate to the content and moves the media box to the origin.
    page.transfer_rotation_to_content()
    width, height = float(page.mediabox.width), float(page.mediabox.height)
    if _is_a4(width, height):
        return page
    landscape = width > height
    fitted_width, fitted_height = (height, width) if landscape else (width, height)
    scale = min(A4_WIDTH / fitted_width, A4_HEIGHT / fitted_height)
    transform = Transformation()
    if landscape:
        # A quarter turn counterclockwise, then back into the positive quadrant.
        transform = transform.rotate(90).translate(height, 0)
    transform = transform.scale(scale).translate(
        (A4_WIDTH - fitted_width * scale) / 2, (A4_HEIGHT - fitted_height * scale) / 2
    )
    sheet = PageObject.create_blank_page(width=A4_WIDTH, height=A4_HEIGHT)
    sheet.merge_transformed_page(page, transform)
    return sheet


def compose(parts: list[tuple[str, bytes]]) -> bytes:
    """Join the labelled PDFs in order; an unreadable part names itself in the error."""
    writer = PdfWriter()
    for label, content in parts:
        try:
            pages = list(PdfReader(BytesIO(content)).pages)
            for page in pages:
                writer.add_page(a4_page(page))
        except (PyPdfError, ValueError, KeyError) as exc:
            raise DispatchConflict(f"{label}: PDF non leggibile ({exc})") from exc
    for page in writer.pages:
        page.compress_content_streams()
    output = BytesIO()
    writer.write(output)
    return output.getvalue()
