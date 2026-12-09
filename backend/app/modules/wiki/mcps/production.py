"""MCP tools for authorized, read-only GAIA production summaries."""

import json
from datetime import UTC, datetime
from decimal import Decimal

import anyio
from mcp import types
from mcp.server import Server
from pydantic import ValidationError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from .data.inputs import Input, Year
from .docs.corpus import digest
from .production_queries import catasto_summary, ruolo_summary, utenze_summary

SOURCE = "gaia_production_aggregates"
VERSION = "gaia-production-summaries-v1"


class RuoloSummaryInput(Input):
    tax_year: Year


TOOLS = {
    "get_utenze_summary": (
        "utenze.read",
        Input,
        utenze_summary,
        "Conteggi complessivi dei soggetti registrati in Utenze, per stato, da GAIA produzione.",
    ),
    "get_catasto_summary": (
        "catasto.read",
        Input,
        catasto_summary,
        "Conteggio delle particelle correnti non soppresse, superficie registrata in m² e "
        "distretti attivi da GAIA produzione.",
    ),
    "get_ruolo_summary": (
        "ruolo.read",
        RuoloSummaryInput,
        ruolo_summary,
        "Importi degli avvisi importati per anno e riscontro nel Registro Avvisi di GAIA. "
        "L'assenza di una notifica perfezionata nel registro non prova la mancata notifica. "
        "Il conteggio dei soggetti riguarda solo gli avvisi con collegamento anagrafico.",
    ),
}


def read_summary(session_factory, query, arguments):
    with session_factory() as db, db.begin():
        db.execute(text("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY"))
        db.execute(text("SET LOCAL statement_timeout = '8s'"))
        values = query(db, **arguments)
    return {
        key: str(value) if isinstance(value, Decimal) else value for key, value in values.items()
    }


def error_result(code):
    return {"source": SOURCE, "error": {"code": code}}


async def execute_summary(session_factory, tool, arguments, scopes):
    if tool not in TOOLS:
        return error_result("UNKNOWN_TOOL")
    scope, inputs, query, _ = TOOLS[tool]
    if scope not in scopes:
        return error_result("PERMISSION_DENIED")
    try:
        validated = inputs.model_validate(arguments).model_dump()
        data = await anyio.to_thread.run_sync(read_summary, session_factory, query, validated)
    except ValidationError:
        return error_result("INVALID_ARGUMENT")
    except SQLAlchemyError:
        return error_result("SOURCE_UNAVAILABLE")
    return {"data": data, "source": SOURCE, "retrieved_at": datetime.now(UTC).isoformat()}


def create_production_server(session_factory, audit, context_factory):
    async def list_tools(_context, _params):
        scopes = context_factory().scopes
        return types.ListToolsResult(
            tools=[
                types.Tool(
                    name=name,
                    description=description,
                    input_schema=inputs.model_json_schema(),
                    annotations=types.ToolAnnotations(
                        read_only_hint=True, destructive_hint=False, open_world_hint=False
                    ),
                )
                for name, (scope, inputs, _, description) in TOOLS.items()
                if scope in scopes
            ]
        )

    async def call_tool(_context, params):
        context = context_factory()
        result = await execute_summary(
            session_factory, params.name, params.arguments or {}, context.scopes
        )
        status = result.get("error", {}).get("code", "ok")
        event = {
            "principal": digest(context.principal.encode())[:24],
            "permission_scope": TOOLS.get(params.name, ("unknown",))[0],
            "dataset_or_corpus_version": VERSION,
            "request_id": context.request_id,
            "tool_name": params.name if params.name in TOOLS else "unknown",
            "status": status,
        }
        try:
            audit.record(event, {}, {"status": status})
        except Exception:
            result = error_result("AUDIT_UNAVAILABLE")
        return types.CallToolResult(
            structured_content=result,
            content=[types.TextContent(type="text", text=json.dumps(result, ensure_ascii=False))],
            is_error="error" in result,
        )

    return Server(
        "GAIA Produzione",
        version=VERSION,
        instructions=(
            "Solo riepiloghi aggregati in sola lettura. Cita la fonte GAIA di produzione. "
            "Distingui l'assenza di riscontro nel Registro Avvisi da una mancata notifica accertata."
        ),
        on_list_tools=list_tools,
        on_call_tool=call_tool,
    )
