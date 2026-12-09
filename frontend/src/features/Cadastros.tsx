import { useMemo, useState } from 'react'
import { api, type Cliente, type Procedimento } from '../lib/api'
import { fmtDuracao, fmtMoeda, linkWhatsApp, mascaraTelefone, normalizar, soDigitos, telefoneValido, vibrar } from '../lib/format'
import { ir, type Rota } from '../lib/nav'
import { qk, useClientes, useInvalidar, useProcedimentos } from '../lib/queries'
import { Icon } from '../components/Icon'
import { ConfirmSheet, Sheet } from '../components/Sheet'
import { useToast } from '../components/Toast'
import { Avatar, Button, Empty, ErroBox, Field, Skel, useAutoFocus } from '../components/ui'

function Topo({ aba, onNovo, novoLabel }: { aba: Rota; onNovo: () => void; novoLabel: string }) {
  const c = useClientes()
  const p = useProcedimentos()
  return (
    <>
      <header className="header">
        <div className="header__text">
          <h1 className="h1">Cadastros</h1>
          <span className="eyebrow">
            {c.data?.length ?? '–'} clientes · {p.data?.length ?? '–'} serviços
          </span>
        </div>
        <Button size="sm" icon="plus" onClick={onNovo}>
          {novoLabel}
        </Button>
      </header>
      <div className="seg" role="tablist">
        <button role="tab" className="seg__btn" aria-selected={aba === 'clientes'} onClick={() => ir('clientes')}>
          Clientes
        </button>
        <button role="tab" className="seg__btn" aria-selected={aba === 'servicos'} onClick={() => ir('servicos')}>
          Serviços
        </button>
      </div>
    </>
  )
}

// ================================================================
// Clientes
// ================================================================
type ContactsApi = { select: (props: string[], o: { multiple: boolean }) => Promise<{ name?: string[]; tel?: string[] }[]> }
const contatos = (navigator as unknown as { contacts?: ContactsApi }).contacts

export function Clientes() {
  const q = useClientes()
  const [busca, setBusca] = useState('')
  const [aberto, setAberto] = useState<Cliente | 'novo' | null>(null)
  const invalidar = useInvalidar()
  const toast = useToast()

  const grupos = useMemo(() => {
    const t = normalizar(busca.trim())
    const d = soDigitos(busca)
    const xs = (q.data ?? []).filter((c) => !t || normalizar(c.nome).includes(t) || (d.length >= 3 && c.telefone.includes(d)))
    const m = new Map<string, Cliente[]>()
    xs.forEach((c) => {
      const l = normalizar(c.nome[0] ?? '#').toUpperCase()
      m.set(l, [...(m.get(l) ?? []), c])
    })
    return [...m.entries()]
  }, [q.data, busca])

  // Contact Picker API (Chrome Android): importa direto da agenda do celular
  const importar = async () => {
    if (!contatos) return
    try {
      const sel = await contatos.select(['name', 'tel'], { multiple: true })
      let n = 0
      for (const s of sel) {
        const tel = soDigitos(s.tel?.[0] ?? '').replace(/^55(?=\d{11}$)/, '')
        if (s.name?.[0] && telefoneValido(tel)) {
          await api.criarCliente({ nome: s.name[0], telefone: tel })
          n++
        }
      }
      invalidar(qk.clientes)
      toast({ tom: 'ok', msg: `${n} cliente${n === 1 ? '' : 's'} importada${n === 1 ? '' : 's'}` })
    } catch {
      /* cancelou */
    }
  }

  return (
    <main className="screen">
      <Topo aba="clientes" onNovo={() => setAberto('novo')} novoLabel="Nova cliente" />

      <div className="input-wrap">
        <Icon name="search" size={18} />
        <label htmlFor="busca" className="sr-only">
          Buscar cliente
        </label>
        <input id="busca" className="input" type="search" placeholder="Buscar por nome ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>

      {q.isPending ? (
        <div className="card card--flush">
          {[0, 1, 2, 3].map((i) => (
            <div className="list-row" key={i}>
              <Skel w={40} h={40} r={20} />
              <div style={{ flex: 1 }} className="stack">
                <Skel w="60%" h={14} />
                <Skel w="40%" h={12} />
              </div>
            </div>
          ))}
        </div>
      ) : q.isError ? (
        <ErroBox msg={(q.error as Error).message} onRetry={() => q.refetch()} />
      ) : !q.data.length ? (
        <Empty
          icon="users"
          title="Nenhuma cliente ainda"
          text="Cadastre nome e WhatsApp. É por ele que a confirmação e o lembrete chegam."
          action={<Button onClick={() => setAberto('novo')}>Cadastrar cliente</Button>}
        />
      ) : !grupos.length ? (
        <p className="muted" style={{ textAlign: 'center' }}>
          Ninguém encontrado para “{busca}”.
        </p>
      ) : (
        <div className="card card--flush">
          {grupos.map(([letra, cs]) => (
            <div key={letra}>
              <div className="list-letter">{letra}</div>
              {cs.map((c) => (
                <button key={c.id} className="list-row" onClick={() => setAberto(c)}>
                  <Avatar nome={c.nome} seed={c.id} />
                  <span className="list-row__main">
                    <span className="list-row__title">{c.nome}</span>
                    <span className="list-row__sub tnum">{mascaraTelefone(c.telefone)}</span>
                  </span>
                  <Icon name="chevronRight" size={18} />
                </button>
              ))}
            </div>
          ))}
        </div>
      )}

      {contatos && (
        <button className="gap-slot" style={{ flex: 'none' }} onClick={importar}>
          <Icon name="download" size={16} /> Importar dos contatos do celular
        </button>
      )}

      <ClienteSheet cliente={aberto} onClose={() => setAberto(null)} />
    </main>
  )
}

