// API falsa em memória — `npm run dev:mock` ou build de demo.
// Útil pra apresentar o produto a novas clientes sem expor dados reais.
import type { Agendamento, Api, Bloqueio, Cliente, ConfigHorarios, Procedimento, Sessao } from './api'
import { addDays, fromMin, hoje, toMin } from './format'

const wait = <T>(v: T, ms = 220): Promise<T> => new Promise((r) => setTimeout(() => r(structuredClone(v)), ms))

let seq = 100
const H = hoje()

const clientes: Cliente[] = [
  { id: 1, nome: 'Ana Paula Souza', telefone: '31987654410' },
  { id: 2, nome: 'Amanda Borges', telefone: '31991023387' },
  { id: 3, nome: 'Carla Ribeiro', telefone: '31984501123' },
  { id: 4, nome: 'Juliana Martins', telefone: '31998760021' },
  { id: 5, nome: 'Mariana Lopes', telefone: '31993214455' },
  { id: 6, nome: 'Patrícia Gomes', telefone: '31988887766' },
]
const procedimentos: Procedimento[] = [
  { id: 1, nome: 'Manutenção decorada', duracao_min: 60, preco: 90 },
  { id: 2, nome: 'Alongamento em gel', duracao_min: 90, preco: 150 },
  { id: 3, nome: 'Esmaltação em gel', duracao_min: 45, preco: 60 },
  { id: 4, nome: 'Pé e mão', duracao_min: 75, preco: 70 },
]

const mk = (dia: string, hora: string, c: number, p: number, confirmado = false): Agendamento => {
  const pr = procedimentos.find((x) => x.id === p)!
  return {
    id: ++seq,
    inicio: `${dia}T${hora}:00`,
    fim: `${dia}T${fromMin(toMin(hora) + pr.duracao_min)}:00`,
    cliente: clientes.find((x) => x.id === c)!,
    procedimento: pr,
    confirmado,
  }
}

let agendamentos: Agendamento[] = [
  mk(H, '09:00', 1, 1, true),
  mk(H, '10:00', 4, 2),
  mk(H, '14:00', 3, 3, true),
  mk(H, '16:00', 5, 4, true),
  mk(addDays(H, 1), '09:00', 2, 1, true),
  mk(addDays(H, 1), '13:30', 6, 2),
  mk(addDays(H, 2), '10:00', 1, 3),
  mk(addDays(H, 4), '15:00', 4, 1),
  mk(addDays(H, 5), '09:00', 3, 2, true),
  mk(addDays(H, 5), '11:00', 5, 1),
]

let bloqueios: Bloqueio[] = []
let waConectado = true
const sessaoDemo: Sessao = { token: 'demo', empresa: 'Studio Aurora', email: 'demo@agenda.app' }

const MSG_CONF_PADRAO = 'Oi, {cliente}! Aqui é da {empresa}. Confirmando seu horário de {servico} no dia {data}, às {hora}. Para confirmar, responda 1.'
const MSG_LEM_PADRAO = 'Oi, {cliente}! Aqui é da {empresa}. Lembrete: seu horário de {servico} é daqui a pouco, às {hora}. Te esperamos!'
let msgs = { confirmacao: MSG_CONF_PADRAO, lembrete: MSG_LEM_PADRAO }

let configHorarios: ConfigHorarios = {
  passo: 30,
  semana: Array.from({ length: 7 }, (_, d) => ({
    aberto: d !== 0, // domingo fechado
    abertura: '09:00',
    fechamento: d === 6 ? '13:00' : '19:00', // sábado curto, só pra demo
    intervalos: d >= 1 && d <= 5 ? [{ de: '12:00', ate: '13:00' }] : [],
  })),
}

export const mockApi: Api = {
  config: () => wait({ convite_obrigatorio: false }),
  login: () => wait(sessaoDemo, 500),
  cadastro: (b) => wait({ ...sessaoDemo, empresa: b.empresa, email: b.email }, 500),

  clientes: () => wait(clientes),
  criarCliente: (b) => {
    const c = { id: ++seq, ...b }
    clientes.push(c)
    return wait(c)
  },
  editarCliente: (id, b) => {
    const c = clientes.find((x) => x.id === id)!
    Object.assign(c, b)
    return wait(c)
  },
  excluirCliente: (id) => {
    clientes.splice(clientes.findIndex((x) => x.id === id), 1)
    return wait(undefined)
  },

  procedimentos: () => wait(procedimentos),
  criarProcedimento: (b) => {
    const p = { id: ++seq, ...b }
    procedimentos.push(p)
    return wait(p)
  },
  excluirProcedimento: (id) => {
    procedimentos.splice(procedimentos.findIndex((x) => x.id === id), 1)
    return wait(undefined)
  },

  agendamentos: (dia) => wait(agendamentos.filter((a) => a.inicio.startsWith(dia)).sort((a, b) => a.inicio.localeCompare(b.inicio))),
  criarAgendamento: (b) => {
    const p = procedimentos.find((x) => x.id === b.procedimento_id)!
    const dia = b.inicio.slice(0, 10)
    const ini = toMin(b.inicio.slice(11, 16))
    const fim = ini + p.duracao_min
    const conflito = agendamentos.some(
      (a) => a.inicio.startsWith(dia) && ini < toMin(a.fim.slice(11, 16)) && fim > toMin(a.inicio.slice(11, 16)),
    )
    if (conflito) return Promise.reject(new Error('Já existe um horário nesse período.'))
    const a = mk(dia, b.inicio.slice(11, 16), b.cliente_id, b.procedimento_id)
    agendamentos.push(a)
    return wait(a, 450)
  },
  cancelar: (id) => {
    agendamentos = agendamentos.filter((a) => a.id !== id)
    return wait(undefined)
  },

  lembretes: () => wait({ whatsapp_conectado: waConectado, pendentes: [] }),
  marcarEnviado: () => wait(undefined),

  whatsappStatus: () => wait({ estado: waConectado ? 'open' : 'close', conectado: waConectado, modo: 'evolution' }),
  whatsappConectar: () => {
    waConectado = true
    return wait({ estado: 'open', conectado: true }, 900)
  },
  whatsappDesconectar: () => {
    waConectado = false
    return wait(undefined)
  },

  mensagens: () =>
    wait({ ...msgs, confirmacao_padrao: MSG_CONF_PADRAO, lembrete_padrao: MSG_LEM_PADRAO }),
  salvarMensagens: (b) => {
    msgs = { confirmacao: b.confirmacao.trim() || MSG_CONF_PADRAO, lembrete: b.lembrete.trim() || MSG_LEM_PADRAO }
    return wait({ ...msgs, confirmacao_padrao: MSG_CONF_PADRAO, lembrete_padrao: MSG_LEM_PADRAO })
  },

  empresaConfig: () => wait(configHorarios),
  salvarConfig: (b) => {
    configHorarios = b
    return wait(configHorarios)
  },

  bloqueios: (dia) => wait(bloqueios.filter((b) => b.data === dia)),
  criarBloqueio: (b) => {
    const nb = { id: ++seq, ...b }
    bloqueios.push(nb)
    return wait(nb)
  },
  excluirBloqueio: (id) => {
    bloqueios = bloqueios.filter((b) => b.id !== id)
    return wait(undefined)
  },
}
