import { useSyncExternalStore } from 'react'
import type { Agendamento } from './api'

// Navegação mínima por hash (#agenda, #agendar...). Botão "voltar" do Android funciona,
// atalho do PWA (/#agendar) funciona, e não precisa de react-router.
export type Rota = 'agenda' | 'agendar' | 'clientes' | 'servicos' | 'ajustes'
const ROTAS: Rota[] = ['agenda', 'agendar', 'clientes', 'servicos', 'ajustes']

export type ParamsAgendar = { dia?: string; hora?: string; clienteId?: number; remarcar?: Agendamento }
let params: ParamsAgendar = {}

const ler = (): Rota => {
  const h = location.hash.replace('#', '') as Rota
  return ROTAS.includes(h) ? h : 'agenda'
}

export const useRota = () =>
  useSyncExternalStore(
    (f) => (window.addEventListener('hashchange', f), () => window.removeEventListener('hashchange', f)),
    ler,
  )

export const ir = (r: Rota, p: ParamsAgendar = {}) => {
  params = p
  if (ler() === r) return
  location.hash = r
  window.scrollTo({ top: 0 })
}
export const voltar = () => (history.length > 1 ? history.back() : ir('agenda'))
export const paramsAgendar = () => params
