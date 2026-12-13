"""A4 composition of the Posta Online document, on synthetic blank pages."""

from io import BytesIO

import pytest
from pypdf import PdfReader, PdfWriter
from pypdf.generic import DecodedStreamObject, NameObject, RectangleObject

from app.modules.ruolo.services.poste_dispatch_pdf import A4_HEIGHT, A4_WIDTH, compose
from app.modules.ruolo.services.poste_dispatch_state import DispatchConflict


def _pdf(width, height, *, rotate=0, origin=(0, 0)):
    writer = PdfWriter()
    page = writer.add_blank_page(width=width, height=height)
    left, bottom = origin
    page.mediabox = RectangleObject([left, bottom, left + width, bottom + height])
    stream = DecodedStreamObject()
    stream.set_data(f"{left} {bottom} {width} {height} re f".encode())
    page[NameObject("/Contents")] = writer._add_object(stream)
    if rotate:
        page.rotate(rotate)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


def _matrix(page) -> list[float]:
    first = page.get_contents().get_data().decode().split("\n")[1]
    return [round(float(value), 3) for value in first.split()[:6]]


def test_every_page_becomes_a4_portrait_keeping_proportions():
    pages = PdfReader(
        BytesIO(
            compose(
                [
                    ("avviso", _pdf(A4_WIDTH, A4_HEIGHT)),
                    ("mappa A2", _pdf(1684, 1191)),
                    ("mappa ruotata", _pdf(1191, 1684, rotate=90)),
                    ("mappa spostata", _pdf(1191, 1684, origin=(100, 50))),
                    ("pagina piccola", _pdf(300, 200)),
                ]
            )
        )
    ).pages
    assert len(pages) == 5
    for page in pages:
        assert [round(float(v), 2) for v in page.mediabox] == [0, 0, 595.28, 841.89]
    assert _matrix(pages[0]) == [1, 0, 0, 1, 0, 0]
    # The A2 landscape map is turned a quarter and halved: 1684 x 1191 on 841.89 x 595.28.
    scale = min(A4_WIDTH / 1191, A4_HEIGHT / 1684)
    assert _matrix(pages[1]) == [0, round(scale, 3), round(-scale, 3), 0, 595.276, 0.103]
    assert _matrix(pages[2])[:4] == [0, round(scale, 3), round(-scale, 3), 0]
    # A portrait page away from the origin is moved back by pypdf, then scaled.
    assert _matrix(pages[3]) == [round(scale, 3), 0, 0, round(scale, 3), 0, 0.103]
    assert b"-100 -50 cm" in pages[3].get_contents().get_data()
    assert _matrix(pages[4])[:4] == [0, 2.806, -2.806, 0]


def test_unreadable_part_names_itself():
    with pytest.raises(DispatchConflict, match="Allegato finto: PDF non leggibile"):
        compose([("avviso", _pdf(A4_WIDTH, A4_HEIGHT)), ("Allegato finto", b"non un pdf")])
