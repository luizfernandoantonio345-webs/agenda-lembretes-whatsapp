"""
Fachada do WhatsApp.

REGRA DE OURO (para não trocar mensagem entre empresas):
a instância usada para enviar é SEMPRE empresa.whatsapp_instancia, da
mesma empresa dona do agendamento. Nenhuma função aqui recebe nome de
instância "solto" de fora.
"""
import secrets
import threading
import time

import config
import evolution
from evolution import EvolutionErro

_cache: dict[str, tuple[float, str]] = {}  # instância -> (momento, estado)
_CACHE_SEG = 20
_lock_conectar = threading.Lock()


def _estado_evolution(instancia: str, usar_cache: bool = True) -> str:
    agora = time.time()
    if usar_cache and instancia in _cache and agora - _cache[instancia][0] < _CACHE_SEG:
        return _cache[instancia][1]
    try:
        est = evolution.estado(instancia)
    except EvolutionErro:
        return "erro"  # na dúvida, trata como desconectado
    _cache[instancia] = (agora, est)
    return est


def estado(empresa, usar_cache: bool = True) -> str:
    """'nao_configurado', 'open' (conectado), 'connecting', 'close', 'erro'..."""
    if not empresa.whatsapp_instancia:
        return "nao_configurado"
    if config.MODO_ENVIO == "simulado":
        return "open"
    return _estado_evolution(empresa.whatsapp_instancia, usar_cache)


def conectado(empresa) -> bool:
    return estado(empresa) == "open"


def _configurar_webhook(empresa) -> None:
    """Aponta o webhook da instância para o backend (confirmação por resposta).
    Best-effort: se falhar, a conexão segue normal — só não recebe as respostas."""
    if not empresa.whatsapp_instancia:
        return
    url = f"{config.BACKEND_INTERNAL_URL}/webhook/evolution/{empresa.id}/{config.WEBHOOK_SECRET}"
    try:
        evolution.set_webhook(empresa.whatsapp_instancia, url)
    except Exception as e:  # nunca deixa o webhook derrubar a conexão
        print(f"[WEBHOOK set falhou empresa={empresa.id}] {e!r}", flush=True)


def conectar(db, empresa) -> dict:
    """Cria a instância da empresa (se preciso) e devolve o QR para escanear."""
    with _lock_conectar:
        db.refresh(empresa)
        if config.MODO_ENVIO == "simulado":
            if not empresa.whatsapp_instancia:
                empresa.whatsapp_instancia = f"sim{empresa.id}_{secrets.token_hex(3)}"
                db.commit()
            return {"estado": "open", "conectado": True, "qr": None}

        qr = None
        if empresa.whatsapp_instancia:
            est = evolution.estado(empresa.whatsapp_instancia)
            if est == "inexistente":  # apagada na Evolution: recria
                empresa.whatsapp_instancia = None
                db.commit()
            elif est == "open":
                _cache[empresa.whatsapp_instancia] = (time.time(), "open")
                _configurar_webhook(empresa)
                return {"estado": "open", "conectado": True, "qr": None}

        if not empresa.whatsapp_instancia:
            nome = f"{config.EVOLUTION_PREFIX}{empresa.id}_{secrets.token_hex(3)}"
            qr = evolution.criar_instancia(nome)
            empresa.whatsapp_instancia = nome
            db.commit()

        if not qr:
            qr = evolution.qr_code(empresa.whatsapp_instancia)
        _configurar_webhook(empresa)
        _cache.pop(empresa.whatsapp_instancia, None)
        return {"estado": "connecting", "conectado": False, "qr": qr}


def desconectar(db, empresa) -> None:
    """Desconecta E limpa: logout + apaga a instância na Evolution + desvincula a
    empresa. Assim o próximo connect cria uma sessão nova (sem 'Aguardando mensagem')."""
    nome = empresa.whatsapp_instancia
    if not nome:
        return
    if config.MODO_ENVIO != "simulado":
        for acao in (evolution.desconectar, evolution.deletar):
            try:
                acao(nome)  # best-effort: o essencial é desvincular no banco
            except EvolutionErro as e:
                print(f"[DESCONECTAR empresa={empresa.id}] {acao.__name__} falhou: {e}", flush=True)
        _cache.pop(nome, None)
    empresa.whatsapp_instancia = None
    db.commit()


def enviar(empresa, telefone: str, texto: str) -> str:
    """Devolve 'enviado', 'falhou' (seguro tentar de novo) ou 'incerto'
    (não dá pra saber se saiu: NÃO reenviar para não duplicar)."""
    if not empresa.whatsapp_instancia:
        return "falhou"
    if config.MODO_ENVIO == "simulado":
        print(f"[SIMULADO empresa={empresa.id}] -> {telefone}: {texto}", flush=True)
        return "enviado"
    try:
        evolution.enviar_texto(empresa.whatsapp_instancia, telefone, texto)
        return "enviado"
    except EvolutionErro as e:
        print(f"[ERRO ENVIO empresa={empresa.id}] {e}", flush=True)
        return "incerto" if e.ambiguo else "falhou"
