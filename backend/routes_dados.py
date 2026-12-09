"""
Rotas de dados. TODAS exigem login e TODAS filtram por empresa.id,
que vem do usuário logado (nunca de parâmetro enviado pelo cliente).
"""
import json
import threading
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

import horarios
import models
import schemas
import whatsapp
import lembretes
from database import get_db
from security import empresa_atual, usuario_atual
from util import TZ

router = APIRouter(dependencies=[Depends(usuario_atual)])

# Evita dois agendamentos simultâneos passarem juntos pela checagem de conflito
_lock_agendar = threading.Lock()


def _obter(db: Session, modelo, id_: int, empresa_id: int, nome: str):
    obj = db.query(modelo).filter(modelo.id == id_, modelo.empresa_id == empresa_id).first()
    if not obj:
        raise HTTPException(404, f"{nome} não encontrado(a)")
    return obj


# ---------- CLIENTES ----------
@router.post("/clientes", response_model=schemas.ClienteOut)
def criar_cliente(dados: schemas.ClienteIn, db: Session = Depends(get_db),
                  empresa: models.Empresa = Depends(empresa_atual)):
    cliente = models.Cliente(empresa_id=empresa.id, **dados.model_dump())
    db.add(cliente)
    db.commit()
    db.refresh(cliente)
    return cliente


@router.get("/clientes", response_model=list[schemas.ClienteOut])
def listar_clientes(db: Session = Depends(get_db), empresa: models.Empresa = Depends(empresa_atual)):
    return (db.query(models.Cliente).filter(models.Cliente.empresa_id == empresa.id)
            .order_by(models.Cliente.nome).all())


@router.put("/clientes/{cliente_id}", response_model=schemas.ClienteOut)
def editar_cliente(cliente_id: int, dados: schemas.ClienteIn, db: Session = Depends(get_db),
                   empresa: models.Empresa = Depends(empresa_atual)):
    cliente = _obter(db, models.Cliente, cliente_id, empresa.id, "Cliente")
    cliente.nome, cliente.telefone = dados.nome, dados.telefone
    db.commit()
    return cliente


@router.delete("/clientes/{cliente_id}")
def excluir_cliente(cliente_id: int, db: Session = Depends(get_db),
                    empresa: models.Empresa = Depends(empresa_atual)):
    cliente = _obter(db, models.Cliente, cliente_id, empresa.id, "Cliente")
    em_uso = db.query(models.Agendamento).filter(
        models.Agendamento.empresa_id == empresa.id, models.Agendamento.cliente_id == cliente.id).first()
    if em_uso:
        raise HTTPException(409, "Este cliente tem agendamentos. Cancele-os antes de excluir.")
    db.delete(cliente)
    db.commit()
    return {"ok": True}


# ---------- PROCEDIMENTOS ----------
@router.post("/procedimentos", response_model=schemas.ProcedimentoOut)
def criar_procedimento(dados: schemas.ProcedimentoIn, db: Session = Depends(get_db),
                       empresa: models.Empresa = Depends(empresa_atual)):
    proc = models.Procedimento(empresa_id=empresa.id, **dados.model_dump())
    db.add(proc)
    db.commit()
    db.refresh(proc)
    return proc


@router.get("/procedimentos", response_model=list[schemas.ProcedimentoOut])
def listar_procedimentos(db: Session = Depends(get_db), empresa: models.Empresa = Depends(empresa_atual)):
    return (db.query(models.Procedimento).filter(models.Procedimento.empresa_id == empresa.id)
            .order_by(models.Procedimento.nome).all())


@router.put("/procedimentos/{proc_id}", response_model=schemas.ProcedimentoOut)
def editar_procedimento(proc_id: int, dados: schemas.ProcedimentoIn, db: Session = Depends(get_db),
                        empresa: models.Empresa = Depends(empresa_atual)):
    proc = _obter(db, models.Procedimento, proc_id, empresa.id, "Procedimento")
    proc.nome, proc.duracao_min = dados.nome, dados.duracao_min
    db.commit()
    return proc


