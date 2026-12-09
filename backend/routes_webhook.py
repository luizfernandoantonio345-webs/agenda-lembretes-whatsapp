"""
Webhook da Evolution: a cliente responde "1" (ou "sim") no WhatsApp e o
agendamento dela fica "confirmado" sozinho.

Esta rota NÃO exige login (quem chama é a própria Evolution, de dentro da
rede do Docker). Proteções:
- Não é exposta na internet: o Caddy só publica /api/* e os arquivos estáticos;
  /webhook/* não chega ao backend de fora.
- Segredo na URL (config.WEBHOOK_SECRET) barra chamadas indevidas.
- Nunca devolve erro "de verdade" para a Evolution (evita reenvios): sempre 200.
"""
import hmac

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

import config
import models
from database import get_db
from util import agora_local

router = APIRouter(tags=["webhook"])

# Respostas que contam como "confirmado"
CONFIRMAR = {"1", "sim", "confirmo", "confirmado", "confirmar", "ok"}


def _so_digitos(s: str) -> str:
    return "".join(c for c in s if c.isdigit())


def _canonico(numero: str) -> str:
    """Forma comparável do telefone, ignorando o 9º dígito do celular
    (o WhatsApp às vezes entrega o número sem ele)."""
    d = _so_digitos(numero)
    if not d.startswith("55"):
        d = "55" + d
    if len(d) == 13 and d[4] == "9":  # 55 DD 9 XXXXXXXX -> 55 DD XXXXXXXX
        d = d[:4] + d[5:]
    return d


def _texto_da_mensagem(data: dict) -> str:
    msg = data.get("message") or {}
    texto = (msg.get("conversation")
             or (msg.get("extendedTextMessage") or {}).get("text")
             or "")
    return texto.strip().lower()


def proximo_agendamento_do_telefone(db: Session, empresa_id: int, numero: str):
    """O próximo agendamento futuro dessa cliente (por telefone), nesta empresa."""
    alvo = _canonico(numero)
    agora = agora_local()
    ags = (db.query(models.Agendamento)
           .filter(models.Agendamento.empresa_id == empresa_id,
                   models.Agendamento.inicio > agora)
           .order_by(models.Agendamento.inicio).all())
    for ag in ags:
        if _canonico(ag.cliente.telefone) == alvo:
            return ag
    return None


@router.post("/webhook/evolution/{empresa_id}/{secret}")
async def webhook(empresa_id: int, secret: str, request: Request,
                  db: Session = Depends(get_db)):
    if not hmac.compare_digest(secret, config.WEBHOOK_SECRET):
        return {"ok": False}
    try:
        payload = await request.json()
    except Exception:
        return {"ok": True}

    data = payload.get("data") or {}
    key = data.get("key") or {}
    if key.get("fromMe"):
        return {"ok": True}  # mensagem enviada pela própria empresa
    numero = _so_digitos((key.get("remoteJid") or "").split("@")[0])
    if not numero or _texto_da_mensagem(data) not in CONFIRMAR:
        return {"ok": True}

    ag = proximo_agendamento_do_telefone(db, empresa_id, numero)
    if ag and not ag.confirmado:
        ag.confirmado = True
        db.commit()
        print(f"[WEBHOOK] empresa={empresa_id} agendamento={ag.id} confirmado pela cliente", flush=True)
    return {"ok": True}
