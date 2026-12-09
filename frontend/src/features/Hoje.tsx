import { useMemo, useRef, useState } from 'react'
import type { Agendamento } from '../lib/api'
import { api, sessao } from '../lib/api'
import { CONFIG_PADRAO, diaDaConfig, diaFechado, montarTimeline, statusDe, totalPrevisto } from '../lib/agenda'
import {
  addDays,
  diaNumero,
  diaSemanaCurto,
  fmtDataLonga,
  fmtDataRelativa,
  fmtMoeda,
  hoje,
  horaDe,
  mesNome,
  saudacao,
  startOfWeek,
  vibrar,
} from '../lib/format'
import { ir } from '../lib/nav'
import {
  qk,
  useAgendamentos,
  useBloqueios,
  useClientes,
  useConfigHorarios,
  useCriarBloqueio,
  useExcluirBloqueio,
  useInvalidar,
  useLembretes,
  useProcedimentos,
  useSemana,
  useWhatsApp,
} from '../lib/queries'
import { Icon } from '../components/Icon'
import { Sheet } from '../components/Sheet'
import { useToast } from '../components/Toast'
import { Button, Empty, ErroBox, IconButton, Pill, Skel } from '../components/ui'
import { DetalheSheet } from './Detalhe'
import { Onboarding } from './Onboarding'

/** "Studio Aurora" -> "Aurora" */
const nomeCurto = (empresa: string) => {
  const p = empresa.trim().split(/\s+/)
  return /^(studio|estúdio|espaço|espaco|salão|salao|clínica|clinica|ateliê|atelie)$/i.test(p[0]) && p.length > 1 ? p.slice(1).join(' ') : empresa
}

