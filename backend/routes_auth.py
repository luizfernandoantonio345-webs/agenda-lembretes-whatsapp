import hmac

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import config
import models
import schemas
from database import get_db
from ratelimit import limitador_cadastro, limitador_login
from security import criar_token, conferir_senha, hash_senha, usuario_atual

router = APIRouter(prefix="/auth", tags=["auth"])

# Hash falso: gasta o mesmo tempo mesmo quando o e-mail não existe
_HASH_FALSO = hash_senha("senha-falsa-para-igualar-tempo")


def _ip(request: Request) -> str:
    return request.client.host if request.client else "?"


@router.get("/config")
def configuracao():
    return {"convite_obrigatorio": bool(config.CODIGO_CONVITE)}


@router.post("/cadastro", response_model=schemas.TokenOut)
def cadastro(dados: schemas.CadastroIn, request: Request, db: Session = Depends(get_db)):
    chave = _ip(request)
    if limitador_cadastro.bloqueado(chave):
        raise HTTPException(429, "Muitas tentativas. Aguarde um pouco.")

    if config.CODIGO_CONVITE and not hmac.compare_digest(
        dados.codigo_convite.encode(), config.CODIGO_CONVITE.encode()
    ):
        limitador_cadastro.falha(chave)
        raise HTTPException(403, "Código de convite inválido")

    if db.query(models.Usuario).filter(models.Usuario.email == dados.email).first():
        raise HTTPException(409, "Este e-mail já está cadastrado")

    empresa = models.Empresa(nome=dados.empresa)
    db.add(empresa)
    db.flush()  # gera empresa.id
    usuario = models.Usuario(empresa_id=empresa.id, email=dados.email, senha_hash=hash_senha(dados.senha))
    db.add(usuario)
    try:
        db.commit()
    except IntegrityError:  # dois cadastros iguais ao mesmo tempo
        db.rollback()
        raise HTTPException(409, "Este e-mail já está cadastrado")
    return schemas.TokenOut(token=criar_token(usuario.id), empresa=empresa.nome, email=usuario.email)


@router.post("/login", response_model=schemas.TokenOut)
def login(dados: schemas.LoginIn, request: Request, db: Session = Depends(get_db)):
    chave = f"{_ip(request)}|{dados.email}"
    if limitador_login.bloqueado(chave):
        raise HTTPException(429, "Muitas tentativas. Aguarde 10 minutos.")

    usuario = db.query(models.Usuario).filter(models.Usuario.email == dados.email).first()
    senha_ok = conferir_senha(dados.senha, usuario.senha_hash if usuario else _HASH_FALSO)
    if not usuario or not senha_ok:
        limitador_login.falha(chave)
        raise HTTPException(401, "E-mail ou senha incorretos")
    if not usuario.empresa.ativa:
        raise HTTPException(403, "Conta desativada. Fale com o suporte.")

    limitador_login.limpar(chave)
    return schemas.TokenOut(token=criar_token(usuario.id), empresa=usuario.empresa.nome, email=usuario.email)


@router.get("/eu", response_model=schemas.EuOut)
def eu(usuario: models.Usuario = Depends(usuario_atual)):
    return schemas.EuOut(empresa=usuario.empresa.nome, email=usuario.email)
