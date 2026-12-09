import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from util import normalizar_telefone

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


# ---------- AUTENTICAÇÃO ----------
class CadastroIn(BaseModel):
    empresa: str = Field(min_length=2, max_length=120)
    email: str = Field(max_length=200)
    senha: str = Field(min_length=8, max_length=72)
    codigo_convite: str = ""

    @field_validator("empresa")
    @classmethod
    def _empresa(cls, v):
        v = v.strip()
        if len(v) < 2:
            raise ValueError("Informe o nome da empresa")
        return v

    @field_validator("email")
    @classmethod
    def _email(cls, v):
        v = v.strip().lower()
        if not EMAIL_RE.match(v):
            raise ValueError("E-mail inválido")
        return v

    @field_validator("senha")
    @classmethod
    def _senha(cls, v):
        if len(v.encode()) > 72:
            raise ValueError("Senha muito longa")
        return v


class LoginIn(BaseModel):
    email: str = Field(max_length=200)
    senha: str = Field(max_length=72)

    @field_validator("email")
    @classmethod
    def _email(cls, v):
        return v.strip().lower()


class TokenOut(BaseModel):
    token: str
    empresa: str
    email: str


class EuOut(BaseModel):
    empresa: str
    email: str


# ---------- DADOS ----------
class ClienteIn(BaseModel):
    nome: str = Field(min_length=1, max_length=120)
    telefone: str

    @field_validator("nome")
    @classmethod
    def _nome(cls, v):
        v = v.strip()
        if not v:
            raise ValueError("Informe o nome")
        return v

    @field_validator("telefone")
    @classmethod
    def _tel(cls, v):
        return normalizar_telefone(v)


class ClienteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    nome: str
    telefone: str


class ProcedimentoIn(BaseModel):
    nome: str = Field(min_length=1, max_length=120)
    duracao_min: int = Field(ge=5, le=720)

    @field_validator("nome")
    @classmethod
    def _nome(cls, v):
        v = v.strip()
        if not v:
            raise ValueError("Informe o nome")
        return v


class ProcedimentoOut(ProcedimentoIn):
    model_config = ConfigDict(from_attributes=True)
    id: int


class AgendamentoIn(BaseModel):
    cliente_id: int
    procedimento_id: int
    inicio: datetime


class AgendamentoOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    inicio: datetime
    fim: datetime
    cliente: ClienteOut
    procedimento: ProcedimentoOut
    lembrete_1dia_enviado: bool
    lembrete_1h_enviado: bool
    confirmado: bool


class LembretePendente(BaseModel):
    agendamento_id: int
    tipo: Literal["1dia", "1h"]
    cliente: str
    mensagem: str
    link_whatsapp: str


class LembretesOut(BaseModel):
    whatsapp_conectado: bool
    pendentes: list[LembretePendente]


# ---------- MENSAGENS PERSONALIZADAS ----------
class MensagensIn(BaseModel):
    confirmacao: str = Field(max_length=1000)  # 1 dia antes
    lembrete: str = Field(max_length=1000)     # 1 hora antes


class MensagensOut(BaseModel):
    confirmacao: str          # texto em uso (personalizado ou padrão)
    lembrete: str
    confirmacao_padrao: str   # texto padrão (para o botão "restaurar")
    lembrete_padrao: str


# ---------- HORÁRIO DE ATENDIMENTO (por dia da semana) ----------
_HHMM_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")


def _min(hhmm: str) -> int:
    return int(hhmm[:2]) * 60 + int(hhmm[3:5])


def _hhmm(v: str) -> str:
    if not _HHMM_RE.match(v or ""):
        raise ValueError("Hora inválida (use HH:MM)")
    return v


class IntervaloIn(BaseModel):
    de: str
    ate: str

    @field_validator("de", "ate")
    @classmethod
    def _valida_hora(cls, v):
        return _hhmm(v)

    @model_validator(mode="after")
    def _ordem(self):
        if _min(self.de) >= _min(self.ate):
            raise ValueError("Intervalo: o fim precisa ser depois do início")
        return self


class DiaConfigIn(BaseModel):
    aberto: bool
    abertura: str
    fechamento: str
    intervalos: list[IntervaloIn] = Field(default_factory=list, max_length=12)

    @field_validator("abertura", "fechamento")
    @classmethod
    def _valida_hora(cls, v):
        return _hhmm(v)

    @model_validator(mode="after")
    def _valida_dia(self):
        if self.aberto:
            if _min(self.abertura) >= _min(self.fechamento):
                raise ValueError("O fechamento precisa ser depois da abertura")
            ab, fe = _min(self.abertura), _min(self.fechamento)
            ordenados = sorted(self.intervalos, key=lambda i: _min(i.de))
            anterior_fim = ab - 1
            for it in ordenados:
                if _min(it.de) < ab or _min(it.ate) > fe:
                    raise ValueError("Intervalo fora do horário de atendimento")
                if _min(it.de) < anterior_fim:
                    raise ValueError("Os intervalos não podem se sobrepor")
                anterior_fim = _min(it.ate)
        return self


class ConfigHorariosIn(BaseModel):
    passo: int
    semana: list[DiaConfigIn]

    @field_validator("passo")
    @classmethod
    def _valida_passo(cls, v):
        if not (5 <= v <= 240):
            raise ValueError("O intervalo entre horários deve ser de 5 a 240 minutos")
        return v

    @field_validator("semana")
    @classmethod
    def _valida_semana(cls, v):
        if len(v) != 7:
            raise ValueError("A semana precisa ter exatamente 7 dias (domingo a sábado)")
        return v


# A saída tem a mesma forma da entrada (dados puros já validados).
ConfigHorariosOut = ConfigHorariosIn


# ---------- BLOQUEIOS PONTUAIS (uma data específica) ----------
_DATA_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


class BloqueioIn(BaseModel):
    data: str
    de: str
    ate: str

    @field_validator("data")
    @classmethod
    def _valida_data(cls, v):
        if not _DATA_RE.match(v or ""):
            raise ValueError("Data inválida (use AAAA-MM-DD)")
        return v

    @field_validator("de", "ate")
    @classmethod
    def _valida_hora(cls, v):
        return _hhmm(v)

    @model_validator(mode="after")
    def _ordem(self):
        if _min(self.de) >= _min(self.ate):
            raise ValueError("O fim do bloqueio precisa ser depois do início")
        return self


class BloqueioOut(BloqueioIn):
    model_config = ConfigDict(from_attributes=True)
    id: int