@router.delete("/procedimentos/{proc_id}")
def excluir_procedimento(proc_id: int, db: Session = Depends(get_db),
                         empresa: models.Empresa = Depends(empresa_atual)):
    proc = _obter(db, models.Procedimento, proc_id, empresa.id, "Procedimento")
    em_uso = db.query(models.Agendamento).filter(
        models.Agendamento.empresa_id == empresa.id, models.Agendamento.procedimento_id == proc.id).first()
    if em_uso:
        raise HTTPException(409, "Este procedimento tem agendamentos. Cancele-os antes de excluir.")
    db.delete(proc)
    db.commit()
    return {"ok": True}


# ---------- AGENDAMENTOS ----------
@router.post("/agendamentos", response_model=schemas.AgendamentoOut)
def criar_agendamento(dados: schemas.AgendamentoIn, db: Session = Depends(get_db),
                      empresa: models.Empresa = Depends(empresa_atual)):
    # cliente e procedimento precisam ser DESTA empresa (senão 404)
    cliente = _obter(db, models.Cliente, dados.cliente_id, empresa.id, "Cliente")
    proc = _obter(db, models.Procedimento, dados.procedimento_id, empresa.id, "Procedimento")

    inicio = dados.inicio
    if inicio.tzinfo:  # se vier com fuso, converte p/ São Paulo e guarda "hora da parede"
        inicio = inicio.astimezone(TZ).replace(tzinfo=None)
    fim = inicio + timedelta(minutes=proc.duracao_min)

    with _lock_agendar:
        conflito = db.query(models.Agendamento).filter(
            models.Agendamento.empresa_id == empresa.id,
            models.Agendamento.inicio < fim,
            models.Agendamento.fim > inicio,
        ).first()
        if conflito:
            raise HTTPException(409, "Já existe um agendamento nesse horário")
        ag = models.Agendamento(empresa_id=empresa.id, cliente_id=cliente.id,
                                procedimento_id=proc.id, inicio=inicio, fim=fim)
        db.add(ag)
        db.commit()
    db.refresh(ag)
    return ag


@router.get("/agendamentos", response_model=list[schemas.AgendamentoOut])
def listar_agendamentos(dia: date | None = None, db: Session = Depends(get_db),
                        empresa: models.Empresa = Depends(empresa_atual)):
    q = db.query(models.Agendamento).filter(models.Agendamento.empresa_id == empresa.id)
    if dia:
        ini = datetime.combine(dia, datetime.min.time())
        q = q.filter(models.Agendamento.inicio >= ini, models.Agendamento.inicio < ini + timedelta(days=1))
    return q.order_by(models.Agendamento.inicio).all()


@router.delete("/agendamentos/{ag_id}")
def cancelar_agendamento(ag_id: int, db: Session = Depends(get_db),
                         empresa: models.Empresa = Depends(empresa_atual)):
    ag = _obter(db, models.Agendamento, ag_id, empresa.id, "Agendamento")
    db.delete(ag)
    db.commit()
    return {"ok": True}


# ---------- LEMBRETES (fila manual / status) ----------
@router.get("/lembretes", response_model=schemas.LembretesOut)
def lembretes_pendentes(db: Session = Depends(get_db), empresa: models.Empresa = Depends(empresa_atual)):
    return schemas.LembretesOut(
        whatsapp_conectado=whatsapp.conectado(empresa),
        pendentes=[lembretes.para_schema(p) for p in lembretes.calcular_pendentes(db, empresa)],
    )


