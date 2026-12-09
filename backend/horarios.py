"""
Configuração do horário de atendimento, por dia da semana.

Guardada como JSON em Empresa.horarios (NULL = usa o padrão).
Índice do dia = 0 domingo ... 6 sábado (igual ao getDay() do JavaScript,
pra bater com o front sem conversão).

Forma:
{
  "passo": 30,
  "semana": [
    {"aberto": false, "abertura": "08:00", "fechamento": "18:00", "intervalos": []},  # dom
    {"aberto": true,  "abertura": "09:00", "fechamento": "19:00",
     "intervalos": [{"de": "12:00", "ate": "13:00"}]},                                 # seg
    ...  # 7 itens no total
  ]
}
"""
import json


def _dia(aberto: bool, abertura="08:00", fechamento="18:00", intervalos=None) -> dict:
    return {"aberto": aberto, "abertura": abertura, "fechamento": fechamento,
            "intervalos": intervalos or []}


def padrao() -> dict:
    """Mesmo comportamento de antes: só domingo fechado, 8h–18h, passo 30."""
    return {"passo": 30, "semana": [_dia(d != 0) for d in range(7)]}


def carregar(empresa) -> dict:
    """Config da empresa, ou o padrão se ela nunca configurou / dado inválido."""
    bruto = getattr(empresa, "horarios", None)
    if not bruto:
        return padrao()
    try:
        cfg = json.loads(bruto)
        if isinstance(cfg, dict) and isinstance(cfg.get("semana"), list) and len(cfg["semana"]) == 7:
            return cfg
    except Exception:
        pass
    return padrao()
