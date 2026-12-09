// Regras de agenda puras (sem React) — fáceis de testar.
import type { Agendamento, Bloqueio, ConfigHorarios, DiaConfig } from './api'
import { agoraHHMM, fromISODate, fromMin, hoje, horaDe, toMin } from './format'

export type Slot = { hora: string; livre: boolean }

/** Padrão de fallback enquanto o servidor não respondeu (= padrão do backend). */
export const CONFIG_PADRAO: ConfigHorarios = {
  passo: 30,
  semana: Array.from({ length: 7 }, (_, d) => ({
    aberto: d !== 0, // só domingo fechado
    abertura: '08:00',
    fechamento: '18:00',
    intervalos: [],
  })),
}

/** Config do dia da semana de `dia` (0 = domingo … 6 = sábado). */
export const diaDaConfig = (cfg: ConfigHorarios, dia: string): DiaConfig => cfg.semana[fromISODate(dia).getDay()]

export const diaFechado = (dia: string, cfg: ConfigHorarios) => !diaDaConfig(cfg, dia).aberto

type Faixa = readonly [number, number]

const ocupadosDoDia = (ags: Agendamento[], d: DiaConfig): Faixa[] => [
  ...ags.filter((a) => a.status !== 'cancelado').map((a) => [toMin(horaDe(a.inicio)), toMin(horaDe(a.fim))] as const),
  ...d.intervalos.map((i) => [toMin(i.de), toMin(i.ate)] as const), // os intervalos bloqueiam igual a um agendamento
]

/** Horários em que um serviço de `duracao` minutos cabe inteiro, sem conflito. */
export function gerarSlots(ags: Agendamento[], duracao: number, cfg: ConfigHorarios, dia: string, bloqueios: Bloqueio[] = []): Slot[] {
  const d = diaDaConfig(cfg, dia)
  if (!d.aberto) return []
  const ini = toMin(d.abertura)
  const fim = toMin(d.fechamento)
  const ocup = [...ocupadosDoDia(ags, d), ...bloqueios.map((b) => [toMin(b.de), toMin(b.ate)] as const)]
  const limite = dia === hoje() ? toMin(agoraHHMM()) + 15 : -1
  const out: Slot[] = []
  for (let t = ini; t + duracao <= fim; t += cfg.passo) {
    const conflito = ocup.some(([a, b]) => t < b && t + duracao > a)
    out.push({ hora: fromMin(t), livre: !conflito && t >= limite })
  }
  return out
}

export const turnoDe = (hora: string) => {
  const h = Number(hora.slice(0, 2))
  return h < 12 ? 'Manhã' : h < 18 ? 'Tarde' : 'Noite'
}

/** Linha do tempo: agendamentos + intervalos bloqueados + janelas livres (>= 30 min). */
export type ItemTimeline =
  | { tipo: 'ag'; ag: Agendamento }
  | { tipo: 'intervalo'; de: string; ate: string }
  | { tipo: 'bloqueio'; id: number; de: string; ate: string }
  | { tipo: 'livre'; de: string; ate: string }

export function montarTimeline(ags: Agendamento[], cfg: ConfigHorarios, dia: string, bloqueios: Bloqueio[] = []): ItemTimeline[] {
  const d = diaDaConfig(cfg, dia)
  const blocos: { de: number; ate: number; item: ItemTimeline }[] = [
    ...ags.map((ag) => ({ de: toMin(horaDe(ag.inicio)), ate: toMin(horaDe(ag.fim)), item: { tipo: 'ag', ag } as ItemTimeline })),
    ...d.intervalos.map((i) => ({ de: toMin(i.de), ate: toMin(i.ate), item: { tipo: 'intervalo', de: i.de, ate: i.ate } as ItemTimeline })),
    ...bloqueios.map((b) => ({ de: toMin(b.de), ate: toMin(b.ate), item: { tipo: 'bloqueio', id: b.id, de: b.de, ate: b.ate } as ItemTimeline })),
  ].sort((a, b) => a.de - b.de)

  const out: ItemTimeline[] = []
  let cursor = toMin(d.abertura)
  const fim = toMin(d.fechamento)
  const agora = dia === hoje() ? toMin(agoraHHMM()) : -1
  const pushLivre = (de: number, ate: number) => {
    const inicio = Math.max(de, agora)
    if (ate - inicio >= 30 && d.aberto) out.push({ tipo: 'livre', de: fromMin(inicio), ate: fromMin(ate) })
  }
  for (const b of blocos) {
    pushLivre(cursor, b.de)
    out.push(b.item)
    cursor = Math.max(cursor, b.ate)
  }
  pushLivre(cursor, fim)
  return out
}

export type StatusInfo = { label: string; tom: 'ok' | 'warn' | 'info' | 'danger' | 'muted'; momento: 'passado' | 'agora' | 'futuro' }

export function statusDe(a: Agendamento): StatusInfo {
  const dia = a.inicio.slice(0, 10)
  const h = hoje()
  const now = toMin(agoraHHMM())
  const momento: StatusInfo['momento'] =
    dia < h || (dia === h && toMin(horaDe(a.fim)) <= now)
      ? 'passado'
      : dia === h && toMin(horaDe(a.inicio)) <= now
        ? 'agora'
        : 'futuro'
  if (a.status === 'cancelado') return { label: 'Cancelado', tom: 'danger', momento }
  if (momento === 'agora') return { label: 'Em atendimento', tom: 'warn', momento }
  if (momento === 'passado') return { label: 'Realizado', tom: 'muted', momento }
  if (a.confirmado || a.status === 'confirmado') return { label: 'Confirmado', tom: 'ok', momento }
  return { label: 'Agendado', tom: 'info', momento }
}

export const totalPrevisto = (ags: Agendamento[]) =>
  ags.reduce((s, a) => s + (a.status === 'cancelado' ? 0 : (a.procedimento.preco ?? 0)), 0)
