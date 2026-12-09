from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

import config
import models
import whatsapp
from database import get_db
from evolution import EvolutionErro
from security import empresa_atual, usuario_atual

router = APIRouter(prefix="/whatsapp", tags=["whatsapp"], dependencies=[Depends(usuario_atual)])

_ERRO_SERVIDOR = "Não consegui falar com o servidor de WhatsApp. Tente de novo em instantes."


@router.get("/status")
def status(empresa: models.Empresa = Depends(empresa_atual)):
    est = whatsapp.estado(empresa, usar_cache=False)
    return {"estado": est, "conectado": est == "open", "modo": config.MODO_ENVIO}


@router.post("/conectar")
def conectar(db: Session = Depends(get_db), empresa: models.Empresa = Depends(empresa_atual)):
    try:
        return whatsapp.conectar(db, empresa) | {"modo": config.MODO_ENVIO}
    except EvolutionErro as e:
        print(f"[ERRO WHATSAPP conectar empresa={empresa.id}] {e}", flush=True)
        raise HTTPException(502, _ERRO_SERVIDOR)


@router.post("/desconectar")
def desconectar(db: Session = Depends(get_db), empresa: models.Empresa = Depends(empresa_atual)):
    try:
        whatsapp.desconectar(db, empresa)
    except EvolutionErro as e:
        print(f"[ERRO WHATSAPP desconectar empresa={empresa.id}] {e}", flush=True)
        raise HTTPException(502, _ERRO_SERVIDOR)
    return {"ok": True}
