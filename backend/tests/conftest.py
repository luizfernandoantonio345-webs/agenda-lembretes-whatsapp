import json
import os
import sys
import tempfile
from pathlib import Path

# Configura o ambiente ANTES de importar o app (banco temporário, modo evolution falsa)
_tmp = tempfile.mkdtemp(prefix="agenda_test_")
os.environ["DATA_DIR"] = _tmp
os.environ["MODO_ENVIO"] = "evolution"
os.environ["EVOLUTION_URL"] = "http://evolution.fake"
os.environ["EVOLUTION_KEY"] = "chave-teste"
os.environ["PAUSA_ENVIO"] = "0"
os.environ["CODIGO_CONVITE"] = ""
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import httpx  # noqa: E402
import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import config  # noqa: E402
import evolution  # noqa: E402
import models  # noqa: E402
import ratelimit  # noqa: E402
import whatsapp  # noqa: E402
from database import Base, engine  # noqa: E402
from main import app  # noqa: E402


class FakeEvolution:
    """Evolution API de mentira. Registra tudo que o sistema manda para ela."""

    def __init__(self):
        self.estados: dict[str, str] = {}
        self.enviados: list[tuple[str, str, str]] = []  # (instância, número, texto)
        self.criadas: list[str] = []
        self.falhar: dict[str, str] = {}  # instância -> "500" | "timeout"

    def handler(self, request: httpx.Request) -> httpx.Response:
        if request.headers.get("apikey") != "chave-teste":
            return httpx.Response(401, json={"error": "apikey"})
        caminho, metodo = request.url.path, request.method

        if metodo == "POST" and caminho == "/instance/create":
            nome = json.loads(request.content)["instanceName"]
            self.criadas.append(nome)
            self.estados[nome] = "connecting"
            return httpx.Response(201, json={
                "instance": {"instanceName": nome, "status": "created"},
                "qrcode": {"base64": f"data:image/png;base64,QR-{nome}"},
            })
        if metodo == "GET" and caminho.startswith("/instance/connect/"):
            nome = caminho.rsplit("/", 1)[1]
            return httpx.Response(200, json={"base64": f"data:image/png;base64,QR2-{nome}"})
        if metodo == "GET" and caminho.startswith("/instance/connectionState/"):
            nome = caminho.rsplit("/", 1)[1]
            if nome not in self.estados:
                return httpx.Response(404, json={"error": "not found"})
            return httpx.Response(200, json={"instance": {"instanceName": nome, "state": self.estados[nome]}})
        if metodo in ("DELETE", "POST") and caminho.startswith("/instance/logout/"):
            nome = caminho.rsplit("/", 1)[1]
            self.estados[nome] = "close"
            return httpx.Response(200, json={"status": "SUCCESS"})
        if metodo == "POST" and caminho.startswith("/message/sendText/"):
            nome = caminho.rsplit("/", 1)[1]
            corpo = json.loads(request.content)
            modo = self.falhar.get(nome)
            if modo == "500":
                return httpx.Response(500, json={"error": "boom"})
            if modo == "timeout":
                raise httpx.ReadTimeout("timeout", request=request)
            self.enviados.append((nome, corpo["number"], corpo["text"]))
            return httpx.Response(201, json={"key": {"id": "x"}})
        return httpx.Response(404)

    def escanear(self, instancia: str):
        self.estados[instancia] = "open"


@pytest.fixture(autouse=True)
def ambiente():
    """Banco limpo e Evolution falsa nova em CADA teste."""
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    ratelimit.limitador_login.resetar_tudo()
    ratelimit.limitador_cadastro.resetar_tudo()
    whatsapp._cache.clear()
    config.CODIGO_CONVITE = ""
    falsa = FakeEvolution()
    evolution.transport = httpx.MockTransport(falsa.handler)
    yield falsa
    evolution.transport = None


@pytest.fixture
def fake(ambiente):
    return ambiente


@pytest.fixture
def client():
    return TestClient(app)


class Conta:
    """Uma empresa de teste, já logada."""

    def __init__(self, client, nome, email, senha="senha-segura-1"):
        r = client.post("/auth/cadastro", json={"empresa": nome, "email": email, "senha": senha})
        assert r.status_code == 200, r.text
        self.nome, self.email, self.senha = nome, email, senha
        self.h = {"Authorization": "Bearer " + r.json()["token"]}
        self.c = client

    def get(self, url, **kw):
        return self.c.get(url, headers=self.h, **kw)

    def post(self, url, json=None):
        return self.c.post(url, headers=self.h, json=json)

    def put(self, url, json=None):
        return self.c.put(url, headers=self.h, json=json)

    def delete(self, url):
        return self.c.delete(url, headers=self.h)

    # atalhos
    def proc(self, nome="Limpeza de pele", dur=60):
        r = self.post("/procedimentos", {"nome": nome, "duracao_min": dur})
        assert r.status_code == 200, r.text
        return r.json()

    def cliente(self, nome="Maria Silva", tel="(31) 99999-1111"):
        r = self.post("/clientes", {"nome": nome, "telefone": tel})
        assert r.status_code == 200, r.text
        return r.json()

    def agendar(self, cliente_id, proc_id, inicio):
        return self.post("/agendamentos", {"cliente_id": cliente_id, "procedimento_id": proc_id,
                                           "inicio": inicio.isoformat()})

    def conectar_whatsapp(self, fake):
        """Gera o QR e simula o escaneamento. Devolve o nome da instância."""
        r = self.post("/whatsapp/conectar")
        assert r.status_code == 200, r.text
        from database import SessionLocal
        db = SessionLocal()
        try:
            inst = db.query(models.Usuario).filter_by(email=self.email).one().empresa.whatsapp_instancia
        finally:
            db.close()
        fake.escanear(inst)
        whatsapp._cache.clear()
        return inst


@pytest.fixture
def nova_conta(client):
    def _criar(nome, email, **kw):
        return Conta(client, nome, email, **kw)
    return _criar
