from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

import config
import models
from database import get_db

bearer = HTTPBearer(auto_error=False)


def hash_senha(senha: str) -> str:
    return bcrypt.hashpw(senha.encode(), bcrypt.gensalt()).decode()


def conferir_senha(senha: str, hash_: str) -> bool:
    try:
        return bcrypt.checkpw(senha.encode(), hash_.encode())
    except ValueError:
        return False


def criar_token(usuario_id: int) -> str:
    exp = datetime.now(timezone.utc) + timedelta(days=config.TOKEN_DIAS)
    return jwt.encode({"sub": str(usuario_id), "exp": exp}, config.JWT_SECRET, algorithm="HS256")


def usuario_atual(
    cred: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: Session = Depends(get_db),
) -> models.Usuario:
    """Identifica quem está logado. A empresa vem SEMPRE do banco (usuário →
    empresa), nunca de algo que o cliente possa enviar."""
    erro = HTTPException(401, "Faça login novamente", headers={"WWW-Authenticate": "Bearer"})
    if not cred:
        raise erro
    try:
        payload = jwt.decode(cred.credentials, config.JWT_SECRET, algorithms=["HS256"])
        usuario_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise erro
    usuario = db.get(models.Usuario, usuario_id)
    if not usuario:
        raise erro
    if not usuario.empresa.ativa:  # checado a cada requisição: bloqueio vale na hora
        raise HTTPException(403, "Conta desativada. Fale com o suporte.")
    return usuario


def empresa_atual(usuario: models.Usuario = Depends(usuario_atual)) -> models.Empresa:
    return usuario.empresa
