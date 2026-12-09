import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, type Agendamento, type ConfigHorarios, type NovoAgendamento } from './api'
import { addDays } from './format'

export const qk = {
  dia: (d: string) => ['agendamentos', d] as const,
  clientes: ['clientes'] as const,
  procedimentos: ['procedimentos'] as const,
  lembretes: ['lembretes'] as const,
  whatsapp: ['whatsapp'] as const,
  config: ['empresa-config'] as const,
  bloqueios: (d: string) => ['bloqueios', d] as const,
}

export const useBloqueios = (dia: string) =>
  useQuery({ queryKey: qk.bloqueios(dia), queryFn: () => api.bloqueios(dia) })

export const useCriarBloqueio = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (b: { data: string; de: string; ate: string }) => api.criarBloqueio(b),
    onSuccess: (_r, b) => qc.invalidateQueries({ queryKey: qk.bloqueios(b.data) }),
  })
}

export const useExcluirBloqueio = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (b: { id: number; data: string }) => api.excluirBloqueio(b.id),
    onSuccess: (_r, b) => qc.invalidateQueries({ queryKey: qk.bloqueios(b.data) }),
  })
}

/** Horário de atendimento (servidor). Vale em todos os aparelhos. */
export const useConfigHorarios = () =>
  useQuery({ queryKey: qk.config, queryFn: api.empresaConfig, staleTime: 300_000 })

export const useSalvarConfig = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (b: ConfigHorarios) => api.salvarConfig(b),
    onSuccess: (data) => {
      qc.setQueryData(qk.config, data)
      // os horários livres mudam: recarrega a agenda
      qc.invalidateQueries({ queryKey: ['agendamentos'] })
    },
  })
}

export const useAgendamentos = (dia: string) =>
  useQuery({ queryKey: qk.dia(dia), queryFn: () => api.agendamentos(dia) })

/** 7 dias em paralelo, cacheados por dia — a faixa da semana mostra os pontinhos. */
export const useSemana = (segunda: string) => {
  const dias = Array.from({ length: 7 }, (_, i) => addDays(segunda, i))
  const rs = useQueries({
    queries: dias.map((d) => ({ queryKey: qk.dia(d), queryFn: () => api.agendamentos(d), staleTime: 60_000 })),
  })
  return dias.map((dia, i) => ({ dia, total: rs[i].data?.length ?? 0 }))
}

export const useClientes = () =>
  useQuery({
    queryKey: qk.clientes,
    queryFn: api.clientes,
    select: (cs) => [...cs].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
  })

export const useProcedimentos = () =>
  useQuery({
    queryKey: qk.procedimentos,
    queryFn: api.procedimentos,
    select: (ps) => [...ps].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
  })

export const useLembretes = () =>
  useQuery({ queryKey: qk.lembretes, queryFn: api.lembretes, refetchInterval: 60_000 })

export const useWhatsApp = (poll = false) =>
  useQuery({ queryKey: qk.whatsapp, queryFn: api.whatsappStatus, refetchInterval: poll ? 3_000 : false })

export const useCriarAgendamento = () => {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (b: NovoAgendamento) => api.criarAgendamento(b),
    onSuccess: (_r, b) => {
      qc.invalidateQueries({ queryKey: qk.dia(b.inicio.slice(0, 10)) })
      qc.invalidateQueries({ queryKey: qk.lembretes })
    },
  })
}

/**
 * Cancelamento com "Desfazer": remove da tela na hora (otimista),
 * só chama o DELETE depois de 5s se a pessoa não desfizer.
 */
export const useCancelarComDesfazer = () => {
  const qc = useQueryClient()
  return (ag: Agendamento, onErro: (m: string) => void) => {
    const key = qk.dia(ag.inicio.slice(0, 10))
    const antes = qc.getQueryData<Agendamento[]>(key)
    qc.setQueryData<Agendamento[]>(key, (xs) => xs?.filter((x) => x.id !== ag.id))
    let desfeito = false
    const timer = window.setTimeout(async () => {
      if (desfeito) return
      try {
        await api.cancelar(ag.id)
      } catch (e) {
        qc.setQueryData(key, antes)
        onErro((e as Error).message)
      } finally {
        qc.invalidateQueries({ queryKey: key })
        qc.invalidateQueries({ queryKey: qk.lembretes })
      }
    }, 5000)
    return () => {
      desfeito = true
      window.clearTimeout(timer)
      qc.setQueryData(key, antes)
    }
  }
}

export const useInvalidar = () => {
  const qc = useQueryClient()
  return (key: readonly unknown[]) => qc.invalidateQueries({ queryKey: key })
}
