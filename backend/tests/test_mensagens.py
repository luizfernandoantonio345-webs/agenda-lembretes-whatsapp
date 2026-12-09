"""O robô de lembretes: mensagem certa, pela empresa certa, uma vez só."""
import threading
from datetime import datetime, timedelta

import models
import whatsapp
from database import SessionLocal
from lembretes import job_enviar_lembretes
from util import agora_local

TEL = "(31) 99999-1111"


def _minuto(dt):
    return dt.replace(second=0, microsecond=0)


def montar(nova_conta, fake, faltam=timedelta(minutes=30)):
    """Duas empresas conectadas, com A MESMA cliente (mesmo telefone) e mesmo horário."""
    a, b = nova_conta("Studio Bela", "a@x.com"), nova_conta("Clínica Sol", "b@x.com")
    inst = {"a": a.conectar_whatsapp(fake), "b": b.conectar_whatsapp(fake)}
    horario = _minuto(agora_local() + faltam)
    ags = {}
    for nome, c in (("a", a), ("b", b)):
        cli = c.cliente("Maria Silva", TEL)           # mesmo nome e telefone nas duas!
        proc = c.proc("Limpeza de pele" if nome == "a" else "Consulta")
        ags[nome] = c.agendar(cli["id"], proc["id"], horario).json()
    return a, b, inst, ags, horario


def test_cada_mensagem_sai_pela_instancia_da_propria_empresa(nova_conta, fake):
    a, b, inst, ags, horario = montar(nova_conta, fake)
    job_enviar_lembretes()

    assert len(fake.enviados) == 2
    por_instancia = {i: (n, t) for i, n, t in fake.enviados}
    assert set(por_instancia) == {inst["a"], inst["b"]}

    numero_a, texto_a = por_instancia[inst["a"]]
    numero_b, texto_b = por_instancia[inst["b"]]
    assert numero_a == numero_b == "5531999991111"
    # a mensagem da empresa A fala de A e do procedimento de A (nunca de B)
    assert "Studio Bela" in texto_a and "Limpeza de pele" in texto_a
    assert "Clínica Sol" not in texto_a and "Consulta" not in texto_a
    assert "Clínica Sol" in texto_b and "Consulta" in texto_b
    assert "Studio Bela" not in texto_b and "Limpeza" not in texto_b
    assert horario.strftime("%H:%M") in texto_a


def test_nao_envia_duplicado_em_ciclos_seguintes(nova_conta, fake):
    montar(nova_conta, fake)
    for _ in range(3):
        job_enviar_lembretes()
    assert len(fake.enviados) == 2


