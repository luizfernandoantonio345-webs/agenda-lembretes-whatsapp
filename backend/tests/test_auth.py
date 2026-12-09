import pytest

import config
import models
from database import SessionLocal

ROTAS_PROTEGIDAS = [
    ("get", "/clientes"), ("post", "/clientes"), ("get", "/procedimentos"),
    ("post", "/procedimentos"), ("get", "/agendamentos"), ("post", "/agendamentos"),
    ("delete", "/agendamentos/1"), ("get", "/lembretes"), ("post", "/lembretes/1/1h/enviado"),
    ("get", "/whatsapp/status"), ("post", "/whatsapp/conectar"), ("post", "/whatsapp/desconectar"),
    ("get", "/auth/eu"),
]


@pytest.mark.parametrize("metodo,url", ROTAS_PROTEGIDAS)
def test_rotas_exigem_login(client, metodo, url):
    r = getattr(client, metodo)(url)
    assert r.status_code == 401


def test_token_falso_ou_adulterado_e_recusado(client, nova_conta):
    c = nova_conta("Studio A", "a@x.com")
    assert client.get("/clientes", headers={"Authorization": "Bearer lixo"}).status_code == 401
    token = c.h["Authorization"].split()[1]
    adulterado = token[:-3] + ("AAA" if not token.endswith("AAA") else "BBB")
    assert client.get("/clientes", headers={"Authorization": "Bearer " + adulterado}).status_code == 401


def test_cadastro_e_login(client):
    r = client.post("/auth/cadastro", json={"empresa": "Studio A", "email": "A@X.com ", "senha": "senha-segura-1"})
    assert r.status_code == 200
    assert r.json()["email"] == "a@x.com"  # normalizado
    r = client.post("/auth/login", json={"email": "a@x.com", "senha": "senha-segura-1"})
    assert r.status_code == 200 and r.json()["empresa"] == "Studio A"
    assert client.get("/auth/eu", headers={"Authorization": "Bearer " + r.json()["token"]}).json()["empresa"] == "Studio A"


def test_email_duplicado(client, nova_conta):
    nova_conta("Studio A", "a@x.com")
    r = client.post("/auth/cadastro", json={"empresa": "Outra", "email": "A@x.com", "senha": "senha-segura-1"})
    assert r.status_code == 409


@pytest.mark.parametrize("corpo", [
    {"empresa": "X", "email": "a@x.com", "senha": "senha-segura-1"},      # nome curto
    {"empresa": "Studio", "email": "sem-arroba", "senha": "senha-segura-1"},
    {"empresa": "Studio", "email": "a@x.com", "senha": "curta"},
    {"empresa": "Studio", "email": "a@x.com", "senha": "x" * 80},
])
def test_cadastro_invalido(client, corpo):
    assert client.post("/auth/cadastro", json=corpo).status_code == 422


def test_senha_nao_fica_em_texto_puro(nova_conta):
    nova_conta("Studio A", "a@x.com", senha="minha-senha-123")
    db = SessionLocal()
    try:
        u = db.query(models.Usuario).one()
        assert "minha-senha-123" not in u.senha_hash and u.senha_hash.startswith("$2")
    finally:
        db.close()


def test_login_errado_e_bloqueio_por_tentativas(client, nova_conta):
    nova_conta("Studio A", "a@x.com")
    for _ in range(8):
        r = client.post("/auth/login", json={"email": "a@x.com", "senha": "errada-errada"})
        assert r.status_code == 401
    # a 9ª tentativa é bloqueada, mesmo com a senha CERTA
    r = client.post("/auth/login", json={"email": "a@x.com", "senha": "senha-segura-1"})
    assert r.status_code == 429
    # e-mail inexistente dá a mesma resposta genérica (não revela quem tem conta)
    r = client.post("/auth/login", json={"email": "ninguem@x.com", "senha": "qualquer-coisa"})
    assert r.status_code == 401 and r.json()["detail"] == "E-mail ou senha incorretos"


def test_codigo_de_convite(client):
    config.CODIGO_CONVITE = "segredo123"
    assert client.get("/auth/config").json() == {"convite_obrigatorio": True}
    base = {"empresa": "Studio A", "email": "a@x.com", "senha": "senha-segura-1"}
    assert client.post("/auth/cadastro", json=base).status_code == 403
    assert client.post("/auth/cadastro", json=base | {"codigo_convite": "errado"}).status_code == 403
    assert client.post("/auth/cadastro", json=base | {"codigo_convite": "segredo123"}).status_code == 200


def test_empresa_desativada_perde_acesso_na_hora(client, nova_conta):
    c = nova_conta("Studio A", "a@x.com")
    assert c.get("/clientes").status_code == 200
    db = SessionLocal()
    db.query(models.Empresa).update({"ativa": False})
    db.commit()
    db.close()
    assert c.get("/clientes").status_code == 403  # token antigo não vale mais
    r = client.post("/auth/login", json={"email": "a@x.com", "senha": "senha-segura-1"})
    assert r.status_code == 403


def test_telefones(nova_conta):
    c = nova_conta("Studio A", "a@x.com")
    ok = {
        "(31) 99999-1111": "5531999991111",
        "31999991111": "5531999991111",
        "+55 31 99999-1111": "5531999991111",
        "5531999991111": "5531999991111",
        "55 99999-1111": "5555999991111",  # DDD 55 (RS) não é confundido com código do país
    }
    for entrada, esperado in ok.items():
        r = c.post("/clientes", {"nome": "Teste", "telefone": entrada})
        assert r.status_code == 200 and r.json()["telefone"] == esperado, (entrada, r.text)
    for ruim in ["123", "", "(31) 3333-1111", "3199991111", "31 89999-1111", "00 99999-1111", "abc",
                 "319999911112222"]:
        assert c.post("/clientes", {"nome": "Teste", "telefone": ruim}).status_code == 422, ruim
