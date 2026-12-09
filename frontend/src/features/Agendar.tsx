import { useMemo, useState } from 'react'
import { api, type Cliente } from '../lib/api'
import { CONFIG_PADRAO, diaDaConfig, diaFechado, gerarSlots, turnoDe } from '../lib/agenda'
import {
  addDays,
  diaNumero,
  diaSemanaCurto,
  fmtDataCurta,
  fmtDuracao,
  fmtMoeda,
  fromMin,
  hoje,
  horaDe,
  mascaraTelefone,
  normalizar,
  primeiroNome,
  soDigitos,
  telefoneValido,
  toMin,
  vibrar,
} from '../lib/format'
import { ir, paramsAgendar, voltar } from '../lib/nav'
import { qk, useAgendamentos, useBloqueios, useClientes, useConfigHorarios, useCriarAgendamento, useInvalidar, useProcedimentos } from '../lib/queries'
import { Icon } from '../components/Icon'
import { useToast } from '../components/Toast'
import { Avatar, Button, Empty, IconButton, Skel } from '../components/ui'

const DIAS_A_FRENTE = 30

export function Agendar() {
  const [p] = useState(paramsAgendar)
  const cfg = useConfigHorarios().data ?? CONFIG_PADRAO
  const clientes = useClientes()
  const procs = useProcedimentos()
  const criar = useCriarAgendamento()
  const invalidar = useInvalidar()
  const toast = useToast()

  const [clienteId, setClienteId] = useState<number | null>(p.clienteId ?? null)
  const [procId, setProcId] = useState<number | null>(p.remarcar?.procedimento.id ?? null)
  const [dia, setDia] = useState(p.dia && p.dia >= hoje() ? p.dia : hoje())
  const [hora, setHora] = useState<string | null>(p.hora ?? null)
  const [horaCustom, setHoraCustom] = useState('') // horário digitado à mão (liberdade total)
  const [verSugestoes, setVerSugestoes] = useState(false) // sugestões ficam escondidas; o manual é o protagonista

  const dias = useMemo(() => Array.from({ length: DIAS_A_FRENTE }, (_, i) => addDays(hoje(), i)), [])
  const proc = procs.data?.find((x) => x.id === procId) ?? null
  const cliente = clientes.data?.find((x) => x.id === clienteId) ?? null

  const agsDia = useAgendamentos(dia)
  const bloqueios = useBloqueios(dia)
  const slots = useMemo(() => {
    if (!proc || !agsDia.data) return []
    const ocupados = agsDia.data.filter((a) => a.id !== p.remarcar?.id) // ao remarcar, o horário antigo conta como livre
    return gerarSlots(ocupados, proc.duracao_min, cfg, dia, bloqueios.data ?? [])
  }, [proc, agsDia.data, cfg, dia, p.remarcar, bloqueios.data])

  const turnos = useMemo(() => {
    const m = new Map<string, typeof slots>()
    slots.forEach((s) => m.set(turnoDe(s.hora), [...(m.get(turnoDe(s.hora)) ?? []), s]))
    return [...m.entries()]
  }, [slots])

  // Único bloqueio real de um horário à mão: já existe agendamento em cima (dupla marcação).
  const temConflito = (inicio: string) => {
    if (!proc || !agsDia.data) return false
    const ini = toMin(inicio)
    const fim = ini + proc.duracao_min
    return agsDia.data.some(
      (a) => a.id !== p.remarcar?.id && a.status !== 'cancelado' && ini < toMin(horaDe(a.fim)) && fim > toMin(horaDe(a.inicio)),
    )
  }

  const custom = horaCustom.trim()
  // Horário escolhido (grade OU digitado à mão). O custom tem prioridade.
  const inicioValido: string | null = (() => {
    if (!proc) return null
    if (custom) {
      if (!/^\d{2}:\d{2}$/.test(custom)) return null
      if (toMin(custom) + proc.duracao_min > 24 * 60) return null // não vira o dia
      return temConflito(custom) ? null : custom
    }
    return hora && slots.some((s) => s.hora === hora && s.livre) ? hora : null
  })()
  // Avisos leves (não bloqueiam — é ela quem manda):
  const dcfg = diaDaConfig(cfg, dia)
  const foraDoHorario = !!custom && proc != null && !temConflito(custom) &&
    (!dcfg.aberto || toMin(custom) < toMin(dcfg.abertura) || toMin(custom) + proc.duracao_min > toMin(dcfg.fechamento))

  const pronto = !!(cliente && proc && inicioValido)

  const confirmar = async () => {
    if (!pronto || !inicioValido) return
    try {
      await criar.mutateAsync({ cliente_id: cliente.id, procedimento_id: proc.id, inicio: `${dia}T${inicioValido}:00` })
      if (p.remarcar) {
        await api.cancelar(p.remarcar.id).catch(() => {})
        invalidar(qk.dia(p.remarcar.inicio.slice(0, 10)))
      }
      vibrar([12, 50, 12])
      toast({
        tom: 'ok',
        msg: `${p.remarcar ? 'Remarcado' : 'Agendado'}! ${primeiroNome(cliente.nome)} recebe o lembrete no WhatsApp.`,
      })
      ir('agenda')
    } catch (e) {
      toast({ tom: 'error', msg: (e as Error).message })
      invalidar(qk.dia(dia)) // atualiza os horários livres caso alguém tenha ocupado
      setHora(null)
      setHoraCustom('')
    }
  }

  const semCadastro = procs.data?.length === 0

  return (
    <>
      <main className="screen screen--modal">
        <header className="header">
          <h1 className="h1 h1--sm">{p.remarcar ? 'Remarcar horário' : 'Novo horário'}</h1>
          <IconButton icon="close" label="Fechar" bare onClick={voltar} />
        </header>

        {semCadastro ? (
          <Empty
            icon="sparkle"
            title="Cadastre um serviço primeiro"
            text="Para agendar, a agenda precisa saber o que você faz e quanto tempo leva."
            action={<Button onClick={() => ir('servicos')}>Cadastrar serviço</Button>}
          />
        ) : (
          <div className="stack-lg">
            <ClientePicker clientes={clientes.data} selecionado={cliente} onSelect={(c) => setClienteId(c?.id ?? null)} />

            {/* Serviço */}
            <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="section-label" style={{ marginBottom: 8 }}>
                Serviço
              </legend>
              <div className="stack" role="radiogroup" aria-label="Serviço">
                {procs.isPending
                  ? [0, 1, 2].map((i) => <Skel key={i} h={56} />)
                  : procs.data?.map((x) => (
                      <button
                        key={x.id}
                        role="radio"
                        aria-checked={procId === x.id}
                        className="option"
                        onClick={() => {
                          setProcId(x.id)
                          vibrar(6)
                        }}
                      >
                        <span className="option__radio" />
                        <span className="option__main">
                          <span className="option__title">{x.nome}</span>
                          <span className="option__sub">{fmtDuracao(x.duracao_min)}</span>
                        </span>
                        {x.preco != null && <span className="option__end">{fmtMoeda(x.preco)}</span>}
                      </button>
                    ))}
              </div>
            </fieldset>

            {/* Dia */}
            <div className="stack">
              <div className="row-between">
                <span className="section-label">Dia</span>
                <span className="muted" style={{ fontSize: 12, fontWeight: 600 }}>
                  {fmtDataCurta(dia)}
                </span>
              </div>
              <div className="chips" role="group" aria-label="Dia">
                {dias.map((d) => (
                  <button
                    key={d}
                    className="chip-day"
                    aria-pressed={d === dia}
                    aria-label={fmtDataCurta(d)}
                    disabled={diaFechado(d, cfg)}
                    onClick={() => {
                      setDia(d)
                      setHora(null)
                      setHoraCustom('')
                    }}
                  >
                    <span className="chip-day__wd">{d === hoje() ? 'hoje' : diaSemanaCurto(d)}</span>
                    <span className="chip-day__n">{diaNumero(d)}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Horário — o campo manual é o protagonista; as sugestões ficam escondidas */}
            <div className="stack">
              <div className="row-between">
                <span className="section-label">Horário</span>
                {proc && (
                  <span className="muted" style={{ fontSize: 12 }}>
                    para {fmtDuracao(proc.duracao_min)}
                  </span>
                )}
              </div>

              {!proc ? (
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                  Escolha o serviço para marcar o horário.
                </p>
              ) : (
                <>
                  {/* PROTAGONISTA: a hora que ela quiser */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span className={`input-wrap${custom && !inicioValido ? ' input-wrap--error' : ''}`} style={{ width: 132 }}>
                      <input
                        className="input tnum"
                        type="time"
                        step={300}
                        value={horaCustom}
                        onChange={(e) => {
                          setHoraCustom(e.target.value)
                          setHora(null)
                        }}
                        aria-label="Horário"
                      />
                    </span>
                    {custom ? (
                      temConflito(custom) ? (
                        <span className="field__error" style={{ margin: 0 }}>
                          Já tem horário aqui
                        </span>
                      ) : (
                        <span className="tnum" style={{ fontSize: 15, fontWeight: 700 }}>
                          {custom} às {fromMin(toMin(custom) + proc.duracao_min)}
                        </span>
                      )
                    ) : hora && inicioValido === hora ? (
                      <span className="tnum" style={{ fontSize: 15, fontWeight: 700 }}>
                        {hora} às {fromMin(toMin(hora) + proc.duracao_min)}
                      </span>
                    ) : (
                      <span className="muted" style={{ fontSize: 13 }}>coloque a hora que quiser</span>
                    )}
                  </div>
                  {foraDoHorario && (
                    <span className="muted" style={{ fontSize: 12 }}>
                      Fora do seu horário de atendimento — mas pode, é você quem manda 😉
                    </span>
                  )}

                  {/* Sugestões opcionais (escondidas por padrão) */}
                  <Button variant="ghost" size="sm" onClick={() => setVerSugestoes((v) => !v)} aria-expanded={verSugestoes} style={{ alignSelf: 'flex-start' }}>
                    {verSugestoes ? 'Esconder sugestões' : 'Ver horários sugeridos'}
                  </Button>

                  {verSugestoes &&
                    (agsDia.isPending ? (
                      <div className="slots">
                        {Array.from({ length: 8 }, (_, i) => (
                          <Skel key={i} h={44} r={10} />
                        ))}
                      </div>
                    ) : !slots.some((s) => s.livre) ? (
                      <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                        {diaFechado(dia, cfg) ? 'Dia marcado como fechado — mas você pode pôr um horário à mão acima.' : 'Nenhuma sugestão hoje — é só colocar a hora à mão acima.'}
                      </p>
                    ) : (
                      turnos.map(([turno, ss]) => (
                        <div key={turno} className="stack" style={{ gap: 6 }}>
                          <span className="slots-group">{turno}</span>
                          <div className="slots" role="group" aria-label={turno}>
                            {ss.map((s) => (
                              <button
                                key={s.hora}
                                className="slot"
                                disabled={!s.livre}
                                aria-pressed={inicioValido === s.hora}
                                aria-label={`${s.hora}${s.livre ? '' : ', ocupado'}`}
                                onClick={() => {
                                  setHora(s.hora)
                                  setHoraCustom('')
                                  vibrar(6)
                                }}
                              >
                                {s.hora}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))
                    ))}
                </>
              )}
            </div>
          </div>
        )}
      </main>

      {!semCadastro && (
        <div className="action-bar">
          <div className="action-bar__inner">
            <div className="row-between" style={{ alignItems: 'center' }}>
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <span style={{ fontSize: 14, fontWeight: 700 }} className="tnum">
                  {inicioValido && proc
                    ? `${fmtDataCurta(dia)} · ${inicioValido}–${fromMin(toMin(inicioValido) + proc.duracao_min)}`
                    : `Falta: ${[!cliente && 'cliente', !proc && 'serviço', !inicioValido && 'horário'].filter(Boolean).join(', ')}`}
                </span>
                <span className="muted" style={{ fontSize: 12 }}>
                  Confirmação no WhatsApp 1 dia antes
                </span>
              </span>
              {proc?.preco != null && <span style={{ fontSize: 16, fontWeight: 700 }}>{fmtMoeda(proc.preco)}</span>}
            </div>
            <Button size="lg" block disabled={!pronto} loading={criar.isPending} onClick={confirmar}>
              {p.remarcar ? 'Confirmar nova data' : 'Confirmar agendamento'}
            </Button>
          </div>
        </div>
      )}
    </>
  )
}

/** Busca de cliente com cadastro rápido ali mesmo — sem sair do fluxo. */
function ClientePicker({ clientes, selecionado, onSelect }: { clientes?: Cliente[]; selecionado: Cliente | null; onSelect: (c: Cliente | null) => void }) {
  const [busca, setBusca] = useState('')
  const [novoTel, setNovoTel] = useState('')
  const [salvando, setSalvando] = useState(false)
  const invalidar = useInvalidar()
  const toast = useToast()

  if (selecionado)
    return (
      <div className="stack">
        <span className="section-label">Cliente</span>
        <div className="option" aria-checked="true" style={{ cursor: 'default' }}>
          <Avatar nome={selecionado.nome} seed={selecionado.id} size="sm" />
          <span className="option__main">
            <span className="option__title">{selecionado.nome}</span>
            <span className="option__sub">{mascaraTelefone(selecionado.telefone)}</span>
          </span>
          <Button variant="ghost" size="sm" onClick={() => onSelect(null)}>
            Trocar
          </Button>
        </div>
      </div>
    )

  const q = normalizar(busca.trim())
  const qDig = soDigitos(busca)
  const lista = (clientes ?? []).filter((c) => !q || normalizar(c.nome).includes(q) || (qDig.length >= 3 && c.telefone.includes(qDig))).slice(0, 5)
  const podeCriar = busca.trim().length >= 2 && !qDig.length && !lista.some((c) => normalizar(c.nome) === q)

  const criar = async () => {
    if (!telefoneValido(novoTel)) return
    setSalvando(true)
    try {
      const c = await api.criarCliente({ nome: busca.trim(), telefone: soDigitos(novoTel) })
      await invalidar(qk.clientes)
      onSelect(c)
    } catch (e) {
      toast({ tom: 'error', msg: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="stack">
      <label htmlFor="busca-cliente" className="section-label">
        Cliente
      </label>
      <div className="input-wrap">
        <Icon name="search" size={18} />
        <input
          id="busca-cliente"
          className="input"
          placeholder="Buscar ou cadastrar cliente"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          autoComplete="off"
        />
      </div>
      <div className="card card--flush">
        {lista.map((c) => (
          <button key={c.id} className="list-row" onClick={() => onSelect(c)} style={{ minHeight: 56 }}>
            <Avatar nome={c.nome} seed={c.id} size="sm" />
            <span className="list-row__main">
              <span className="list-row__title" style={{ fontSize: 14 }}>
                {c.nome}
              </span>
              <span className="list-row__sub">{mascaraTelefone(c.telefone)}</span>
            </span>
          </button>
        ))}
        {podeCriar && (
          <div className="list-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>
              Nova cliente: <b>{busca.trim()}</b>
            </span>
            <div style={{ display: 'flex', gap: 8 }}>
              <div className="input-wrap" style={{ flex: 1 }}>
                <input
                  className="input"
                  inputMode="tel"
                  aria-label="WhatsApp da nova cliente"
                  placeholder="(31) 98765-4321"
                  value={novoTel}
                  onChange={(e) => setNovoTel(mascaraTelefone(e.target.value))}
                />
              </div>
              <Button size="sm" onClick={criar} disabled={!telefoneValido(novoTel)} loading={salvando}>
                Adicionar
              </Button>
            </div>
          </div>
        )}
        {!lista.length && !podeCriar && (
          <p className="muted" style={{ margin: 0, padding: 16, fontSize: 13 }}>
            {clientes?.length ? 'Nenhuma cliente encontrada.' : 'Digite o nome para cadastrar a primeira cliente.'}
          </p>
        )}
      </div>
    </div>
  )
}
