"""
ISOLAMENTO ENTRE EMPRESAS (multi-tenant)

Toda tabela de dados tem empresa_id. Além de filtrar em todo código, o
BANCO também impede mistura: um agendamento só pode apontar para um
cliente/procedimento da MESMA empresa (chave estrangeira composta).
"""
from datetime import datetime, timezone

from sqlalchemy import (
    Boolean, Column, DateTime, ForeignKey, ForeignKeyConstraint, Index,
    Integer, String, UniqueConstraint,
)
from sqlalchemy.orm import relationship

from database import Base


def _agora_utc():
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Empresa(Base):
    __tablename__ = "empresas"
    id = Column(Integer, primary_key=True)
    nome = Column(String(120), nullable=False)
    ativa = Column(Boolean, nullable=False, default=True)  # False = bloqueada (ex.: inadimplente)
    whatsapp_instancia = Column(String(80), unique=True)   # instância própria na Evolution
    criada_em = Column(DateTime, default=_agora_utc)
    # Mensagens personalizadas dos lembretes (NULL/vazio = usa o texto padrão).
    # Placeholders: {cliente} {empresa} {servico} {data} {hora}
    msg_confirmacao = Column(String(1000))  # enviada 1 dia antes
    msg_lembrete = Column(String(1000))     # enviada 1 hora antes
    # Horário de atendimento por dia (JSON). NULL = usa o padrão (ver horarios.py).
    horarios = Column(String(4000))


class Usuario(Base):
    __tablename__ = "usuarios"
    id = Column(Integer, primary_key=True)
    empresa_id = Column(Integer, ForeignKey("empresas.id"), nullable=False, index=True)
    email = Column(String(200), nullable=False, unique=True)
    senha_hash = Column(String(100), nullable=False)
    criado_em = Column(DateTime, default=_agora_utc)

    empresa = relationship("Empresa")


class Cliente(Base):
    __tablename__ = "clientes"
    id = Column(Integer, primary_key=True)
    empresa_id = Column(Integer, ForeignKey("empresas.id"), nullable=False, index=True)
    nome = Column(String(120), nullable=False)
    telefone = Column(String(20), nullable=False)  # sempre 55DDNNNNNNNNN
    __table_args__ = (UniqueConstraint("id", "empresa_id"),)


class Procedimento(Base):
    __tablename__ = "procedimentos"
    id = Column(Integer, primary_key=True)
    empresa_id = Column(Integer, ForeignKey("empresas.id"), nullable=False, index=True)
    nome = Column(String(120), nullable=False)
    duracao_min = Column(Integer, nullable=False)
    __table_args__ = (UniqueConstraint("id", "empresa_id"),)


class Agendamento(Base):
    __tablename__ = "agendamentos"
    id = Column(Integer, primary_key=True)
    empresa_id = Column(Integer, nullable=False)
    cliente_id = Column(Integer, nullable=False)
    procedimento_id = Column(Integer, nullable=False)
    inicio = Column(DateTime, nullable=False)
    fim = Column(DateTime, nullable=False)  # calculado: inicio + duração
    lembrete_1dia_enviado = Column(Boolean, nullable=False, default=False)
    lembrete_1h_enviado = Column(Boolean, nullable=False, default=False)
    confirmado = Column(Boolean, nullable=False, default=False)  # cliente respondeu "1"/"sim"

    __table_args__ = (
        ForeignKeyConstraint(["empresa_id"], ["empresas.id"]),
        # cliente e procedimento TÊM que ser da mesma empresa do agendamento
        ForeignKeyConstraint(["cliente_id", "empresa_id"], ["clientes.id", "clientes.empresa_id"]),
        ForeignKeyConstraint(
            ["procedimento_id", "empresa_id"],
            ["procedimentos.id", "procedimentos.empresa_id"],
        ),
        Index("ix_ag_empresa_inicio", "empresa_id", "inicio"),
    )

    cliente = relationship(
        "Cliente",
        primaryjoin="and_(Agendamento.cliente_id==Cliente.id, Agendamento.empresa_id==Cliente.empresa_id)",
        foreign_keys="[Agendamento.cliente_id, Agendamento.empresa_id]",
        viewonly=True,
        lazy="joined",
    )
    procedimento = relationship(
        "Procedimento",
        primaryjoin="and_(Agendamento.procedimento_id==Procedimento.id, Agendamento.empresa_id==Procedimento.empresa_id)",
        foreign_keys="[Agendamento.procedimento_id, Agendamento.empresa_id]",
        viewonly=True,
        lazy="joined",
    )


class Bloqueio(Base):
    """Bloqueio pontual numa data específica (ex.: travar uma tarde).
    Diferente dos intervalos do horário (que são recorrentes por dia da semana)."""
    __tablename__ = "bloqueios"
    id = Column(Integer, primary_key=True)
    empresa_id = Column(Integer, ForeignKey("empresas.id"), nullable=False, index=True)
    data = Column(String(10), nullable=False)  # "2026-11-04" (hora de parede, sem fuso)
    de = Column(String(5), nullable=False)       # "14:00"
    ate = Column(String(5), nullable=False)      # "16:00"
    __table_args__ = (Index("ix_bloq_empresa_data", "empresa_id", "data"),)
