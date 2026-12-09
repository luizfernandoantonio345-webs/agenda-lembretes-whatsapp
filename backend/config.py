"""Configurações lidas do .env. Tudo em um lugar só."""
import hashlib
import os
import secrets
from pathlib import Path

from dotenv import load_dotenv

load_dotenv()

# --- Envio de WhatsApp ---------------------------------------------------
# "simulado": só imprime no terminal. "evolution": envia de verdade.
MODO_ENVIO = os.getenv("MODO_ENVIO", "simulado")
EVOLUTION_URL = os.getenv("EVOLUTION_URL", "http://localhost:8080").rstrip("/")
EVOLUTION_KEY = os.getenv("EVOLUTION_KEY", "")
# Prefixo do nome das instâncias na Evolution (útil se dev e produção
# usam o mesmo servidor Evolution)
EVOLUTION_PREFIX = os.getenv("EVOLUTION_PREFIX", "ag")
# Segundos de pausa entre mensagens (reduz risco de bloqueio do número)
PAUSA_ENVIO = float(os.getenv("PAUSA_ENVIO", "3"))

# Confirmação de 1 dia antes só é enviada nesta janela de horas (8h às 20h)
JANELA_CONFIRMACAO = (8, 20)

# --- Contas ----------------------------------------------------------------
# Se preenchido, só quem souber o código consegue criar conta.
CODIGO_CONVITE = os.getenv("CODIGO_CONVITE", "")
TOKEN_DIAS = int(os.getenv("TOKEN_DIAS", "30"))

# --- API -------------------------------------------------------------------
EXPOR_DOCS = os.getenv("EXPOR_DOCS", "1") == "1"  # em produção use 0
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",") if o.strip()]

# --- Dados -----------------------------------------------------------------
DATA_DIR = Path(os.getenv("DATA_DIR", "data")).resolve()
DATA_DIR.mkdir(parents=True, exist_ok=True)


def _jwt_secret() -> str:
    """Usa JWT_SECRET do .env; se não houver, gera um e guarda em data/."""
    valor = os.getenv("JWT_SECRET", "")
    if valor:
        return valor
    arquivo = DATA_DIR / "jwt_secret"
    if arquivo.exists():
        return arquivo.read_text().strip()
    valor = secrets.token_urlsafe(48)
    arquivo.write_text(valor)
    try:
        arquivo.chmod(0o600)
    except OSError:
        pass
    return valor


JWT_SECRET = _jwt_secret()

# --- Webhook da Evolution (confirmação pela resposta no WhatsApp) ----------
# URL interna que a Evolution usa para avisar o backend de mensagens recebidas.
# Dentro do Docker, a Evolution alcança o backend pelo nome do serviço.
BACKEND_INTERNAL_URL = os.getenv("BACKEND_INTERNAL_URL", "http://backend:8000").rstrip("/")
# Segredo na URL do webhook (defesa extra). Derivado do JWT_SECRET: estável e
# sem precisar de novo arquivo/env.
WEBHOOK_SECRET = hashlib.sha256(("webhook:" + JWT_SECRET).encode()).hexdigest()[:32]


def validar():
    """Chamada na inicialização: impede subir com configuração perigosa."""
    if MODO_ENVIO not in ("simulado", "evolution"):
        raise RuntimeError("MODO_ENVIO deve ser 'simulado' ou 'evolution'")
    if MODO_ENVIO == "evolution" and not EVOLUTION_KEY:
        raise RuntimeError("MODO_ENVIO=evolution exige EVOLUTION_KEY no .env")
