import { mockApi } from './mock'

// ---------- Tipos (espelham o FastAPI) ----------
export type Cliente = { id: number; nome: string; telefone: string }
export type Procedimento = { id: number; nome: string; duracao_min: number; preco?: number | null }
export type Agendamento = {
  id: number
  inicio: string // 2026-11-02T09:00:00
  fim: string
  cliente: Cliente
  procedimento: Procedimento
  status?: string | null // opcional: 'confirmado' | 'cancelado' | ...
  confirmado?: boolean | null
}
export type LembretePendente = {
  agendamento_id: number
  tipo: string
  link_whatsapp: string
  cliente?: string
  inicio?: string
}
export type Lembretes = { whatsapp_conectado: boolean; pendentes: LembretePendente[] }
export type WhatsAppStatus = { estado: string; conectado: boolean; modo?: string; qr?: string | null }
export type Sessao = { token: string; empresa: string; email: string }
export type NovoAgendamento = { cliente_id: number; procedimento_id: number; inicio: string }
export type Mensagens = {
  confirmacao: string // 1 dia antes (em uso)
  lembrete: string // 1 hora antes (em uso)
  confirmacao_padrao: string // texto padrão (para "restaurar")
  lembrete_padrao: string
}
// Horário de atendimento por dia da semana (0 = domingo … 6 = sábado, igual getDay()).
export type Intervalo = { de: string; ate: string } // "12:00" → "13:00"
export type DiaConfig = { aberto: boolean; abertura: string; fechamento: string; intervalos: Intervalo[] }
export type ConfigHorarios = { passo: number; semana: DiaConfig[] } // semana tem 7 itens
// Bloqueio pontual numa data específica (ex.: travar uma tarde).
export type Bloqueio = { id: number; data: string; de: string; ate: string } // data: "2026-11-04"

// ---------- Sessão (mesmas chaves do app atual: ninguém é deslogado) ----------
const K_SESSAO = 'agenda_sessao'
const K_CONTA = 'agenda_conta'

export const sessao = {
  get(): Sessao | null {
    try {
      return JSON.parse(localStorage.getItem(K_SESSAO) ?? 'null')
    } catch {
      return null
    }
  },
  set(s: Sessao) {
    try {
      localStorage.setItem(K_SESSAO, JSON.stringify(s))
      localStorage.setItem(K_CONTA, JSON.stringify({ email: s.email, empresa: s.empresa }))
    } catch {
      /* modo privado */
    }
  },
  clear() {
    try {
      localStorage.removeItem(K_SESSAO)
    } catch {
      /* ignore */
    }
  },
}

// ---------- HTTP ----------
export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

let onUnauthorized: () => void = () => {}
export const setOnUnauthorized = (fn: () => void) => (onUnauthorized = fn)

async function req<T>(path: string, init: RequestInit = {}, { semToken = false } = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body) headers.set('Content-Type', 'application/json')
  const s = sessao.get()
  if (!semToken && s?.token) headers.set('Authorization', `Bearer ${s.token}`)

  let r: Response
  try {
    r = await fetch(`/api${path}`, { ...init, headers })
  } catch {
    throw new ApiError(0, 'Sem conexão. Verifique a internet e tente de novo.')
  }

  if (r.status === 401 && !semToken) {
    sessao.clear()
    onUnauthorized()
    throw new ApiError(401, 'Sua sessão expirou. Entre novamente.')
  }
  if (!r.ok) {
    let msg = `Erro ${r.status}`
    try {
      const j = await r.json()
      // FastAPI: {detail: "texto"} ou {detail: [{msg: ...}]}
      msg = typeof j.detail === 'string' ? j.detail : j.detail?.[0]?.msg ?? msg
    } catch {
      /* corpo vazio */
    }
    throw new ApiError(r.status, msg)
  }
  if (r.status === 204) return undefined as T
  const txt = await r.text()
  return (txt ? JSON.parse(txt) : undefined) as T
}

const post = <T>(p: string, body?: unknown, o?: { semToken?: boolean }) =>
  req<T>(p, { method: 'POST', body: JSON.stringify(body ?? {}) }, o)
const put = <T>(p: string, body: unknown) => req<T>(p, { method: 'PUT', body: JSON.stringify(body) })
const del = <T>(p: string) => req<T>(p, { method: 'DELETE' })

const httpApi = {
  config: () => req<{ convite_obrigatorio: boolean }>('/auth/config', {}, { semToken: true }),
  login: (b: { email: string; senha: string }) => post<Sessao>('/auth/login', b, { semToken: true }),
  cadastro: (b: { empresa: string; email: string; senha: string; codigo_convite?: string }) =>
    post<Sessao>('/auth/cadastro', b, { semToken: true }),

  clientes: () => req<Cliente[]>('/clientes'),
  criarCliente: (b: { nome: string; telefone: string }) => post<Cliente>('/clientes', b),
  editarCliente: (id: number, b: { nome: string; telefone: string }) => put<Cliente>(`/clientes/${id}`, b),
  excluirCliente: (id: number) => del<void>(`/clientes/${id}`),

  procedimentos: () => req<Procedimento[]>('/procedimentos'),
  criarProcedimento: (b: { nome: string; duracao_min: number; preco?: number | null }) =>
    post<Procedimento>('/procedimentos', b),
  excluirProcedimento: (id: number) => del<void>(`/procedimentos/${id}`),

  agendamentos: (dia: string) => req<Agendamento[]>(`/agendamentos?dia=${dia}`),
  criarAgendamento: (b: NovoAgendamento) => post<Agendamento>('/agendamentos', b),
  cancelar: (id: number) => del<void>(`/agendamentos/${id}`),

  lembretes: () => req<Lembretes>('/lembretes'),
  marcarEnviado: (id: number, tipo: string) => post<void>(`/lembretes/${id}/${tipo}/enviado`),

  whatsappStatus: () => req<WhatsAppStatus>('/whatsapp/status'),
  whatsappConectar: () => post<WhatsAppStatus>('/whatsapp/conectar'),
  whatsappDesconectar: () => post<void>('/whatsapp/desconectar'),

  mensagens: () => req<Mensagens>('/empresa/mensagens'),
  salvarMensagens: (b: { confirmacao: string; lembrete: string }) => put<Mensagens>('/empresa/mensagens', b),

  empresaConfig: () => req<ConfigHorarios>('/empresa/config'),
  salvarConfig: (b: ConfigHorarios) => put<ConfigHorarios>('/empresa/config', b),

  bloqueios: (dia: string) => req<Bloqueio[]>(`/bloqueios?dia=${dia}`),
  criarBloqueio: (b: { data: string; de: string; ate: string }) => post<Bloqueio>('/bloqueios', b),
  excluirBloqueio: (id: number) => del<void>(`/bloqueios/${id}`),
}

export type Api = typeof httpApi
export const api: Api = __MOCK__ ? mockApi : httpApi
