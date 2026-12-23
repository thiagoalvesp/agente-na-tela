import json
import logging
import os
from collections.abc import AsyncIterator
from typing import Any
from uuid import UUID

import openai
from fastapi import FastAPI
from fastapi.responses import StreamingResponse
from langchain_core.messages import AIMessageChunk, HumanMessage
from langgraph.types import Command
from pydantic import BaseModel, Field, model_validator

from .grafo import criar_grafo
from .prompt import com_tela

log = logging.getLogger("agente")


class Resultado(BaseModel):
    id: str
    ok: bool
    content: Any = None


class Ferramenta(BaseModel):
    name: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,64}$")
    description: str = Field(max_length=2000)
    parameters: dict[str, Any]


class Entrada(BaseModel):
    thread_id: UUID
    message: str | None = Field(default=None, min_length=1, max_length=4000)
    tool_results: list[Resultado] | None = None
    screen: dict[str, Any]
    tools: list[Ferramenta] = Field(max_length=32)

    @model_validator(mode="after")
    def _um_dos_dois(self):
        if (self.message is None) == (self.tool_results is None):
            raise ValueError("envie message ou tool_results, um dos dois")
        return self


def evento(nome: str, dados: dict) -> str:
    return f"event: {nome}\ndata: {json.dumps(dados, ensure_ascii=False)}\n\n"


async def conversar(grafo, e: Entrada) -> AsyncIterator[str]:
    config = {"configurable": {"thread_id": str(e.thread_id)}}
    ferramentas = [f.model_dump() for f in e.tools]
    try:
        estado = await grafo.aget_state(config)
        pausado = any(t.interrupts for t in estado.tasks)
        if pausado:
            entrada: Any = Command(
                resume={
                    "resultados": [r.model_dump() for r in e.tool_results or []],
                    "mensagem": e.message,
                    "tela": e.screen,
                    "ferramentas": ferramentas,
                }
            )
        elif e.message is None:
            yield evento("error", {"message": "Esta ação já foi concluída. Envie uma nova mensagem."})
            return
        else:
            entrada = {
                "messages": [HumanMessage(com_tela(e.screen, e.message))],
                "ferramentas": ferramentas,
                "passos": 0,
            }

        async for modo, parte in grafo.astream(entrada, config, stream_mode=["messages", "updates"]):
            if modo == "messages":
                trecho, _ = parte
                if isinstance(trecho, AIMessageChunk) and trecho.text:
                    yield evento("token", {"text": trecho.text})
            elif "__interrupt__" in parte:
                yield evento("ui_calls", parte["__interrupt__"][0].value)
                return
        yield evento("done", {})
    except openai.APIStatusError as erro:
        log.exception("OpenRouter respondeu %s", erro.status_code)
        motivo = {
            401: "A chave do OpenRouter é inválida ou não foi configurada.",
            402: "A conta do OpenRouter está sem créditos.",
            404: "O modelo configurado não existe no OpenRouter.",
            429: "Muitas chamadas ao modelo agora. Tente em instantes.",
        }.get(erro.status_code, "O modelo falhou ao responder. Tente de novo.")
        yield evento("error", {"message": motivo})
    except Exception:
        log.exception("falha na conversa")
        yield evento("error", {"message": "O agente falhou ao responder. Tente de novo."})


def criar_app(grafo) -> FastAPI:
    app = FastAPI(title="Agente de tela")

    @app.get("/healthz")
    def healthz():
        return {"status": "ok"}

    @app.post("/chat")
    def chat(e: Entrada):
        return StreamingResponse(conversar(grafo, e), media_type="text/event-stream")

    return app


def app() -> FastAPI:
    """Fábrica usada pelo uvicorn (--factory)."""
    from langchain_openai import ChatOpenAI
    from langgraph_checkpoint_aws import DynamoDBSaver

    logging.basicConfig(level=logging.INFO)
    logging.getLogger("langgraph_checkpoint_aws").setLevel(logging.WARNING)
    llm = ChatOpenAI(
        model=os.environ["OPENROUTER_MODEL"],
        api_key=os.environ.get("OPENROUTER_API_KEY") or "ausente",
        base_url=os.environ.get("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1"),
        temperature=0,
        timeout=60,
        max_retries=2,
    )
    # AWS_ENDPOINT_URL aponta o boto3 para o emulador; na AWS ela não existe.
    memoria = DynamoDBSaver(
        table_name=os.environ["TABELA_CONVERSAS"],
        ttl_seconds=7 * 24 * 3600,
        consistent_read=True,
        enable_checkpoint_compression=True,  # o histórico guarda retratos da tela
    )
    return criar_app(criar_grafo(llm, memoria))
