"""Gera a base FICTÍCIA de vendas usada na PoC. Sempre produz o mesmo arquivo."""

import csv
import math
import random
from pathlib import Path

SAIDA = Path(__file__).parent.parent / "infra/modules/dados/sementes/vendas.csv"
# (pedidos por mês no início, crescimento mensal)
REGIOES = {
    "Sudeste": (210, 0.004), "Sul": (120, 0.006), "Nordeste": (70, 0.035),
    "Centro-Oeste": (55, 0.012), "Norte": (30, 0.008),
}
# (participação, ticket médio, crescimento mensal)
CATEGORIAS = {
    "Software": (0.45, 2400, 0.010), "Serviços": (0.35, 3600, 0.004), "Hardware": (0.20, 5200, -0.018),
}

random.seed(42)
meses = [f"{2024 + (11 + i) // 12}-{(11 + i) % 12 + 1:02d}" for i in range(24)]  # 2024-12 a 2026-11

with SAIDA.open("w", newline="", encoding="utf-8") as f:
    w = csv.writer(f, lineterminator="\n")
    w.writerow(["mes", "regiao", "categoria", "pedidos", "receita"])
    for i, mes in enumerate(meses):
        m = int(mes[-2:])
        sazonal = 1 + 0.08 * math.sin(m / 12 * 2 * math.pi) + (0.35 if m == 11 else 0) - (0.12 if m == 1 else 0)
        for regiao, (volume, cresc) in REGIOES.items():
            for categoria, (parte, ticket, cresc_cat) in CATEGORIAS.items():
                base = volume * parte * (1 + cresc + cresc_cat) ** i * sazonal
                pedidos = max(1, round(base * random.uniform(0.93, 1.07)))
                w.writerow([mes, regiao, categoria, pedidos, round(pedidos * ticket * random.uniform(0.95, 1.05))])