export function Hoje() {
  const [dia, setDia] = useState(hoje())
  const [aberto, setAberto] = useState<Agendamento | null>(null)
  const [bloquear, setBloquear] = useState(false)
  const cfg = useConfigHorarios().data ?? CONFIG_PADRAO
  const semana = useSemana(startOfWeek(dia))
  const q = useAgendamentos(dia)
  const bloqueios = useBloqueios(dia)
  const excluirBloqueio = useExcluirBloqueio()
  const clientes = useClientes()
  const procs = useProcedimentos()
  const wa = useWhatsApp()
  const lembretes = useLembretes()
  const invalidar = useInvalidar()
  const toast = useToast()
  const empresa = sessao.get()?.empresa ?? (__MOCK__ ? 'Studio Aurora' : '')

  const ehHoje = dia === hoje()
  const ags = q.data ?? []
  const blocks = bloqueios.data ?? []
  const timeline = useMemo(() => montarTimeline(ags, cfg, dia, blocks), [ags, cfg, dia, blocks])
  const precoTotal = totalPrevisto(ags)
  const confirmados = ags.filter((a) => a.confirmado || a.status === 'confirmado').length
  const precisaSetup = (clientes.data && clientes.data.length === 0) || (procs.data && procs.data.length === 0)

  // swipe horizontal troca de dia
  const touch = useRef<{ x: number; y: number } | null>(null)
  const mudarDia = (n: number) => {
    vibrar(6)
    setDia((d) => addDays(d, n))
  }

  const enviarManual = async (agId: number, tipo: string, link: string) => {
    window.open(link, '_blank')
    try {
      await api.marcarEnviado(agId, tipo)
      invalidar(qk.lembretes)
    } catch (e) {
      toast({ msg: (e as Error).message, tom: 'error' })
    }
  }

  const removerBloqueio = async (id: number) => {
    try {
      await excluirBloqueio.mutateAsync({ id, data: dia })
      toast({ msg: 'Bloqueio removido', tom: 'ok' })
    } catch (e) {
      toast({ msg: (e as Error).message, tom: 'error' })
    }
  }

  return (
    <main
      className="screen"
      onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
      onTouchEnd={(e) => {
        if (!touch.current) return
        const dx = e.changedTouches[0].clientX - touch.current.x
        const dy = e.changedTouches[0].clientY - touch.current.y
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) mudarDia(dx < 0 ? 1 : -1)
        touch.current = null
      }}
    >
      <header className="header">
        <div className="header__text">
          <span className="eyebrow">{fmtDataLonga(hoje())}</span>
          <h1 className="h1">
            {saudacao()}
            {empresa ? `, ${nomeCurto(empresa)}` : ''}
          </h1>
        </div>
      </header>

      {precisaSetup && <Onboarding />}

      {wa.data && !wa.data.conectado && !precisaSetup && (
        <button className="banner banner--warn" style={{ border: 'none', textAlign: 'left', width: '100%' }} onClick={() => ir('ajustes')}>
          <Icon name="wifiOff" size={18} />
          <span style={{ flex: 1 }}>
            <b>WhatsApp desconectado</b>
            Os lembretes não estão saindo. Toque para reconectar.
          </span>
          <Icon name="chevronRight" size={18} />
        </button>
      )}

      {!!lembretes.data?.pendentes.length && (
        <section className="card stack" aria-label="Lembretes para enviar">
          <div className="row-between">
            <span className="h2">Lembretes para enviar</span>
            <Pill tom="warn">{lembretes.data.pendentes.length}</Pill>
          </div>
          {lembretes.data.pendentes.map((p) => (
            <div key={`${p.agendamento_id}-${p.tipo}`} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ flex: 1, fontSize: 14 }}>
                <b>{p.cliente ?? `Agendamento #${p.agendamento_id}`}</b>
                <span className="muted" style={{ display: 'block', fontSize: 12 }}>
                  {p.tipo}
                  {p.inicio ? ` · ${horaDe(p.inicio)}` : ''}
                </span>
              </span>
              <Button size="sm" variant="soft" icon="send" onClick={() => enviarManual(p.agendamento_id, p.tipo, p.link_whatsapp)}>
                Enviar
              </Button>
            </div>
          ))}
        </section>
      )}

      {/* Semana */}
      <section aria-label="Semana" className="stack">
        <div className="week-nav">
          <IconButton icon="chevronLeft" label="Semana anterior" bare onClick={() => setDia(addDays(startOfWeek(dia), -7))} />
          <span style={{ fontWeight: 700, fontSize: 14, textTransform: 'capitalize' }}>{mesNome(startOfWeek(dia))}</span>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            {!ehHoje && (
              <Button variant="ghost" size="sm" onClick={() => setDia(hoje())}>
                Hoje
              </Button>
            )}
            <IconButton icon="chevronRight" label="Próxima semana" bare onClick={() => setDia(addDays(startOfWeek(dia), 7))} />
          </div>
        </div>
        <div className="week">
          {semana.map((s) => {
            const cls = ['day', s.dia === dia && 'day--on', s.dia === hoje() && 'day--today', s.total > 0 && 'day--has', diaFechado(s.dia, cfg) && 'day--off']
              .filter(Boolean)
              .join(' ')
            return (
              <button
                key={s.dia}
                className={cls}
                aria-pressed={s.dia === dia}
                aria-label={`${fmtDataLonga(s.dia)}${s.total ? `, ${s.total} horário${s.total > 1 ? 's' : ''}` : ''}`}
                onClick={() => setDia(s.dia)}
              >
                <span className="day__wd">{diaSemanaCurto(s.dia)}</span>
                <span className="day__n">{diaNumero(s.dia)}</span>
                <span className="day__dot" />
              </button>
            )
          })}
        </div>
      </section>

      {/* Resumo */}
      {q.isPending ? (
        <Skel h={74} r={18} />
      ) : (
        ags.length > 0 && (
          <section className="stats" aria-label="Resumo do dia">
            <div className="stat">
              <span className="stat__label">Atendimentos</span>
              <span className="stat__value">{ags.length}</span>
            </div>
            <div className="stat">
              <span className="stat__label">{precoTotal ? 'Previsto' : 'Livre'}</span>
              <span className="stat__value">
                {precoTotal ? fmtMoeda(precoTotal) : `${timeline.filter((t) => t.tipo === 'livre').length}×`}
              </span>
            </div>
            <div className="stat">
              <span className="stat__label">Confirmados</span>
              <span className="stat__value">
                {confirmados}/{ags.length}
              </span>
            </div>
          </section>
        )
      )}

      {/* Linha do tempo */}
      <section className="stack" aria-label="Agenda do dia" aria-busy={q.isPending}>
        <div className="row-between">
          <h2 className="h2" style={{ textTransform: ehHoje ? undefined : 'capitalize' }}>
            {ehHoje ? 'Agenda de hoje' : fmtDataRelativa(dia)}
          </h2>
          <span className="muted tnum" style={{ fontSize: 12 }}>
            {diaFechado(dia, cfg) ? 'Fechado' : `${diaDaConfig(cfg, dia).abertura} – ${diaDaConfig(cfg, dia).fechamento}`}
          </span>
        </div>

        {q.isPending ? (
          <div className="timeline">
            {[0, 1, 2].map((i) => (
              <div className="tl-row" key={i}>
                <Skel w={44} h={14} />
                <Skel h={68} />
              </div>
            ))}
          </div>
        ) : q.isError ? (
          <ErroBox msg={(q.error as Error).message} onRetry={() => q.refetch()} />
        ) : ags.length === 0 && blocks.length === 0 ? (
          <Empty
            icon="calendar"
            title={diaFechado(dia, cfg) ? 'Dia de descanso' : ehHoje ? 'Sua agenda de hoje está livre' : 'Nenhum horário neste dia'}
            text={diaFechado(dia, cfg) ? 'Você marcou este dia como fechado nos ajustes.' : 'Quando você agendar, o horário aparece aqui e a cliente recebe o lembrete no WhatsApp.'}
            action={
              !precisaSetup && (
                <Button icon="plus" onClick={() => ir('agendar', { dia })}>
                  Agendar horário
                </Button>
              )
            }
          />
        ) : (
          <ol className="timeline" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {timeline.map((it) =>
              it.tipo === 'livre' ? (
                <li className="tl-row" key={`l-${it.de}`}>
                  <span className="tl-time" style={{ color: 'var(--text-faint)' }}>
                    {it.de}
                  </span>
                  <button className="gap-slot" onClick={() => ir('agendar', { dia, hora: it.de })}>
                    <Icon name="plus" size={16} stroke={2.2} /> Livre até {it.ate} · encaixar
                  </button>
                </li>
              ) : it.tipo === 'intervalo' ? (
                <li className="tl-row" key={`i-${it.de}`}>
                  <span className="tl-time" style={{ color: 'var(--text-faint)' }}>
                    {it.de}
                  </span>
                  <div className="appt appt--past" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'default' }}>
                    <Icon name="clock" size={16} />
                    <span className="appt__sub" style={{ margin: 0 }}>
                      Intervalo · {it.de}–{it.ate}
                    </span>
                  </div>
                </li>
              ) : it.tipo === 'bloqueio' ? (
                <li className="tl-row" key={`b-${it.id}`}>
                  <span className="tl-time" style={{ color: 'var(--text-faint)' }}>
                    {it.de}
                  </span>
                  <div className="appt appt--past" style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'default' }}>
                    <Icon name="close" size={16} />
                    <span className="appt__sub" style={{ margin: 0, flex: 1 }}>
                      Bloqueado · {it.de}–{it.ate}
                    </span>
                    <IconButton icon="trash" label="Remover bloqueio" bare onClick={() => removerBloqueio(it.id)} />
                  </div>
                </li>
              ) : (
                <ItemAgendamento key={it.ag.id} ag={it.ag} onOpen={() => setAberto(it.ag)} />
              ),
            )}
          </ol>
        )}

        {!diaFechado(dia, cfg) && !q.isPending && !q.isError && (
          <Button variant="ghost" size="sm" icon="clock" onClick={() => setBloquear(true)} style={{ alignSelf: 'center' }}>
            Bloquear um horário
          </Button>
        )}
      </section>

      {!precisaSetup && (
        <button className="fab" aria-label="Novo agendamento" onClick={() => ir('agendar', { dia })}>
          <Icon name="plus" size={24} stroke={2.2} />
        </button>
      )}

      <DetalheSheet ag={aberto} onClose={() => setAberto(null)} />
      <BloquearSheet open={bloquear} onClose={() => setBloquear(false)} dia={dia} />
    </main>
  )
}

