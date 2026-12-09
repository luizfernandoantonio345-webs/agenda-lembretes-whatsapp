"""Config de horário de atendimento: padrão, salvar, validar e isolar."""


def _dia(aberto=True, abertura="09:00", fechamento="19:00", intervalos=None):
    return {"aberto": aberto, "abertura": abertura, "fechamento": fechamento,
            "intervalos": intervalos or []}


def _semana_padrao():
    # domingo fechado, resto aberto
    return [_dia(aberto=(d != 0)) for d in range(7)]


def test_config_padrao_quando_nunca_configurou(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    r = a.get("/empresa/config")
    assert r.status_code == 200, r.text
    cfg = r.json()
    assert cfg["passo"] == 30
    assert len(cfg["semana"]) == 7
    assert cfg["semana"][0]["aberto"] is False       # domingo
    assert cfg["semana"][1]["aberto"] is True         # segunda
    assert cfg["semana"][1]["abertura"] == "08:00"


def test_salvar_e_ler_config(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    semana = _semana_padrao()
    semana[1] = _dia(abertura="09:00", fechamento="19:00",
                     intervalos=[{"de": "12:00", "ate": "13:00"}])
    r = a.put("/empresa/config", {"passo": 15, "semana": semana})
    assert r.status_code == 200, r.text
    cfg = a.get("/empresa/config").json()
    assert cfg["passo"] == 15
    assert cfg["semana"][1]["intervalos"] == [{"de": "12:00", "ate": "13:00"}]


def test_rejeita_fechamento_antes_da_abertura(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    semana = _semana_padrao()
    semana[1] = _dia(abertura="19:00", fechamento="09:00")
    assert a.put("/empresa/config", {"passo": 30, "semana": semana}).status_code == 422


def test_rejeita_intervalo_fora_do_expediente(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    semana = _semana_padrao()
    semana[1] = _dia(abertura="09:00", fechamento="18:00",
                     intervalos=[{"de": "19:00", "ate": "20:00"}])
    assert a.put("/empresa/config", {"passo": 30, "semana": semana}).status_code == 422


def test_rejeita_intervalos_sobrepostos(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    semana = _semana_padrao()
    semana[1] = _dia(abertura="09:00", fechamento="18:00",
                     intervalos=[{"de": "12:00", "ate": "13:30"}, {"de": "13:00", "ate": "14:00"}])
    assert a.put("/empresa/config", {"passo": 30, "semana": semana}).status_code == 422


def test_passo_customizado_e_aceito(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    # a dona escolhe o próprio passo (não só 15/30/60)
    for passo in (5, 20, 25, 45, 90, 240):
        r = a.put("/empresa/config", {"passo": passo, "semana": _semana_padrao()})
        assert r.status_code == 200, r.text
        assert r.json()["passo"] == passo


def test_rejeita_passo_fora_da_faixa_e_semana_incompleta(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    assert a.put("/empresa/config", {"passo": 3, "semana": _semana_padrao()}).status_code == 422     # pequeno demais
    assert a.put("/empresa/config", {"passo": 300, "semana": _semana_padrao()}).status_code == 422   # grande demais
    assert a.put("/empresa/config", {"passo": 30, "semana": _semana_padrao()[:5]}).status_code == 422


def test_config_e_isolada_por_empresa(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    b = nova_conta("Clinica Sol", "b@x.com")
    semana = _semana_padrao()
    semana[6] = _dia(abertura="09:00", fechamento="13:00")  # sábado curto só na A
    a.put("/empresa/config", {"passo": 60, "semana": semana})
    # B continua no padrão
    cfg_b = b.get("/empresa/config").json()
    assert cfg_b["passo"] == 30
    assert cfg_b["semana"][6]["fechamento"] == "18:00"


def test_config_exige_login(client):
    assert client.get("/empresa/config").status_code in (401, 403)
    assert client.put("/empresa/config", json={"passo": 30, "semana": _semana_padrao()}).status_code in (401, 403)
