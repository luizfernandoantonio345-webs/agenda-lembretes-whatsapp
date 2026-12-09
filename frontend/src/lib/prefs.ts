import { useSyncExternalStore } from 'react'

// Preferências locais do aparelho. O tema é por-aparelho de propósito
// (o horário de atendimento agora vem do servidor — ver lib/queries useConfigHorarios).
export type Prefs = {
  tema: 'auto' | 'light' | 'dark'
}

const K = 'agenda_prefs'
const PADRAO: Prefs = { tema: 'auto' }

let atual: Prefs = (() => {
  try {
    return { ...PADRAO, ...JSON.parse(localStorage.getItem(K) ?? '{}') }
  } catch {
    return PADRAO
  }
})()
const subs = new Set<() => void>()

export const setPrefs = (p: Partial<Prefs>) => {
  atual = { ...atual, ...p }
  try {
    localStorage.setItem(K, JSON.stringify(atual))
  } catch {
    /* ignore */
  }
  aplicarTema()
  subs.forEach((f) => f())
}

export const usePrefs = () =>
  useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => atual,
  )

export const aplicarTema = () => {
  const el = document.documentElement
  if (atual.tema === 'auto') el.removeAttribute('data-theme')
  else el.setAttribute('data-theme', atual.tema)
}
