import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api, sessao, type Sessao } from '../lib/api'
import { Button, Field } from '../components/ui'

export function Login({ onEntrar }: { onEntrar: (s: Sessao) => void }) {
  const [modo, setModo] = useState<'login' | 'cadastro'>('login')
  const [empresa, setEmpresa] = useState('')
  const [email, setEmail] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('agenda_conta') ?? '{}').email ?? ''
    } catch {
      return ''
    }
  })
  const [senha, setSenha] = useState('')
  const [convite, setConvite] = useState('')
  const [verSenha, setVerSenha] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [carregando, setCarregando] = useState(false)
  const cfg = useQuery({ queryKey: ['auth-config'], queryFn: api.config })

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault()
    setErro(null)
    setCarregando(true)
    try {
      const s =
        modo === 'login'
          ? await api.login({ email: email.trim(), senha })
          : await api.cadastro({ empresa: empresa.trim(), email: email.trim(), senha, codigo_convite: convite.trim() || undefined })
      sessao.set(s)
      onEntrar(s)
    } catch (err) {
      setErro((err as Error).message)
    } finally {
      setCarregando(false)
    }
  }

  return (
    <main className="login">
      <div className="stack" style={{ gap: 16 }}>
        <span className="logo-mark" aria-hidden="true">
          A
        </span>
        <div className="stack" style={{ gap: 4 }}>
          <h1 className="h1">{modo === 'login' ? 'Bem-vinda de volta' : 'Crie sua agenda'}</h1>
          <p className="muted" style={{ margin: 0 }}>
            {modo === 'login' ? 'Entre para ver seus horários de hoje.' : 'Leva 1 minuto. Os lembretes no WhatsApp saem sozinhos.'}
          </p>
        </div>
      </div>

      <form className="stack-lg" onSubmit={enviar}>
        {modo === 'cadastro' && (
          <Field label="Nome do estúdio">
            {(id) => <input id={id} className="input" required value={empresa} onChange={(e) => setEmpresa(e.target.value)} placeholder="Ex.: Studio Aurora" />}
          </Field>
        )}
        <Field label="E-mail">
          {(id) => <input id={id} className="input" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <Field
          label="Senha"
          suffix={
            <button type="button" className="btn btn--ghost" style={{ height: 32 }} onClick={() => setVerSenha((v) => !v)} aria-label={verSenha ? 'Ocultar senha' : 'Mostrar senha'}>
              {verSenha ? 'Ocultar' : 'Mostrar'}
            </button>
          }
        >
          {(id) => (
            <input
              id={id}
              className="input"
              type={verSenha ? 'text' : 'password'}
              required
              minLength={modo === 'cadastro' ? 6 : undefined}
              autoComplete={modo === 'login' ? 'current-password' : 'new-password'}
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
            />
          )}
        </Field>
        {modo === 'cadastro' && cfg.data?.convite_obrigatorio && (
          <Field label="Código de convite">
            {(id) => <input id={id} className="input" required value={convite} onChange={(e) => setConvite(e.target.value)} autoCapitalize="characters" />}
          </Field>
        )}
        {erro && (
          <div className="banner banner--danger" role="alert">
            {erro}
          </div>
        )}
        <Button type="submit" size="lg" block loading={carregando}>
          {modo === 'login' ? 'Entrar' : 'Criar conta'}
        </Button>
      </form>

      <Button variant="ghost" onClick={() => (setModo(modo === 'login' ? 'cadastro' : 'login'), setErro(null))}>
        {modo === 'login' ? 'Ainda não tem conta? Criar agora' : 'Já tenho conta'}
      </Button>

      <p className="muted" style={{ textAlign: 'center', fontSize: 12, margin: 0 }}>
        Desenvolvido por{' '}
        <a
          href="https://www.instagram.com/luuiz.dev/"
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: 'var(--brand)', fontWeight: 600 }}
        >
          @luuiz.dev
        </a>
      </p>
    </main>
  )
}