function BloquearSheet({ open, onClose, dia }: { open: boolean; onClose: () => void; dia: string }) {
  const toast = useToast()
  const criar = useCriarBloqueio()
  const [de, setDe] = useState('12:00')
  const [ate, setAte] = useState('13:00')
  const invalido = de >= ate

  const salvar = async () => {
    try {
      await criar.mutateAsync({ data: dia, de, ate })
      toast({ tom: 'ok', msg: 'Horário bloqueado' })
      onClose()
    } catch (e) {
      toast({ tom: 'error', msg: (e as Error).message })
    }
  }

  return (
    <Sheet open={open} onClose={onClose} label="Bloquear horário">
      <h2 className="sheet__title">Bloquear horário</h2>
      <p className="muted" style={{ margin: '0 0 2px', fontSize: 13 }}>
        Esse período fica indisponível só em {fmtDataLonga(dia)}. Nenhum horário é oferecido nele.
      </p>
      <div className="grid-2">
        <label className="field">
          <span className="section-label">De</span>
          <span className="input-wrap">
            <input className="input tnum" type="time" step={900} value={de} onChange={(e) => setDe(e.target.value)} />
          </span>
        </label>
        <label className="field">
          <span className="section-label">Até</span>
          <span className={`input-wrap${invalido ? ' input-wrap--error' : ''}`}>
            <input className="input tnum" type="time" step={900} value={ate} onChange={(e) => setAte(e.target.value)} />
          </span>
        </label>
      </div>
      {invalido && <span className="field__error">O fim precisa ser depois do início.</span>}
      <Button size="lg" block disabled={invalido} loading={criar.isPending} onClick={salvar}>
        Bloquear
      </Button>
    </Sheet>
  )
}

function ItemAgendamento({ ag, onOpen }: { ag: Agendamento; onOpen: () => void }) {
  const st = statusDe(ag)
  const p = ag.procedimento
  return (
    <li className="tl-row">
      <span className={`tl-time${st.momento === 'agora' ? ' tl-time--now' : ''}`}>{horaDe(ag.inicio)}</span>
      <button className={`appt${st.momento === 'passado' ? ' appt--past' : ''}${st.momento === 'agora' ? ' appt--now' : ''}`} onClick={onOpen}>
        <span className="appt__top">
          <span className="appt__name">{ag.cliente.nome}</span>
          <Pill tom={st.tom}>{st.label}</Pill>
        </span>
        <span className="appt__sub">
          {p.nome} · {horaDe(ag.inicio)}–{horaDe(ag.fim)}
          {p.preco != null ? ` · ${fmtMoeda(p.preco)}` : ''}
        </span>
      </button>
    </li>
  )
}
