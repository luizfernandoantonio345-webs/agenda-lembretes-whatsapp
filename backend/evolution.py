"""Cliente da Evolution API v2 (WhatsApp não oficial).
Só fala HTTP. Quem decide QUAL instância usar é o whatsapp.py."""
import httpx

import config

# Os testes trocam isto por um httpx.MockTransport (Evolution falsa)
transport: httpx.BaseTransport | None = None


class EvolutionErro(Exception):
    def __init__(self, msg: str, ambiguo: bool = False, status: int | None = None):
        super().__init__(msg)
        # ambiguo=True: não sabemos se a mensagem chegou a sair (ex.: timeout na resposta)
        self.ambiguo = ambiguo
        self.status = status


def _req(metodo: str, caminho: str, **kw) -> httpx.Response:
    try:
        with httpx.Client(
            base_url=config.EVOLUTION_URL,
            headers={"apikey": config.EVOLUTION_KEY},
            timeout=15,
            transport=transport,
        ) as c:
            return c.request(metodo, caminho, **kw)
    except (httpx.ReadTimeout, httpx.RemoteProtocolError, httpx.ReadError) as e:
        raise EvolutionErro(f"sem resposta da Evolution: {e}", ambiguo=True)
    except httpx.HTTPError as e:
        raise EvolutionErro(f"falha ao falar com a Evolution: {e}")


def _qr(dados: dict) -> str | None:
    b64 = (dados.get("qrcode") or {}).get("base64") if isinstance(dados.get("qrcode"), dict) else None
    b64 = b64 or dados.get("base64")
    if not b64:
        return None
    return b64 if b64.startswith("data:image") else "data:image/png;base64," + b64


def criar_instancia(nome: str) -> str | None:
    """Cria a instância e devolve o QR (se já vier na resposta)."""
    r = _req("POST", "/instance/create", json={
        "instanceName": nome,
        "integration": "WHATSAPP-BAILEYS",
        "qrcode": True,
    })
    if r.status_code not in (200, 201):
        raise EvolutionErro(f"criar instância falhou (HTTP {r.status_code})", status=r.status_code)
    try:
        return _qr(r.json())
    except ValueError:
        return None


def qr_code(nome: str) -> str | None:
    r = _req("GET", f"/instance/connect/{nome}")
    if r.status_code != 200:
        raise EvolutionErro(f"pedir QR falhou (HTTP {r.status_code})", status=r.status_code)
    try:
        return _qr(r.json())
    except ValueError:
        return None


def estado(nome: str) -> str:
    """'open' (conectado), 'connecting', 'close' ou 'inexistente'."""
    r = _req("GET", f"/instance/connectionState/{nome}")
    if r.status_code == 404:
        return "inexistente"
    if r.status_code != 200:
        raise EvolutionErro(f"consultar estado falhou (HTTP {r.status_code})", status=r.status_code)
    dados = r.json()
    inst = dados.get("instance") if isinstance(dados.get("instance"), dict) else {}
    return inst.get("state") or dados.get("state") or "close"


def enviar_texto(nome: str, numero: str, texto: str) -> None:
    r = _req("POST", f"/message/sendText/{nome}", json={"number": numero, "text": texto})
    if r.status_code not in (200, 201):
        raise EvolutionErro(f"envio falhou (HTTP {r.status_code})", status=r.status_code)


def set_webhook(nome: str, url: str, eventos=("MESSAGES_UPSERT",)) -> bool:
    """Configura o webhook da instância (p/ receber as mensagens que chegam).
    Best-effort: devolve True/False, não levanta (não deve derrubar a conexão)."""
    corpo = {"webhook": {"enabled": True, "url": url, "byEvents": False,
                         "base64": False, "events": list(eventos)}}
    try:
        r = _req("POST", f"/webhook/set/{nome}", json=corpo)
        return r.status_code in (200, 201)
    except EvolutionErro:
        return False


def desconectar(nome: str) -> None:
    """Logout do WhatsApp (a instância continua existindo)."""
    r = _req("DELETE", f"/instance/logout/{nome}")
    if r.status_code in (404, 405):  # versões que usam POST
        r = _req("POST", f"/instance/logout/{nome}")
    if r.status_code not in (200, 201, 404):
        raise EvolutionErro(f"logout falhou (HTTP {r.status_code})", status=r.status_code)


def deletar(nome: str) -> None:
    """Apaga a instância INTEIRA na Evolution (zera a sessão Baileys).
    Depois disso, o próximo connect cria uma instância nova e limpa — evita
    sessão corrompida ('Aguardando mensagem' na cliente) ao trocar de número/aparelho."""
    r = _req("DELETE", f"/instance/delete/{nome}")
    if r.status_code not in (200, 201, 404):
        raise EvolutionErro(f"apagar instância falhou (HTTP {r.status_code})", status=r.status_code)