@router.post("/lembretes/{ag_id}/{tipo}/enviado")
def marcar_enviado(ag_id: int, tipo: str, db: Session = Depends(get_db),
                   empresa: models.Empresa = Depends(empresa_atual)):
    """Envio manual (wa.me): reivindica o lembrete. Se o robô já enviou, devolve 409."""
    if tipo not in lembretes.CAMPOS:
        raise HTTPException(404, "Tipo inválido")
    _obter(db, models.Agendamento, ag_id, empresa.id, "Agendamento")
    if not lembretes.reivindicar(db, ag_id, empresa.id, tipo):
        raise HTTPException(409, "Este lembrete já foi enviado")
    return {"ok": True}


# ---------- MENSAGENS PERSONALIZADAS DOS LEMBRETES ----------
def _mensagens_out(empresa: models.Empresa) -> schemas.MensagensOut:
    return schemas.MensagensOut(
        confirmacao=(empresa.msg_confirmacao or "").strip() or lembretes.PADRAO_1DIA,
        lembrete=(empresa.msg_lembrete or "").strip() or lembretes.PADRAO_1H,
        confirmacao_padrao=lembretes.PADRAO_1DIA,
        lembrete_padrao=lembretes.PADRAO_1H,
    )


# ---------- HORÁRIO DE ATENDIMENTO ----------
@router.get("/empresa/config", response_model=schemas.ConfigHorariosOut)
def obter_config(empresa: models.Empresa = Depends(empresa_atual)):
    return horarios.carregar(empresa)


@router.put("/empresa/config", response_model=schemas.ConfigHorariosOut)
def salvar_config(dados: schemas.ConfigHorariosIn, db: Session = Depends(get_db),
                  empresa: models.Empresa = Depends(empresa_atual)):
    empresa.horarios = json.dumps(dados.model_dump(), ensure_ascii=False)
    db.commit()
    return dados.model_dump()


# ---------- BLOQUEIOS PONTUAIS (uma data específica) ----------
@router.get("/bloqueios", response_model=list[schemas.BloqueioOut])
def listar_bloqueios(dia: date | None = None, db: Session = Depends(get_db),
                     empresa: models.Empresa = Depends(empresa_atual)):
    q = db.query(models.Bloqueio).filter(models.Bloqueio.empresa_id == empresa.id)
    if dia:
        q = q.filter(models.Bloqueio.data == dia.isoformat())
    return q.order_by(models.Bloqueio.data, models.Bloqueio.de).all()


@router.post("/bloqueios", response_model=schemas.BloqueioOut)
def criar_bloqueio(dados: schemas.BloqueioIn, db: Session = Depends(get_db),
                   empresa: models.Empresa = Depends(empresa_atual)):
    b = models.Bloqueio(empresa_id=empresa.id, **dados.model_dump())
    db.add(b)
    db.commit()
    db.refresh(b)
    return b


@router.delete("/bloqueios/{bloqueio_id}")
def excluir_bloqueio(bloqueio_id: int, db: Session = Depends(get_db),
                     empresa: models.Empresa = Depends(empresa_atual)):
    b = _obter(db, models.Bloqueio, bloqueio_id, empresa.id, "Bloqueio")
    db.delete(b)
    db.commit()
    return {"ok": True}


@router.get("/empresa/mensagens", response_model=schemas.MensagensOut)
def obter_mensagens(empresa: models.Empresa = Depends(empresa_atual)):
    return _mensagens_out(empresa)


@router.put("/empresa/mensagens", response_model=schemas.MensagensOut)
def salvar_mensagens(dados: schemas.MensagensIn, db: Session = Depends(get_db),
                     empresa: models.Empresa = Depends(empresa_atual)):
    # Vazio ou igual ao padrão => guarda NULL (continua usando o padrão).
    conf = dados.confirmacao.strip()
    lem = dados.lembrete.strip()
    empresa.msg_confirmacao = None if conf in ("", lembretes.PADRAO_1DIA) else conf
    empresa.msg_lembrete = None if lem in ("", lembretes.PADRAO_1H) else lem
    db.commit()
    db.refresh(empresa)
    return _mensagens_out(empresa)
