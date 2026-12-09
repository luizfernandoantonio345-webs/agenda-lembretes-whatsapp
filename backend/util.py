import re
from datetime import datetime
from zoneinfo import ZoneInfo

TZ = ZoneInfo("America/Sao_Paulo")


def agora_local() -> datetime:
    """Hora de São Paulo sem fuso (o servidor pode estar em UTC).
    Todos os horários do sistema são 'hora da parede' do Brasil."""
    return datetime.now(TZ).replace(tzinfo=None)


def normalizar_telefone(valor: str) -> str:
    """Valida e devolve o celular no formato 55DDNNNNNNNNN.
    Rígido de propósito: número errado = mensagem para a pessoa errada."""
    d = re.sub(r"\D", "", valor or "")
    if d.startswith("55") and len(d) in (12, 13):
        d = d[2:]
    if len(d) == 10:
        raise ValueError("Inclua o 9 depois do DDD: o celular deve ter 11 dígitos")
    if len(d) != 11 or d[0] == "0" or d[1] == "0":
        raise ValueError("Telefone inválido: use DDD + celular (ex.: 31 99999-1111)")
    if d[2] != "9":
        raise ValueError("Celular deve começar com 9 depois do DDD")
    return "55" + d
