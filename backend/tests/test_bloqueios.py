"""Bloqueios pontuais (uma data específica): criar, listar, apagar, validar, isolar."""


def test_criar_listar_e_apagar(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    r = a.post("/bloqueios", {"data": "2026-11-10", "de": "14:00", "ate": "16:00"})
    assert r.status_code == 200, r.text
    bid = r.json()["id"]

    todos = a.get("/bloqueios").json()
    assert len(todos) == 1 and todos[0]["de"] == "14:00"

    # filtra por dia
    assert len(a.get("/bloqueios?dia=2026-11-10").json()) == 1
    assert a.get("/bloqueios?dia=2026-11-11").json() == []

    assert a.delete(f"/bloqueios/{bid}").status_code == 200
    assert a.get("/bloqueios").json() == []


def test_rejeita_fim_antes_do_inicio_e_formatos_ruins(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    assert a.post("/bloqueios", {"data": "2026-11-10", "de": "16:00", "ate": "14:00"}).status_code == 422
    assert a.post("/bloqueios", {"data": "10/11/2026", "de": "14:00", "ate": "16:00"}).status_code == 422
    assert a.post("/bloqueios", {"data": "2026-11-10", "de": "25:00", "ate": "26:00"}).status_code == 422


def test_bloqueio_isolado_por_empresa(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    b = nova_conta("Clinica Sol", "b@x.com")
    r = a.post("/bloqueios", {"data": "2026-11-10", "de": "14:00", "ate": "16:00"})
    bid = r.json()["id"]
    assert b.get("/bloqueios").json() == []            # B não vê o bloqueio de A
    assert b.delete(f"/bloqueios/{bid}").status_code == 404  # nem consegue apagar


def test_bloqueio_exige_login(client):
    assert client.get("/bloqueios").status_code in (401, 403)
    assert client.post("/bloqueios", json={"data": "2026-11-10", "de": "14:00", "ate": "16:00"}).status_code in (401, 403)
