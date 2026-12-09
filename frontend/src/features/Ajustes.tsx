import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api, sessao, type ConfigHorarios, type Intervalo, type Mensagens } from '../lib/api'
import { CONFIG_PADRAO } from '../lib/agenda'
import { fromMin, toMin } from '../lib/format'
import { setPrefs, usePrefs } from '../lib/prefs'
import { qk, useConfigHorarios, useSalvarConfig, useWhatsApp } from '../lib/queries'
import { Icon } from '../components/Icon'
import { ConfirmSheet, Sheet } from '../components/Sheet'
import { useToast } from '../components/Toast'
import { Button, IconButton, Pill, Skel } from '../components/ui'

type InstallEvt = Event & { prompt: () => Promise<void> }
let installEvt: InstallEvt | null = null
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  installEvt = e as InstallEvt
})

const EH_IOS = /iphone|ipad|ipod/i.test(navigator.userAgent)
const JA_INSTALADO =
  window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
  (navigator as unknown as { standalone?: boolean }).standalone === true

const DIAS_NOME = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
// Ordem de exibição no editor: segunda → domingo (índice 0 = domingo no getDay()).
const ORDEM_DIAS = [1, 2, 3, 4, 5, 6, 0]

export function Ajustes({ onSair }: { onSair: () => void }) {
  const s = sessao.get() ?? (__MOCK__ ? { empresa: 'Studio Aurora', email: 'demo@agenda.app' } : null)
  const prefs = usePrefs()
  const [conectando, setConectando] = useState(false)
  const wa = useWhatsApp(conectando)
  const [horarioAberto, setHorarioAberto] = useState(false)
  const [mensagensAberto, setMensagensAberto] = useState(false)
  const [confirmar, setConfirmar] = useState<'wa' | 'sair' | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [podeInstalar, setPodeInstalar] = useState(!!installEvt)
  const [iosAjuda, setIosAjuda] = useState(false)
  const qc = useQueryClient()
  const toast = useToast()

  // o navegador pode liberar a instalação depois que esta tela já abriu
  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      installEvt = e as InstallEvt
      setPodeInstalar(true)
    }
    const onInstalled = () => {
      installEvt = null
      setPodeInstalar(false)
    }
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  // fecha o QR sozinho assim que o WhatsApp conectar
  useEffect(() => {
    if (conectando && wa.data?.conectado) {
      setConectando(false)
      setQr(null)
      toast({ tom: 'ok', msg: 'WhatsApp conectado! Os lembretes já estão ativos.' })
      qc.invalidateQueries({ queryKey: qk.lembretes })
    }
  }, [conectando, wa.data?.conectado, toast, qc])

  const conectar = async () => {
    setConectando(true)
    try {
      const r = await api.whatsappConectar()
      if (r?.qr) setQr(r.qr.startsWith('data:') ? r.qr : `data:image/png;base64,${r.qr}`)
      qc.invalidateQueries({ queryKey: qk.whatsapp })
    } catch (e) {
      setConectando(false)
      toast({ tom: 'error', msg: (e as Error).message })
    }
  }

  const desconectar = async () => {
    try {
      await api.whatsappDesconectar()
      await qc.invalidateQueries({ queryKey: qk.whatsapp })
      toast({ msg: 'WhatsApp desconectado' })
    } catch (e) {
      toast({ tom: 'error', msg: (e as Error).message })
    }
    setConfirmar(null)
  }

  const cfg = useConfigHorarios().data ?? CONFIG_PADRAO
  const nAbertos = cfg.semana.filter((d) => d.aberto).length
  const resumoDias = nAbertos === 7 ? 'Todos os dias' : nAbertos ? `${nAbertos} dias/semana` : 'Fechado'
  const empresa = s?.empresa ?? 'Seu estúdio'

  return (
    <main className="screen">
      <h1 className="h1">Ajustes</h1>

      <section className="card" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span className="logo-mark" style={{ width: 44, height: 44, fontSize: 20, borderRadius: 14 }} aria-hidden="true">
          {empresa[0]?.toUpperCase() ?? 'A'}
        </span>
        <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <b style={{ fontSize: 15 }}>{empresa}</b>
          <span className="muted" style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {s?.email}
          </span>
        </span>
      </section>

      {/* WhatsApp */}
      <section className="card stack" style={{ gap: 14 }} aria-label="WhatsApp">
        <div className="row-between" style={{ alignItems: 'center' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="avatar avatar--3" style={{ borderRadius: 12, width: 36, height: 36 }} aria-hidden="true">
              <Icon name="whatsapp" size={18} />
            </span>
            <b style={{ fontSize: 14 }}>WhatsApp dos lembretes</b>
          </span>
          {wa.isPending ? (
            <Skel w={86} h={22} r={11} />
          ) : wa.data?.conectado ? (
            <Pill tom="ok" dot>
              Conectado
            </Pill>
          ) : (
            <Pill tom="danger" dot>
              Desconectado
            </Pill>
          )}
        </div>

        {wa.data?.conectado ? (
          <>
            <div className="card card--sunken" style={{ padding: '4px 16px' }}>
              <div className="kv">
                <dt>
                  <b style={{ color: 'var(--text)', fontSize: 14 }}>Confirmação</b>
                </dt>
                <dd className="muted" style={{ fontWeight: 500 }}>
                  1 dia antes
                </dd>
              </div>
              <div className="kv">
                <dt>
                  <b style={{ color: 'var(--text)', fontSize: 14 }}>Lembrete</b>
                </dt>
                <dd className="muted" style={{ fontWeight: 500 }}>
                  1 hora antes
                </dd>
              </div>
            </div>
            <div className="stack">
              <span className="section-label">Exemplo de mensagem</span>
              <div className="bubble">
                {`Oi, Ana! Passando para confirmar seu horário amanhã às 09:00 (Manutenção decorada) no ${empresa}.\nResponda 1 para confirmar ou 2 para remarcar.`}
              </div>
            </div>
          </>
        ) : (
          <>
            <p className="muted" style={{ margin: 0, fontSize: 13 }}>
              Conecte o WhatsApp do estúdio e as clientes passam a receber confirmação e lembrete automaticamente.
            </p>
            <Button block icon="whatsapp" onClick={conectar} loading={conectando && !qr}>
              Conectar WhatsApp
            </Button>
          </>
        )}
      </section>

      {/* Preferências */}
      <section className="card card--flush" aria-label="Preferências">
        <button className="list-row" onClick={() => setHorarioAberto(true)}>
          <Icon name="clock" />
          <span className="list-row__main">
            <span className="list-row__title" style={{ fontSize: 14 }}>
              Horário de atendimento
            </span>
            <span className="list-row__sub tnum">{resumoDias} · toque para editar</span>
          </span>
          <Icon name="chevronRight" size={18} />
        </button>
        <button className="list-row" onClick={() => setMensagensAberto(true)}>
          <Icon name="bell" />
          <span className="list-row__main">
            <span className="list-row__title" style={{ fontSize: 14 }}>
              Mensagens dos lembretes
            </span>
            <span className="list-row__sub">Escreva o texto que vai para as clientes</span>
          </span>
          <Icon name="chevronRight" size={18} />
        </button>
        <div className="list-row" style={{ flexWrap: 'wrap' }}>
          <Icon name="moon" />
          <span className="list-row__main">
            <span className="list-row__title" style={{ fontSize: 14 }}>
              Aparência
            </span>
          </span>
          <div className="seg" role="radiogroup" aria-label="Aparência" style={{ gridTemplateColumns: 'repeat(3, auto)' }}>
            {(['auto', 'light', 'dark'] as const).map((t) => (
              <button key={t} role="radio" aria-checked={prefs.tema === t} aria-selected={prefs.tema === t} className="seg__btn" style={{ padding: '0 10px', height: 32, fontSize: 13 }} onClick={() => setPrefs({ tema: t })}>
                {t === 'auto' ? 'Auto' : t === 'light' ? 'Claro' : 'Escuro'}
              </button>
            ))}
          </div>
        </div>
        {!JA_INSTALADO && podeInstalar && (
          <button
            className="list-row"
            onClick={async () => {
              await installEvt?.prompt()
              installEvt = null
              setPodeInstalar(false)
            }}
          >
            <Icon name="download" />
            <span className="list-row__main">
              <span className="list-row__title" style={{ fontSize: 14 }}>
                Instalar na tela inicial
              </span>
              <span className="list-row__sub">Abre como aplicativo, sem navegador</span>
            </span>
          </button>
        )}
        {!JA_INSTALADO && !podeInstalar && EH_IOS && (
          <button className="list-row" onClick={() => setIosAjuda(true)}>
            <Icon name="download" />
            <span className="list-row__main">
              <span className="list-row__title" style={{ fontSize: 14 }}>
                Instalar na tela inicial
              </span>
              <span className="list-row__sub">No iPhone: toque em Compartilhar → Adicionar à Tela de Início</span>
            </span>
            <Icon name="chevronRight" size={18} />
          </button>
        )}
      </section>

      <section className="card card--flush" aria-label="Conta">
        {wa.data?.conectado && (
          <button className="list-row" onClick={() => setConfirmar('wa')}>
            <Icon name="wifiOff" />
            <span className="list-row__main">
              <span className="list-row__title" style={{ fontSize: 14 }}>
                Desconectar WhatsApp
              </span>
            </span>
          </button>
        )}
        <button className="list-row" style={{ color: 'var(--danger)' }} onClick={() => setConfirmar('sair')}>
          <Icon name="logout" />
          <span className="list-row__title" style={{ fontSize: 14 }}>
            Sair da conta
          </span>
        </button>
      </section>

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

      {/* QR Code */}
      <Sheet open={!!qr} onClose={() => (setQr(null), setConectando(false))} label="Conectar WhatsApp">
        <h2 className="sheet__title">Escaneie com o WhatsApp</h2>
        <ol className="muted" style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.6 }}>
          <li>Abra o WhatsApp do estúdio no celular</li>
          <li>Toque em ⋮ › Dispositivos conectados › Conectar</li>
          <li>Aponte a câmera para o código abaixo</li>
        </ol>
        {qr && <img className="qr" src={qr} alt="QR Code para conectar o WhatsApp" />}
        <p className="muted" style={{ textAlign: 'center', fontSize: 12, margin: 0 }}>
          Aguardando leitura… esta tela fecha sozinha.
        </p>
      </Sheet>

      <HorarioSheet open={horarioAberto} onClose={() => setHorarioAberto(false)} />

      <MensagensSheet open={mensagensAberto} onClose={() => setMensagensAberto(false)} />

      <Sheet open={iosAjuda} onClose={() => setIosAjuda(false)} label="Instalar no iPhone">
        <h2 className="sheet__title">Instalar no iPhone</h2>
        <ol className="muted" style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.9 }}>
          <li>Abra este site no <b>Safari</b> (não funciona por outro navegador no iPhone).</li>
          <li>Toque no botão <b>Compartilhar</b> — o quadrado com uma seta pra cima, embaixo.</li>
          <li>Role e escolha <b>Adicionar à Tela de Início</b>.</li>
          <li>Toque em <b>Adicionar</b>. O ícone da Agenda aparece na tela do celular.</li>
        </ol>
      </Sheet>

      <ConfirmSheet
        open={confirmar === 'wa'}
        title="Desconectar WhatsApp?"
        text="As clientes deixam de receber confirmação e lembrete automáticos até você conectar de novo."
        confirmLabel="Desconectar"
        onConfirm={desconectar}
        onClose={() => setConfirmar(null)}
      />
      <ConfirmSheet open={confirmar === 'sair'} title="Sair da conta?" text="Você precisará entrar com e-mail e senha de novo." confirmLabel="Sair" onConfirm={onSair} onClose={() => setConfirmar(null)} />
    </main>
  )
}

