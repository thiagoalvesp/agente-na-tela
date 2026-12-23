"""Grafo do agente: modelo -> tela -> modelo ... -> fim.

O nó `tela` não executa nada no servidor. Ele pausa o grafo com `interrupt()`,
o navegador executa a ação na tela real e o grafo retoma com o resultado.
"""

import json
from typing import Any

from langchain_core.language_models import BaseChatModel
from langchain_core.messages import (
    AIMessage,
    AnyMessage,
    HumanMessage,
    RemoveMessage,
    SystemMessage,
    ToolMessage,
)
from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.graph import END, START, MessagesState, StateGraph
from langgraph.types import interrupt

from .prompt import com_tela, sistema

MAX_PASSOS = 8  # idas ao modelo por pedido do usuário
MAX_TURNOS = 12  # pedidos do usuário mantidos no histórico


class Estado(MessagesState):
    ferramentas: list[dict[str, Any]]
    passos: int


def separar_antigas(mensagens: list[AnyMessage]) -> tuple[list[AnyMessage], list[AnyMessage]]:
    """Corta o histórico sempre no início de um pedido, nunca no meio de uma ação."""
    pedidos = [i for i, m in enumerate(mensagens) if isinstance(m, HumanMessage)]
    corte = pedidos[-MAX_TURNOS] if len(pedidos) > MAX_TURNOS else 0
    return mensagens[:corte], mensagens[corte:]


def criar_grafo(llm: BaseChatModel, checkpointer: BaseCheckpointSaver):
    async def modelo(estado: Estado) -> dict:
        antigas, historico = separar_antigas(estado["messages"])
        ultimo = estado["passos"] + 1 >= MAX_PASSOS
        alvo: Any = llm
        if estado["ferramentas"]:
            opcoes = {"tool_choice": "none"} if ultimo else {}
            alvo = llm.bind_tools(
                [{"type": "function", "function": f} for f in estado["ferramentas"]], **opcoes
            )
        resposta = await alvo.ainvoke([SystemMessage(sistema()), *historico])
        if ultimo and (resposta.tool_calls or resposta.invalid_tool_calls):
            # Uma chamada sem resposta quebraria a próxima mensagem do usuário.
            texto = resposta.text or "Parei aqui: foram ações demais para um pedido só."
            resposta = AIMessage(content=texto, id=resposta.id)
        return {
            "messages": [*(RemoveMessage(id=m.id) for m in antigas), resposta],
            "passos": estado["passos"] + 1,
        }

    def tela(estado: Estado) -> dict:
        ultima = estado["messages"][-1]
        mensagens: list[Any] = [
            ToolMessage("Argumentos em JSON inválido. Chame de novo.", tool_call_id=c["id"], status="error")
            for c in ultima.invalid_tool_calls
        ]
        if not ultima.tool_calls:
            return {"messages": mensagens}

        retorno = interrupt(
            {"calls": [{"id": c["id"], "name": c["name"], "args": c["args"]} for c in ultima.tool_calls]}
        )
        resultados = {r["id"]: r for r in retorno["resultados"]}
        for c in ultima.tool_calls:
            r = resultados.get(c["id"], {"ok": False, "content": "Ação cancelada: a tela não respondeu."})
            mensagens.append(
                ToolMessage(
                    json.dumps(r["content"], ensure_ascii=False),
                    tool_call_id=c["id"],
                    name=c["name"],
                    status="success" if r["ok"] else "error",
                )
            )
        novo = {"messages": mensagens, "ferramentas": retorno["ferramentas"]}
        if retorno.get("mensagem"):
            # O usuário escreveu de novo sem esperar a ação anterior terminar.
            mensagens.append(HumanMessage(com_tela(retorno["tela"], retorno["mensagem"])))
            novo["passos"] = 0
        else:
            mensagens[-1].content = com_tela(retorno["tela"], mensagens[-1].content)
        return novo

    def rota(estado: Estado) -> str:
        ultima = estado["messages"][-1]
        return "tela" if ultima.tool_calls or ultima.invalid_tool_calls else END

    g = StateGraph(Estado)
    g.add_node("modelo", modelo)
    g.add_node("tela", tela)
    g.add_edge(START, "modelo")
    g.add_conditional_edges("modelo", rota, ["tela", END])
    g.add_edge("tela", "modelo")
    return g.compile(checkpointer=checkpointer)
