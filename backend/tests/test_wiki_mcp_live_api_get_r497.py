"""Characterization of GaiaAPI.get against a fake in-memory transport (no network)."""

import httpx
import pytest

from app.modules.wiki.mcps.live.api import GaiaAPI, SourceError

pytestmark = pytest.mark.anyio


@pytest.fixture
def anyio_backend():
    return "asyncio"


def _api(handler):
    return GaiaAPI("https://gaia.lan/", "session-r497", transport=httpx.MockTransport(handler))


@pytest.mark.parametrize(
    ("content", "expected"),
    [(b"{}", {}), (b"[]", []), (b'[1, {"a": null}]', [1, {"a": None}]), (b"null", None)],
)
async def test_get_returns_json_objects_arrays_and_null_with_the_same_request(content, expected):
    requests = []

    def handle(request):
        requests.append(request)
        return httpx.Response(200, content=content)

    api = _api(handle)
    try:
        assert await api.get("/api/search", params={"q": "x y", "limit": 2}) == expected
    finally:
        await api.close()
    assert len(requests) == 1
    request = requests[0]
    assert request.method == "GET"
    assert str(request.url) == "https://gaia.lan/api/search?q=x+y&limit=2"
    assert request.headers["authorization"] == "Bearer session-r497"


@pytest.mark.parametrize("content", [b'"text"', b"1", b"1.5", b"false"])
async def test_get_rejects_json_scalars(content):
    api = _api(lambda request: httpx.Response(200, content=content))
    try:
        with pytest.raises(SourceError, match=r"^INVALID_SOURCE_RESPONSE$") as caught:
            await api.get("/api/search")
    finally:
        await api.close()
    assert caught.value.__cause__ is None


async def test_get_accepts_exactly_the_size_limit():
    content = b"{}" + b" " * (65536 - 2)
    api = _api(lambda request: httpx.Response(200, content=content))
    try:
        assert await api.get("/api/search") == {}
    finally:
        await api.close()


async def test_get_status_errors_are_not_rewrapped_and_body_is_not_read():
    iterated = []

    class Body(httpx.AsyncByteStream):
        async def __aiter__(self):
            iterated.append(True)
            yield b"{}"

    api = _api(lambda request: httpx.Response(404, stream=Body()))
    try:
        with pytest.raises(SourceError) as caught:
            await api.get("/api/search")
    finally:
        await api.close()
    assert caught.value.args == ("NOT_FOUND",)
    assert caught.value.__cause__ is None
    assert iterated == []


async def test_get_size_error_is_raised_before_parsing_and_not_rewrapped():
    api = _api(lambda request: httpx.Response(200, content=b"\xff" * 65537))
    try:
        with pytest.raises(SourceError) as caught:
            await api.get("/api/search")
    finally:
        await api.close()
    assert caught.value.args == ("SOURCE_RESPONSE_TOO_LARGE",)
    assert caught.value.__cause__ is None


@pytest.mark.parametrize("content", [b"\xff\xfe", b"[1,", b""])
async def test_get_undecodable_or_invalid_bodies_are_sanitized(content):
    api = _api(lambda request: httpx.Response(200, content=content))
    try:
        with pytest.raises(SourceError, match=r"^SOURCE_UNAVAILABLE$") as caught:
            await api.get("/api/search")
    finally:
        await api.close()
    assert isinstance(caught.value.__cause__, ValueError)


async def test_get_mid_stream_transport_error_is_sanitized():
    class BrokenBody(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield b'{"partial": '
            raise httpx.ReadError("private detail")

    api = _api(lambda request: httpx.Response(200, stream=BrokenBody()))
    try:
        with pytest.raises(SourceError, match=r"^SOURCE_UNAVAILABLE$") as caught:
            await api.get("/api/search")
    finally:
        await api.close()
    assert isinstance(caught.value.__cause__, httpx.ReadError)