type DiaCfg = ConfigHorarios['semana'][number]

/** Valida a config no cliente (mensagem amigável). O servidor valida de novo. */
function problemaConfig(cfg: ConfigHorarios): string | null {
  if (!Number.isInteger(cfg.passo) || cfg.passo < 5 || cfg.passo > 240)
    return 'O intervalo entre horários deve ser de 5 a 240 minutos.'
  for (const idx of ORDEM_DIAS) {
    const d = cfg.semana[idx]
    if (!d.aberto) continue
    if (toMin(d.abertura) >= toMin(d.fechamento)) return `${DIAS_NOME[idx]}: o horário de fechar precisa ser depois do de abrir.`
    const ivs = [...d.intervalos].sort((a, b) => toMin(a.de) - toMin(b.de))
    let anteriorFim = -1
    for (const it of ivs) {
      if (toMin(it.de) >= toMin(it.ate)) return `${DIAS_NOME[idx]}: um intervalo tem o fim antes do início.`
      if (toMin(it.de) < toMin(d.abertura) || toMin(it.ate) > toMin(d.fechamento))
        return `${DIAS_NOME[idx]}: um intervalo está fora do horário (${d.abertura}–${d.fechamento}).`
      if (toMin(it.de) < anteriorFim) return `${DIAS_NOME[idx]}: há intervalos sobrepostos.`
      anteriorFim = toMin(it.ate)
    }
  }
  return null
}

function HorarioSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast()
  const { data } = useConfigHorarios()
  const salvar = useSalvarConfig()
  const [draft, setDraft] = useState<ConfigHorarios | null>(null)

  useEffect(() => {
    if (open && data) setDraft(structuredClone(data))
  }, [open, data])

  const updateDia = (idx: number, fn: (d: DiaCfg) => DiaCfg) =>
    setDraft((c) => c && { ...c, semana: c.semana.map((d, i) => (i === idx ? fn(d) : d)) })

  const setIv = (idx: number, j: number, campo: keyof Intervalo, v: string) =>
    updateDia(idx, (d) => ({ ...d, intervalos: d.intervalos.map((it, k) => (k === j ? { ...it, [campo]: v } : it)) }))
  const rmIv = (idx: number, j: number) =>
    updateDia(idx, (d) => ({ ...d, intervalos: d.intervalos.filter((_, k) => k !== j) }))
  const addIv = (idx: number) =>
    updateDia(idx, (d) => ({
      ...d,
      intervalos: [...d.intervalos, { de: d.abertura, ate: fromMin(Math.min(toMin(d.fechamento), toMin(d.abertura) + 60)) }],
    }))

  const salvarTudo = async () => {
    if (!draft) return
    const erro = problemaConfig(draft)
    if (erro) {
      toast({ tom: 'error', msg: erro })
      return
    }
    try {
      await salvar.mutateAsync(draft)
      toast({ tom: 'ok', msg: 'Horários salvos! Já valem em todos os aparelhos.' })
      onClose()
    } catch (e) {
      toast({ tom: 'error', msg: (e as Error).message })
    }
  }

  return (
    <Sheet open={open} onClose={onClose} label="Editar horários">
      <h2 className="sheet__title">Editar horários</h2>
      <p className="muted" style={{ margin: '0 0 2px', fontSize: 13 }}>
        Você manda na sua agenda: defina os horários de cada dia e os intervalos (ex.: almoço). Vale em todos os aparelhos.
      </p>

      {!draft ? (
        <Skel h={320} />
      ) : (
        <>
          <div className="stack">
            <span className="section-label">Oferecer horários a cada</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="input-wrap" style={{ width: 96 }}>
                <input
                  className="input tnum"
                  type="number"
                  inputMode="numeric"
                  min={5}
                  max={240}
                  step={5}
                  value={draft.passo}
                  onChange={(e) => setDraft((c) => c && { ...c, passo: Math.trunc(Number(e.target.value)) })}
                  style={{ textAlign: 'center' }}
                  aria-label="Minutos entre cada horário"
                />
              </span>
              <span className="muted" style={{ fontSize: 13 }}>minutos entre cada horário (ex.: 20, 25, 45)</span>
            </div>
            <div className="slots" style={{ gridTemplateColumns: 'repeat(5, minmax(0, 1fr))' }}>
              {[15, 20, 30, 45, 60].map((m) => (
                <button key={m} className="slot" aria-pressed={draft.passo === m} onClick={() => setDraft((c) => c && { ...c, passo: m })}>
                  {m}
                </button>
              ))}
            </div>
          </div>

          {ORDEM_DIAS.map((idx) => {
            const d = draft.semana[idx]
            return (
              <div key={idx} className="card" style={{ padding: 12, gap: 8 }}>
                <div className="row-between">
                  <b style={{ fontSize: 14 }}>{DIAS_NOME[idx]}</b>
                  <button
                    className="seg__btn"
                    aria-pressed={d.aberto}
                    onClick={() => updateDia(idx, (x) => ({ ...x, aberto: !x.aberto }))}
                    style={{ padding: '0 12px', height: 32, fontSize: 13, background: d.aberto ? 'var(--brand-soft)' : 'transparent', color: d.aberto ? 'var(--brand)' : 'var(--text-faint)', fontWeight: 600 }}
                  >
                    {d.aberto ? 'Aberto' : 'Fechado'}
                  </button>
                </div>

                {d.aberto && (
                  <>
                    <div className="grid-2">
                      <label className="field">
                        <span className="section-label">Abre</span>
                        <span className="input-wrap">
                          <input className="input tnum" type="time" step={900} value={d.abertura} onChange={(e) => updateDia(idx, (x) => ({ ...x, abertura: e.target.value }))} />
                        </span>
                      </label>
                      <label className="field">
                        <span className="section-label">Fecha</span>
                        <span className="input-wrap">
                          <input className="input tnum" type="time" step={900} value={d.fechamento} onChange={(e) => updateDia(idx, (x) => ({ ...x, fechamento: e.target.value }))} />
                        </span>
                      </label>
                    </div>

                    <div className="stack" style={{ gap: 6 }}>
                      <span className="section-label">Intervalos bloqueados</span>
                      {d.intervalos.map((it, j) => (
                        <div key={j} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <input className="input tnum" type="time" step={900} value={it.de} onChange={(e) => setIv(idx, j, 'de', e.target.value)} style={{ flex: 1 }} />
                          <span className="muted">–</span>
                          <input className="input tnum" type="time" step={900} value={it.ate} onChange={(e) => setIv(idx, j, 'ate', e.target.value)} style={{ flex: 1 }} />
                          <IconButton icon="trash" label="Remover intervalo" bare onClick={() => rmIv(idx, j)} />
                        </div>
                      ))}
                      <Button variant="ghost" size="sm" icon="plus" onClick={() => addIv(idx)}>
                        Adicionar intervalo
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )
          })}

          <Button size="lg" block loading={salvar.isPending} onClick={salvarTudo} style={{ marginTop: 4 }}>
            Salvar horários
          </Button>
        </>
      )}
    </Sheet>
  )
}

function MensagensSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast()
  const [dados, setDados] = useState<Mensagens | null>(null)
  const [conf, setConf] = useState('')
  const [lem, setLem] = useState('')
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (!open) return
    setDados(null)
    api
      .mensagens()
      .then((m) => {
        setDados(m)
        setConf(m.confirmacao)
        setLem(m.lembrete)
      })
      .catch((e) => toast({ tom: 'error', msg: (e as Error).message }))
  }, [open, toast])

  const salvar = async () => {
    setSalvando(true)
    try {
      await api.salvarMensagens({ confirmacao: conf, lembrete: lem })
      toast({ tom: 'ok', msg: 'Mensagens salvas! As clientes já recebem assim.' })
      onClose()
    } catch (e) {
      toast({ tom: 'error', msg: (e as Error).message })
    } finally {
      setSalvando(false)
    }
  }

  const taStyle = { height: 'auto', minHeight: 96, resize: 'vertical' as const, padding: '10px 14px', lineHeight: 1.5 }

  return (
    <Sheet open={open} onClose={onClose} label="Mensagens dos lembretes">
      <h2 className="sheet__title">Mensagens dos lembretes</h2>
      <p className="muted" style={{ margin: '0 0 2px', fontSize: 13 }}>
        Escreva do seu jeito. Os atalhos abaixo viram o nome real na hora de enviar.
      </p>
      <div className="bubble" style={{ fontSize: 12.5, lineHeight: 1.9 }}>
        <b>{'{cliente}'}</b> nome da cliente · <b>{'{empresa}'}</b> seu estúdio · <b>{'{servico}'}</b> procedimento ·{' '}
        <b>{'{data}'}</b> dia · <b>{'{hora}'}</b> horário
      </div>

      {!dados ? (
        <Skel h={220} />
      ) : (
        <>
          <label className="field">
            <span className="section-label">Confirmação — enviada 1 dia antes</span>
            <textarea className="input" style={taStyle} value={conf} maxLength={1000} onChange={(e) => setConf(e.target.value)} />
          </label>
          {conf.trim() !== dados.confirmacao_padrao && (
            <Button variant="ghost" size="sm" icon="redo" onClick={() => setConf(dados.confirmacao_padrao)}>
              Usar texto padrão
            </Button>
          )}

          <label className="field" style={{ marginTop: 6 }}>
            <span className="section-label">Lembrete — enviado 1 hora antes</span>
            <textarea className="input" style={taStyle} value={lem} maxLength={1000} onChange={(e) => setLem(e.target.value)} />
          </label>
          {lem.trim() !== dados.lembrete_padrao && (
            <Button variant="ghost" size="sm" icon="redo" onClick={() => setLem(dados.lembrete_padrao)}>
              Usar texto padrão
            </Button>
          )}

          <Button size="lg" block loading={salvando} disabled={!conf.trim() || !lem.trim()} onClick={salvar} style={{ marginTop: 8 }}>
            Salvar mensagens
          </Button>
        </>
      )}
    </Sheet>
  )
}
