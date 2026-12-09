"""Uma empresa NUNCA enxerga nem altera dados de outra."""
from datetime import datetime, timedelta

import pytest
from sqlalchemy.exc import IntegrityError

import models
from database import SessionLocal

AMANHA = (datetime.now() + timedelta(days=3)).replace(hour=14, minute=0, second=0, microsecond=0)


@pytest.fixture
def duas(nova_conta):
    a, b = nova_conta("Studio A", "a@x.com"), nova_conta("Clínica B", "b@x.com")
    dados = {}
    for nome, c in (("a", a), ("b", b)):
        dados[nome] = {"cli": c.cliente(f"Cliente {nome}"), "proc": c.proc(f"Proc {nome}")}
        dados[nome]["ag"] = c.agendar(dados[nome]["cli"]["id"], dados[nome]["proc"]["id"], AMANHA).json()
    return a, b, dados


def test_listagens_mostram_so_a_propria_empresa(duas):
    a, b, d = duas
    for conta, quem in ((a, "a"), (b, "b")):
        assert [x["nome"] for x in conta.get("/clientes").json()] == [f"Cliente {quem}"]
        assert [x["nome"] for x in conta.get("/procedimentos").json()] == [f"Proc {quem}"]
        assert [x["id"] for x in conta.get("/agendamentos").json()] == [d[quem]["ag"]["id"]]
        dia = AMANHA.date().isoformat()
        assert len(conta.get(f"/agendamentos?dia={dia}").json()) == 1


def test_nao_mexe_em_dados_de_outra_empresa(duas):
    a, b, d = duas
    cli_b, proc_b, ag_b = d["b"]["cli"]["id"], d["b"]["proc"]["id"], d["b"]["ag"]["id"]

    assert a.put(f"/clientes/{cli_b}", {"nome": "Hack", "telefone": "31999990000"}).status_code == 404
    assert a.delete(f"/clientes/{cli_b}").status_code == 404
    assert a.put(f"/procedimentos/{proc_b}", {"nome": "Hack", "duracao_min": 10}).status_code == 404
    assert a.delete(f"/procedimentos/{proc_b}").status_code == 404
    assert a.delete(f"/agendamentos/{ag_b}").status_code == 404
    assert a.post(f"/lembretes/{ag_b}/1h/enviado").status_code == 404

    # nada mudou para B
    assert b.get("/clientes").json()[0]["nome"] == "Cliente b"
    assert len(b.get("/agendamentos").json()) == 1
    db = SessionLocal()
    try:
        ag = db.get(models.Agendamento, ag_b)
        assert ag.lembrete_1h_enviado is False and ag.lembrete_1dia_enviado is False
    finally:
        db.close()


def test_nao_cria_agendamento_com_cliente_ou_procedimento_de_outra(duas):
    a, b, d = duas
    horario = AMANHA + timedelta(days=1)
    # A tenta usar cliente de B
    assert a.agendar(d["b"]["cli"]["id"], d["a"]["proc"]["id"], horario).status_code == 404
    # A tenta usar procedimento de B
    assert a.agendar(d["a"]["cli"]["id"], d["b"]["proc"]["id"], horario).status_code == 404
    assert len(a.get("/agendamentos").json()) == 1


def test_banco_recusa_misturar_empresas(duas):
    """Última defesa: mesmo com bug no código, o BANCO bloqueia."""
    a, b, d = duas
    db = SessionLocal()
    try:
        empresa_a = db.query(models.Usuario).filter_by(email="a@x.com").one().empresa_id
        db.add(models.Agendamento(
            empresa_id=empresa_a,
            cliente_id=d["b"]["cli"]["id"],           # cliente da empresa B!
            procedimento_id=d["a"]["proc"]["id"],
            inicio=AMANHA + timedelta(days=5), fim=AMANHA + timedelta(days=5, hours=1)))
        with pytest.raises(IntegrityError):
            db.commit()
    finally:
        db.rollback()
        db.close()


def test_conflito_de_horario_e_por_empresa(duas):
    a, b, d = duas
    # B tem o mesmo horário de A e isso é permitido (já foi criado na fixture)
    assert a.agendar(d["a"]["cli"]["id"], d["a"]["proc"]["id"], AMANHA).status_code == 409  # dentro da A
    assert len(b.get("/agendamentos").json()) == 1
    # horário colado (sem sobreposição) é aceito
    assert a.agendar(d["a"]["cli"]["id"], d["a"]["proc"]["id"], AMANHA + timedelta(hours=1)).status_code == 200


def test_nao_exclui_cliente_com_agendamento(duas):
    a, b, d = duas
    assert a.delete(f"/clientes/{d['a']['cli']['id']}").status_code == 409
    assert a.delete(f"/procedimentos/{d['a']['proc']['id']}").status_code == 409
    assert a.delete(f"/agendamentos/{d['a']['ag']['id']}").status_code == 200
    assert a.delete(f"/clientes/{d['a']['cli']['id']}").status_code == 200


def test_editar_telefone(duas):
    a, b, d = duas
    r = a.put(f"/clientes/{d['a']['cli']['id']}", {"nome": "Cliente a", "telefone": "(11) 98888-7777"})
    assert r.status_code == 200 and r.json()["telefone"] == "5511988887777"


def test_whatsapp_de_uma_empresa_nao_aparece_na_outra(duas, fake):
    a, b, _ = duas
    inst_a = a.conectar_whatsapp(fake)
    assert a.get("/whatsapp/status").json()["conectado"] is True
    assert b.get("/whatsapp/status").json() == {"estado": "nao_configurado", "conectado": False, "modo": "evolution"}
    inst_b = b.conectar_whatsapp(fake)
    assert inst_a != inst_b
    assert len(set(fake.criadas)) == 2
