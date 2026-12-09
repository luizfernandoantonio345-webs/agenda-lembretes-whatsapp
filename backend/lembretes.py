"""
Robô de lembretes.

Garantias:
- Cada empresa é processada separada, com a SUA instância de WhatsApp.
- Antes de enviar, o lembrete é "reivindicado" no banco (UPDATE atômico).
  Se dois ciclos/threads tentarem o mesmo lembrete, só um consegue.
- Falha segura: se o envio falhar, o lembrete é liberado p/ nova tentativa;
  se o resultado for incerto (timeout), NÃO reenvia (evita mensagem dupla).
- Um erro numa empresa não impede as outras.
"""
import time
from dataclasses import dataclass
from datetime import datetime, timedelta
from urllib.parse import quote

from sqlalchemy import update

import config
import models
import schemas
import whatsapp
from database import SessionLocal
from util import agora_local

CAMPOS = {"1dia": "lembrete_1dia_enviado", "1h": "lembrete_1h_enviado"}


@dataclass
class Pendente:
    ag_id: int
    tipo: str
    cliente: str
    telefone: str
    texto: str


# Textos padrão (usados quando a empresa não personalizou). Os placeholders
# são trocados em _aplicar(). NÃO remova as palavras "Lembrete"/"Confirmando":
# os testes e a lógica de tipo dependem delas nos padrões.
PADRAO_1H = ("Oi, {cliente}! Aqui é da {empresa}. Lembrete: seu horário de {servico} "
             "é daqui a pouco, às {hora}. Te esperamos!")
PADRAO_1DIA = ("Oi, {cliente}! Aqui é da {empresa}. Confirmando seu horário de {servico} "
               "no dia {data}, às {hora}. Para confirmar, responda 1.")


def padrao(tipo: str) -> str:
    return PADRAO_1H if tipo == "1h" else PADRAO_1DIA


def _aplicar(template: str, empresa_nome: str, cliente: str, proc: str, inicio: datetime) -> str:
    """Troca os placeholders. Usa replace (não .format) p/ não quebrar se a
    pessoa digitar uma chave desconhecida ou uma chave solta no texto."""
    partes = cliente.split()
    valores = {
        "cliente": partes[0] if partes else cliente,
        "empresa": empresa_nome,
        "servico": proc,
        "procedimento": proc,  # alias
        "data": inicio.strftime("%d/%m"),
        "hora": inicio.strftime("%H:%M"),
    }
    texto = template
    for chave, valor in valores.items():
        texto = texto.replace("{" + chave + "}", valor)
    return texto


def montar_texto(tipo: str, empresa, cliente: str, proc: str, inicio: datetime) -> str:
    """`empresa` pode ser o objeto Empresa (usa a mensagem personalizada dela,
    se houver) ou só o nome em texto (sempre usa o padrão)."""
    if isinstance(empresa, str):
        empresa_nome, custom = empresa, None
    else:
        empresa_nome = empresa.nome
        custom = empresa.msg_lembrete if tipo == "1h" else empresa.msg_confirmacao
    template = (custom or "").strip() or padrao(tipo)
    return _aplicar(template, empresa_nome, cliente, proc, inicio)


def calcular_pendentes(db, empresa: models.Empresa, agora: datetime | None = None) -> list[Pendente]:
    """Lembretes que já deveriam ter saído. SÓ desta empresa."""
    agora = agora or agora_local()
    futuros = (
        db.query(models.Agendamento)
        .filter(models.Agendamento.empresa_id == empresa.id, models.Agendamento.inicio > agora)
        .all()
    )
    ini_h, fim_h = config.JANELA_CONFIRMACAO
    pendentes = []
    for ag in futuros:
        faltam = ag.inicio - agora
        if faltam <= timedelta(hours=1):
            tipo = "1h"
            if ag.lembrete_1h_enviado:
                continue
        elif faltam <= timedelta(days=1):
            tipo = "1dia"
            if ag.lembrete_1dia_enviado or not (ini_h <= agora.hour < fim_h):
                continue  # confirmação só em horário comercial
        else:
            continue
        pendentes.append(Pendente(
            ag_id=ag.id, tipo=tipo, cliente=ag.cliente.nome, telefone=ag.cliente.telefone,
            texto=montar_texto(tipo, empresa, ag.cliente.nome, ag.procedimento.nome, ag.inicio),
        ))
    return pendentes


def para_schema(p: Pendente) -> schemas.LembretePendente:
    return schemas.LembretePendente(
        agendamento_id=p.ag_id, tipo=p.tipo, cliente=p.cliente, mensagem=p.texto,
        link_whatsapp=f"https://wa.me/{p.telefone}?text={quote(p.texto)}",
    )


def reivindicar(db, ag_id: int, empresa_id: int, tipo: str) -> bool:
    """Marca como enviado ANTES de enviar. True só para quem chegou primeiro."""
    campo = CAMPOS[tipo]
    res = db.execute(
        update(models.Agendamento)
        .where(
            models.Agendamento.id == ag_id,
            models.Agendamento.empresa_id == empresa_id,
            getattr(models.Agendamento, campo).is_(False),
        )
        .values({campo: True})
    )
    db.commit()
    return res.rowcount == 1


def liberar(db, ag_id: int, empresa_id: int, tipo: str):
    db.execute(
        update(models.Agendamento)
        .where(models.Agendamento.id == ag_id, models.Agendamento.empresa_id == empresa_id)
        .values({CAMPOS[tipo]: False})
    )
    db.commit()


def _processar_empresa(empresa_id: int, agora: datetime | None):
    db = SessionLocal()
    try:
        empresa = db.get(models.Empresa, empresa_id)
        if not empresa or not empresa.ativa or not empresa.whatsapp_instancia:
            return
        pendentes = calcular_pendentes(db, empresa, agora)
        if not pendentes:
            return
        if not whatsapp.conectado(empresa):
            return  # fica pendente; o app mostra o botão manual
        for p in pendentes:
            if not reivindicar(db, p.ag_id, empresa.id, p.tipo):
                continue  # outro ciclo já cuidou
            resultado = whatsapp.enviar(empresa, p.telefone, p.texto)
            if resultado == "falhou":
                liberar(db, p.ag_id, empresa.id, p.tipo)
            if config.PAUSA_ENVIO:
                time.sleep(config.PAUSA_ENVIO)
    finally:
        db.close()


def job_enviar_lembretes(agora: datetime | None = None):
    """Roda a cada minuto."""
    db = SessionLocal()
    try:
        ids = [e.id for e in db.query(models.Empresa).filter(
            models.Empresa.ativa.is_(True), models.Empresa.whatsapp_instancia.isnot(None))]
    finally:
        db.close()
    for empresa_id in ids:
        try:
            _processar_empresa(empresa_id, agora)
        except Exception as e:  # uma empresa com problema não derruba as outras
            print(f"[ERRO JOB empresa={empresa_id}] {e!r}", flush=True)
