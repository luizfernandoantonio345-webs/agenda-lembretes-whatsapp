import { useState } from 'react'
import type { Agendamento } from '../lib/api'
import { statusDe } from '../lib/agenda'
import { addDays, diaDe, fmtDataCurta, fmtDuracao, fmtMoeda, fromMin, horaDe, linkWhatsApp, mascaraTelefone, primeiroNome, toMin, vibrar } from '../lib/format'
import { ir } from '../lib/nav'
import { useCancelarComDesfazer, useWhatsApp } from '../lib/queries'
import { Icon } from '../components/Icon'
import { ConfirmSheet, Sheet } from '../components/Sheet'
import { useToast } from '../components/Toast'
import { Avatar, Button, Pill } from '../components/ui'

export function DetalheSheet({ ag, onClose }: { ag: Agendamento | null; onClose: () => void }) {
  const [confirmar, setConfirmar] = useState(false)
  const cancelar = useCancelarComDesfazer()
  const toast = useToast()
  const wa = useWhatsApp()

  if (!ag) return null
  const st = statusDe(ag)
  const dia = diaDe(ag.inicio)
  const ini = horaDe(ag.inicio)
  const futuro = st.momento === 'futuro'

  // Lembretes automáticos do backend: confirmação 1 dia antes + lembrete 1h antes
  const lembretes = [
    { label: 'Confirmação', quando: `${fmtDataCurta(addDays(dia, -1))} às ${ini}`, em: `${addDays(dia, -1)}T${ini}` },
    { label: 'Lembrete 1h antes', quando: `${fmtDataCurta(dia)} às ${fromMin(Math.max(0, toMin(ini) - 60))}`, em: `${dia}T${fromMin(Math.max(0, toMin(ini) - 60))}` },
  ]
  const agoraIso = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)

  const fazerCancelamento = () => {
    setConfirmar(false)
    onClose()
    vibrar([10, 40, 10])
    const desfazer = cancelar(ag, (m) => toast({ msg: m, tom: 'error' }))
    toast({ msg: `Horário de ${primeiroNome(ag.cliente.nome)} cancelado`, acao: { label: 'Desfazer', onClick: desfazer } })
  }

  const msgWa = `Oi, ${primeiroNome(ag.cliente.nome)}! Tudo bem? Sobre seu horário de ${fmtDataCurta(dia)} às ${ini} (${ag.procedimento.nome})...`

  return (
    <>
      <Sheet open={!!ag && !confirmar} onClose={onClose} label={`Horário de ${ag.cliente.nome}`}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Avatar nome={ag.cliente.nome} seed={ag.cliente.id} size="lg" />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 className="sheet__title">{ag.cliente.nome}</h2>
            <span className="muted" style={{ fontSize: 13 }}>
              {mascaraTelefone(ag.cliente.telefone)}
            </span>
          </div>
          <Pill tom={st.tom}>{st.label}</Pill>
        </div>

        <dl className="card card--sunken" style={{ margin: 0, padding: '4px 16px' }}>
          <div className="kv">
            <dt>Serviço</dt>
            <dd>{ag.procedimento.nome}</dd>
          </div>
          <div className="kv">
            <dt>Quando</dt>
            <dd className="tnum">
              {fmtDataCurta(dia)} · {ini}–{horaDe(ag.fim)}
            </dd>
          </div>
          <div className="kv">
            <dt>Duração</dt>
            <dd>{fmtDuracao(ag.procedimento.duracao_min)}</dd>
          </div>
          {ag.procedimento.preco != null && (
            <div className="kv">
              <dt>Valor</dt>
              <dd>{fmtMoeda(ag.procedimento.preco)}</dd>
            </div>
          )}
        </dl>

        {st.tom !== 'danger' && (
          <div className="stack">
            <span className="section-label">Lembretes no WhatsApp</span>
            {lembretes.map((l) => {
              const enviado = l.em <= agoraIso
              const ok = enviado && wa.data?.conectado !== false
              return (
                <div className="tl-ev" key={l.label}>
                  <span className="tl-ev__icon" style={{ background: ok ? 'var(--ok-soft)' : 'var(--surface-sunken)', color: ok ? 'var(--ok)' : 'var(--text-muted)' }}>
                    <Icon name={ok ? 'check' : 'clock'} size={12} stroke={3} />
                  </span>
                  <span style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontSize: 13, fontWeight: 600 }}>
                      {l.label} {ok ? 'enviado' : enviado ? 'não enviado' : 'programado'}
                    </span>
                    <span className="muted" style={{ fontSize: 12 }}>
                      {l.quando}
                    </span>
                  </span>
                </div>
              )
            })}
          </div>
        )}

        <div className="grid-2">
          <a className="btn btn--secondary" href={linkWhatsApp(ag.cliente.telefone, msgWa)} target="_blank" rel="noreferrer">
            <Icon name="whatsapp" size={18} /> Conversar
          </a>
          <Button
            variant="secondary"
            icon="redo"
            disabled={!futuro}
            onClick={() => {
              onClose()
              ir('agendar', { clienteId: ag.cliente.id, dia, remarcar: ag })
            }}
          >
            Remarcar
          </Button>
        </div>
        {futuro && (
          <Button variant="danger" block onClick={() => setConfirmar(true)}>
            Cancelar horário
          </Button>
        )}
      </Sheet>

      <ConfirmSheet
        open={confirmar}
        title="Cancelar este horário?"
        text={`${ag.cliente.nome} · ${fmtDataCurta(dia)} às ${ini}. O horário fica livre na agenda.`}
        confirmLabel="Sim, cancelar"
        onConfirm={fazerCancelamento}
        onClose={() => setConfirmar(false)}
      />
    </>
  )
}