def test_dois_ciclos_ao_mesmo_tempo_nao_duplicam(nova_conta, fake):
    montar(nova_conta, fake)
    ts = [threading.Thread(target=job_enviar_lembretes) for _ in range(4)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert len(fake.enviados) == 2


def test_empresa_desconectada_nao_envia_e_nao_afeta_a_outra(nova_conta, fake):
    a, b, inst, ags, _ = montar(nova_conta, fake)
    fake.estados[inst["a"]] = "close"  # A perdeu a conexão com o WhatsApp
    whatsapp._cache.clear()
    job_enviar_lembretes()

    assert [i for i, _, _ in fake.enviados] == [inst["b"]]
    # A continua com o lembrete pendente, e o app avisa que precisa agir manualmente
    r = a.get("/lembretes").json()
    assert r["whatsapp_conectado"] is False
    assert [p["tipo"] for p in r["pendentes"]] == ["1h"]
    assert r["pendentes"][0]["link_whatsapp"].startswith("https://wa.me/5531999991111?text=")
    # B está conectada e já enviou, então não sobra nada
    assert b.get("/lembretes").json() == {"whatsapp_conectado": True, "pendentes": []}

    # A reconecta: no próximo ciclo o lembrete sai pela instância de A
    fake.estados[inst["a"]] = "open"
    whatsapp._cache.clear()
    job_enviar_lembretes()
    assert sorted(i for i, _, _ in fake.enviados) == sorted([inst["a"], inst["b"]])


def test_empresa_desativada_nao_recebe_envio(nova_conta, fake):
    a, b, inst, ags, _ = montar(nova_conta, fake)
    db = SessionLocal()
    db.query(models.Empresa).filter_by(nome="Studio Bela").update({"ativa": False})
    db.commit()
    db.close()
    job_enviar_lembretes()
    assert [i for i, _, _ in fake.enviados] == [inst["b"]]


def test_falha_numa_empresa_nao_trava_a_outra_e_tenta_de_novo(nova_conta, fake):
    a, b, inst, ags, _ = montar(nova_conta, fake)
    fake.falhar[inst["a"]] = "500"
    job_enviar_lembretes()
    assert [i for i, _, _ in fake.enviados] == [inst["b"]]   # B saiu normalmente

    del fake.falhar[inst["a"]]                                 # Evolution voltou
    job_enviar_lembretes()
    assert sorted(i for i, _, _ in fake.enviados) == sorted([inst["a"], inst["b"]])
    job_enviar_lembretes()
    assert len(fake.enviados) == 2                             # sem duplicar


def test_timeout_incerto_nao_reenvia(nova_conta, fake):
    """Se não sabemos se saiu, é melhor NÃO repetir (evita mensagem em dobro)."""
    a, b, inst, ags, _ = montar(nova_conta, fake)
    fake.falhar[inst["a"]] = "timeout"
    job_enviar_lembretes()
    del fake.falhar[inst["a"]]
    job_enviar_lembretes()
    assert [i for i, _, _ in fake.enviados].count(inst["a"]) == 0
    assert [i for i, _, _ in fake.enviados].count(inst["b"]) == 1


def test_envio_manual_e_robo_nao_duplicam(nova_conta, fake):
    a, b, inst, ags, _ = montar(nova_conta, fake)
    ag_a = ags["a"]["id"]
    # A clica em "Enviar" no app primeiro
    assert a.post(f"/lembretes/{ag_a}/1h/enviado").status_code == 200
    assert a.post(f"/lembretes/{ag_a}/1h/enviado").status_code == 409  # segundo clique é barrado
    job_enviar_lembretes()
    assert [i for i, _, _ in fake.enviados] == [inst["b"]]  # robô não reenviou o de A


def test_empresa_sem_whatsapp_nao_envia_nada(nova_conta, fake):
    c = nova_conta("Sem Zap", "z@x.com")
    cli, proc = c.cliente(), c.proc()
    c.agendar(cli["id"], proc["id"], _minuto(agora_local() + timedelta(minutes=20)))
    job_enviar_lembretes()
    assert fake.enviados == []
    assert len(c.get("/lembretes").json()["pendentes"]) == 1


def test_regras_de_tempo(nova_conta, fake):
    """1 dia antes (só em horário comercial) e 1 hora antes."""
    a = nova_conta("Studio Bela", "a@x.com")
    inst = a.conectar_whatsapp(fake)
    cli, proc = a.cliente(), a.proc()
    consulta = datetime(2026, 11, 10, 15, 0)
    a.agendar(cli["id"], proc["id"], consulta)

    def rodar(agora):
        antes = len(fake.enviados)
        job_enviar_lembretes(agora=agora)
        return fake.enviados[antes:]

    assert rodar(datetime(2026, 11, 8, 12, 0)) == []        # 51h antes: ainda cedo
    # 23h antes, mas às 16h de 09/11 (dentro da janela 8h-20h) => confirmação
    novos = rodar(datetime(2026, 11, 9, 16, 0))
    assert len(novos) == 1 and "Confirmando" in novos[0][2] and "10/11" in novos[0][2]
    assert rodar(datetime(2026, 11, 9, 17, 0)) == []        # não repete
    # 14h10 do dia 10 (50 min antes) => lembrete de 1h
    novos = rodar(datetime(2026, 11, 10, 14, 10))
    assert len(novos) == 1 and "Lembrete" in novos[0][2] and "15:00" in novos[0][2]
    assert rodar(datetime(2026, 11, 10, 14, 30)) == []
    assert rodar(datetime(2026, 11, 10, 16, 0)) == []       # depois do horário: nada


def test_confirmacao_nao_sai_de_madrugada(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    a.conectar_whatsapp(fake)
    cli, proc = a.cliente(), a.proc()
    a.agendar(cli["id"], proc["id"], datetime(2026, 11, 10, 3, 30))   # consulta às 3h30 (exemplo extremo)
    job_enviar_lembretes(agora=datetime(2026, 11, 9, 4, 0))           # 23h30 antes, mas são 4h da manhã
    assert fake.enviados == []
    job_enviar_lembretes(agora=datetime(2026, 11, 9, 9, 0))           # às 9h a confirmação sai
    assert len(fake.enviados) == 1


def test_consulta_criada_em_cima_da_hora_so_manda_lembrete_de_1h(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    a.conectar_whatsapp(fake)
    cli, proc = a.cliente(), a.proc()
    a.agendar(cli["id"], proc["id"], datetime(2026, 11, 10, 15, 0))
    job_enviar_lembretes(agora=datetime(2026, 11, 10, 14, 20))
    assert len(fake.enviados) == 1 and "Lembrete" in fake.enviados[0][2]
    job_enviar_lembretes(agora=datetime(2026, 11, 10, 14, 40))
    assert len(fake.enviados) == 1  # não manda a confirmação atrasada depois


def test_conectar_whatsapp_fluxo(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    r = a.post("/whatsapp/conectar").json()
    assert r["conectado"] is False and r["qr"].startswith("data:image/png;base64,QR-")
    assert a.get("/whatsapp/status").json()["estado"] == "connecting"
    inst = fake.criadas[0]
    fake.escanear(inst)
    assert a.get("/whatsapp/status").json()["conectado"] is True
    assert a.post("/whatsapp/conectar").json()["conectado"] is True   # idempotente: não cria outra
    assert len(fake.criadas) == 1
    assert a.post("/whatsapp/desconectar").status_code == 200
    assert a.get("/whatsapp/status").json()["conectado"] is False
    # instância apagada no servidor Evolution: o sistema recria sozinho
    del fake.estados[inst]
    r = a.post("/whatsapp/conectar").json()
    assert r["qr"] and len(fake.criadas) == 2


def test_mensagem_personalizada_e_usada_no_envio(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    a.conectar_whatsapp(fake)
    r = a.put("/empresa/mensagens", {
        "confirmacao": "",  # vazio = mantém o padrão
        "lembrete": "Oi {cliente}, aqui é o {empresa}! Seu {servico} é às {hora}. Nao falte!",
    })
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["lembrete"].startswith("Oi {cliente}")
    assert "Confirmando" in body["confirmacao"]  # confirmação segue padrão

    cli = a.cliente("Ana Clara", TEL)
    proc = a.proc("Design de sobrancelha")
    horario = _minuto(agora_local() + timedelta(minutes=30))
    a.agendar(cli["id"], proc["id"], horario)
    job_enviar_lembretes()

    assert len(fake.enviados) == 1
    _, numero, texto = fake.enviados[0]
    assert texto == (f"Oi Ana, aqui é o Studio Bela! Seu Design de sobrancelha "
                     f"é às {horario.strftime('%H:%M')}. Nao falte!")


def test_mensagem_vazia_volta_ao_padrao(nova_conta, fake):
    a = nova_conta("Studio Bela", "a@x.com")
    a.put("/empresa/mensagens", {"confirmacao": "conf custom", "lembrete": "lem custom"})
    r = a.put("/empresa/mensagens", {"confirmacao": "", "lembrete": ""})
    assert r.status_code == 200
    body = r.json()
    assert "Confirmando" in body["confirmacao"] and "Lembrete" in body["lembrete"]


def test_evolution_fora_do_ar_devolve_erro_amigavel(nova_conta, fake):
    import evolution
    import httpx

    def cai(request):
        raise httpx.ConnectError("sem rede", request=request)
    evolution.transport = httpx.MockTransport(cai)
    a = nova_conta("Studio Bela", "a@x.com")
    r = a.post("/whatsapp/conectar")
    assert r.status_code == 502 and "servidor de WhatsApp" in r.json()["detail"]
