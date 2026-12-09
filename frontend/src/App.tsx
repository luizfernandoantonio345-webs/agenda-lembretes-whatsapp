import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { sessao, setOnUnauthorized, type Sessao } from './lib/api'
import { useRota } from './lib/nav'
import { BottomNav } from './components/BottomNav'
import { Hoje } from './features/Hoje'
import { Agendar } from './features/Agendar'
import { Clientes, Servicos } from './features/Cadastros'
import { Ajustes } from './features/Ajustes'
import { Login } from './features/Login'

export function App() {
  const [s, setS] = useState<Sessao | null>(() => {
    if (__MOCK__) sessao.set({ token: 'demo', empresa: 'Studio Aurora', email: 'demo@agenda.app' })
    return sessao.get() ?? (__MOCK__ ? { token: 'demo', empresa: 'Studio Aurora', email: 'demo@agenda.app' } : null)
  })
  const rota = useRota()
  const qc = useQueryClient()

  useEffect(() => setOnUnauthorized(() => setS(null)), [])

  const sair = () => {
    sessao.clear()
    qc.clear()
    setS(null)
  }

  if (!s) return <Login onEntrar={setS} />

  return (
    <div className="app">
      {rota === 'agenda' && <Hoje />}
      {rota === 'agendar' && <Agendar />}
      {rota === 'clientes' && <Clientes />}
      {rota === 'servicos' && <Servicos />}
      {rota === 'ajustes' && <Ajustes onSair={sair} />}
      {rota !== 'agendar' && <BottomNav atual={rota} />}
    </div>
  )
}