function ClienteSheet({ cliente, onClose }: { cliente: Cliente | 'novo' | null; onClose: () => void }) {
  const novo = cliente === 'novo'
  const c = cliente && cliente !== 'novo' ? cliente : null
  const [nome, setNome] = useState('')
  const [tel, setTel] = useState('')
  const [tocado, setTocado] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [excluir, setExcluir] = useState(false)
  const [chave, setChave] = useState<unknown>(null)
  const invalidar = useInvalidar()
  const toast = useToast()
  const nomeRef = useAutoFocus<HTMLInputElement>(novo)

  // reidrata o formulário quando troca a cliente aberta
  if (chave !== cliente) {
    setChave(cliente)
    setNome(c?.nome ?? '')
    setTel(c ? mascaraTelefone(c.telefone) : '')
    setTocado(false)
  }

  const erroNome = tocado && nome.trim().length < 2 ? 'Informe o nome.' : null
  const erroTel = tocado && !telefoneValido(tel) ? 'Use DDD + número de celular, ex.: (31) 98765-4321' : null

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    setTocado(true)
    if (nome.trim().length < 2 || !telefoneValido(tel)) return vibrar([20, 40, 20])
    setSalvando(true)
    try {
      const body = { nome: nome.trim(), telefone: soDigitos(tel) }
      if (c) await api.editarCliente(c.id, body)
      else await api.criarCliente(body)
      await invalidar(qk.clientes)
      toast({ tom: 'ok', msg: c ? 'Cliente atualizada' : 'Cliente cadastrada' })
      onClose()
    } catch (err) {
      toast({ tom: 'error', msg: (err as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  const apagar = async () => {
    if (!c) return
    setSalvando(true)
    try {
      await api.excluirCliente(c.id)
      await invalidar(qk.clientes)
      toast({ msg: 'Cliente excluída' })
      setExcluir(false)
      onClose()
    } catch (err) {
      toast({ tom: 'error', msg: (err as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <Sheet open={!!cliente && !excluir} onClose={onClose} label={novo ? 'Nova cliente' : 'Editar cliente'}>
        {c ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <Avatar nome={c.nome} seed={c.id} size="lg" />
            <h2 className="sheet__title" style={{ flex: 1 }}>
              {c.nome}
            </h2>
          </div>
        ) : (
          <h2 className="sheet__title">Nova cliente</h2>
        )}

        {c && (
          <div className="grid-2">
            <Button variant="soft" icon="calendar" onClick={() => (onClose(), ir('agendar', { clienteId: c.id }))}>
              Agendar
            </Button>
            <a className="btn btn--secondary" href={linkWhatsApp(c.telefone)} target="_blank" rel="noreferrer">
              <Icon name="whatsapp" size={18} /> WhatsApp
            </a>
          </div>
        )}

        <form className="stack-lg" onSubmit={salvar} noValidate>
          <Field label="Nome" error={erroNome}>
            {(id, d) => (
              <input
                ref={nomeRef}
                id={id}
                aria-describedby={d}
                aria-invalid={!!erroNome}
                className="input"
                autoComplete="name"
                autoCapitalize="words"
                placeholder="Ex.: Ana Paula Souza"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
              />
            )}
          </Field>
          <Field label="WhatsApp" error={erroTel} hint="Os lembretes vão para este número.">
            {(id, d) => (
              <input
                id={id}
                aria-describedby={d}
                aria-invalid={!!erroTel}
                className="input tnum"
                inputMode="tel"
                autoComplete="tel-national"
                placeholder="(31) 98765-4321"
                value={tel}
                onChange={(e) => setTel(mascaraTelefone(e.target.value))}
              />
            )}
          </Field>
          <Button type="submit" size="lg" block loading={salvando}>
            {c ? 'Salvar alterações' : 'Cadastrar cliente'}
          </Button>
        </form>
        {c && (
          <Button variant="danger" block icon="trash" onClick={() => setExcluir(true)}>
            Excluir cliente
          </Button>
        )}
      </Sheet>
      <ConfirmSheet
        open={excluir}
        title="Excluir cliente?"
        text={`${c?.nome ?? ''} sai da sua lista. Essa ação não pode ser desfeita.`}
        confirmLabel="Excluir"
        loading={salvando}
        onConfirm={apagar}
        onClose={() => setExcluir(false)}
      />
    </>
  )
}

// ================================================================
// Serviços
// ================================================================
export function Servicos() {
  const q = useProcedimentos()
  const [aberto, setAberto] = useState<Procedimento | 'novo' | null>(null)

  return (
    <main className="screen">
      <Topo aba="servicos" onNovo={() => setAberto('novo')} novoLabel="Novo serviço" />

      {q.isPending ? (
        <div className="stack">
          {[0, 1, 2].map((i) => (
            <Skel key={i} h={64} />
          ))}
        </div>
      ) : q.isError ? (
        <ErroBox msg={(q.error as Error).message} onRetry={() => q.refetch()} />
      ) : !q.data.length ? (
        <Empty
          icon="sparkle"
          title="Cadastre o que você faz"
          text="Com a duração de cada serviço, a agenda calcula sozinha os horários livres e nunca deixa marcar em cima."
          action={<Button onClick={() => setAberto('novo')}>Cadastrar serviço</Button>}
        />
      ) : (
        <div className="card card--flush">
          {q.data.map((p) => (
            <button key={p.id} className="list-row" onClick={() => setAberto(p)}>
              <span className="avatar avatar--0" aria-hidden="true">
                <Icon name="sparkle" size={18} />
              </span>
              <span className="list-row__main">
                <span className="list-row__title">{p.nome}</span>
                <span className="list-row__sub">{fmtDuracao(p.duracao_min)}</span>
              </span>
              {p.preco != null && <span style={{ fontWeight: 700 }}>{fmtMoeda(p.preco)}</span>}
              <Icon name="chevronRight" size={18} />
            </button>
          ))}
        </div>
      )}

      <ServicoSheet servico={aberto} onClose={() => setAberto(null)} />
    </main>
  )
}

const DURACOES = [30, 45, 60, 90, 120]

function ServicoSheet({ servico, onClose }: { servico: Procedimento | 'novo' | null; onClose: () => void }) {
  const s = servico && servico !== 'novo' ? servico : null
  const [nome, setNome] = useState('')
  const [dur, setDur] = useState(60)
  const [preco, setPreco] = useState('')
  const [tocado, setTocado] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [excluir, setExcluir] = useState(false)
  const invalidar = useInvalidar()
  const toast = useToast()
  const nomeRef = useAutoFocus<HTMLInputElement>(servico === 'novo')

  const erroNome = tocado && nome.trim().length < 2 ? 'Dê um nome ao serviço.' : null

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault()
    setTocado(true)
    if (nome.trim().length < 2) return
    setSalvando(true)
    try {
      const v = preco ? Number(preco.replace(/\./g, '').replace(',', '.')) : null
      await api.criarProcedimento({ nome: nome.trim(), duracao_min: dur, preco: Number.isFinite(v) ? v : null })
      await invalidar(qk.procedimentos)
      toast({ tom: 'ok', msg: 'Serviço cadastrado' })
      setNome('')
      setPreco('')
      setTocado(false)
      onClose()
    } catch (err) {
      toast({ tom: 'error', msg: (err as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  const apagar = async () => {
    if (!s) return
    setSalvando(true)
    try {
      await api.excluirProcedimento(s.id)
      await invalidar(qk.procedimentos)
      toast({ msg: 'Serviço excluído' })
      setExcluir(false)
      onClose()
    } catch (err) {
      toast({ tom: 'error', msg: (err as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <Sheet open={!!servico && !excluir} onClose={onClose} label={s ? s.nome : 'Novo serviço'}>
        {s ? (
          <>
            <h2 className="sheet__title">{s.nome}</h2>
            <dl className="card card--sunken" style={{ margin: 0, padding: '4px 16px' }}>
              <div className="kv">
                <dt>Duração</dt>
                <dd>{fmtDuracao(s.duracao_min)}</dd>
              </div>
              {s.preco != null && (
                <div className="kv">
                  <dt>Preço</dt>
                  <dd>{fmtMoeda(s.preco)}</dd>
                </div>
              )}
            </dl>
            <Button variant="danger" block icon="trash" onClick={() => setExcluir(true)}>
              Excluir serviço
            </Button>
          </>
        ) : (
          <form className="stack-lg" onSubmit={salvar} noValidate>
            <h2 className="sheet__title">Novo serviço</h2>
            <Field label="Nome do serviço" error={erroNome}>
              {(id, d) => (
                <input
                  ref={nomeRef}
                  id={id}
                  aria-describedby={d}
                  className="input"
                  placeholder="Ex.: Manutenção decorada"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                />
              )}
            </Field>
            <div className="stack">
              <span className="section-label">Duração</span>
              <div className="slots" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }} role="radiogroup" aria-label="Duração">
                {DURACOES.map((m) => (
                  <button type="button" key={m} role="radio" aria-checked={dur === m} aria-pressed={dur === m} className="slot" onClick={() => setDur(m)}>
                    {fmtDuracao(m)}
                  </button>
                ))}
              </div>
              <span className="field__hint">É com ela que a agenda calcula os horários livres.</span>
            </div>
            <Field label="Preço (opcional)" prefix="R$">
              {(id) => (
                <input
                  id={id}
                  className="input tnum"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={preco}
                  onChange={(e) => setPreco(e.target.value.replace(/[^\d,]/g, ''))}
                />
              )}
            </Field>
            <Button type="submit" size="lg" block loading={salvando}>
              Cadastrar serviço
            </Button>
          </form>
        )}
      </Sheet>
      <ConfirmSheet
        open={excluir}
        title="Excluir serviço?"
        text={`“${s?.nome ?? ''}” deixa de aparecer na hora de agendar.`}
        confirmLabel="Excluir"
        loading={salvando}
        onConfirm={apagar}
        onClose={() => setExcluir(false)}
      />
    </>
  )
}
