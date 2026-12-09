"""Confirmação pela resposta no WhatsApp (webhook da Evolution)."""
from datetime import timedelta

import config
import models
from database import SessionLocal
from util import agora_local

TEL = "(31) 99999-1111"


def _minuto(dt):
    return dt.replace(second=0, microsecond=0)


def _empresa_id(email):
    db = SessionLocal()
    try:
        return db.query(models.Usuario).filter_by(email=email).one().empresa_id
    finally:
        db.close()


def _payload(texto, numero="5531999991111", from_me=False):
    return {"event": "messages.upsert", "data": {
        "key": {"remoteJid": f"{numero}@s.whatsapp.net", "fromMe": from_me, "id": "x"},
        "message": {"conversation": texto},
    }}


def test_responder_1_confirma_o_proximo_agendamento(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    a.conectar_whatsapp(fake)
    cli = a.cliente("Maria Silva", TEL)
    proc = a.proc()
    ag = a.agendar(cli["id"], proc["id"], _minuto(agora_local() + timedelta(hours=5))).json()
    assert ag["confirmado"] is False

    emp = _empresa_id("a@x.com")
    r = a.c.post(f"/webhook/evolution/{emp}/{config.WEBHOOK_SECRET}", json=_payload("1"))
    assert r.status_code == 200 and r.json() == {"ok": True}

    assert a.get("/agendamentos").json()[0]["confirmado"] is True


def test_sim_tambem_confirma_mesmo_sem_o_9(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    a.conectar_whatsapp(fake)
    cli = a.cliente("Maria Silva", TEL)  # salvo como 5531999991111
    proc = a.proc()
    a.agendar(cli["id"], proc["id"], _minuto(agora_local() + timedelta(hours=5)))
    emp = _empresa_id("a@x.com")
    # WhatsApp entrega sem o 9 extra: 553199991111
    r = a.c.post(f"/webhook/evolution/{emp}/{config.WEBHOOK_SECRET}",
                 json=_payload("Sim", numero="553199991111"))
    assert r.json() == {"ok": True}
    assert a.get("/agendamentos").json()[0]["confirmado"] is True


def test_mensagem_propria_nao_confirma(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    a.conectar_whatsapp(fake)
    cli = a.cliente("Maria Silva", TEL)
    proc = a.proc()
    a.agendar(cli["id"], proc["id"], _minuto(agora_local() + timedelta(hours=5)))
    emp = _empresa_id("a@x.com")
    r = a.c.post(f"/webhook/evolution/{emp}/{config.WEBHOOK_SECRET}",
                 json=_payload("1", from_me=True))  # foi a empresa que mandou
    assert r.json() == {"ok": True}
    assert a.get("/agendamentos").json()[0]["confirmado"] is False


def test_segredo_errado_nao_confirma(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    a.conectar_whatsapp(fake)
    cli = a.cliente("Maria Silva", TEL)
    proc = a.proc()
    a.agendar(cli["id"], proc["id"], _minuto(agora_local() + timedelta(hours=5)))
    emp = _empresa_id("a@x.com")
    r = a.c.post(f"/webhook/evolution/{emp}/segredo-errado", json=_payload("1"))
    assert r.json() == {"ok": False}
    assert a.get("/agendamentos").json()[0]["confirmado"] is False


def test_texto_qualquer_nao_confirma(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    a.conectar_whatsapp(fake)
    cli = a.cliente("Maria Silva", TEL)
    proc = a.proc()
    a.agendar(cli["id"], proc["id"], _minuto(agora_local() + timedelta(hours=5)))
    emp = _empresa_id("a@x.com")
    r = a.c.post(f"/webhook/evolution/{emp}/{config.WEBHOOK_SECRET}",
                 json=_payload("obrigada, até lá!"))
    assert r.json() == {"ok": True}
    assert a.get("/agendamentos").json()[0]["confirmado"] is False
