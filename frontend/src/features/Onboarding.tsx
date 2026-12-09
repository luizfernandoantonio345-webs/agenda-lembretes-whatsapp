import { ir, type Rota } from '../lib/nav'
import { useClientes, useProcedimentos, useWhatsApp } from '../lib/queries'
import { Icon } from '../components/Icon'

/** Checklist de primeiro uso — substitui o antigo aviso "Falta cadastrar". */
export function Onboarding() {
  const wa = useWhatsApp()
  const procs = useProcedimentos()
  const clientes = useClientes()

  const passos: { titulo: string; sub: string; feito: boolean; rota: Rota }[] = [
    { titulo: 'Cadastrar seus serviços', sub: 'Nome, duração e preço', feito: !!procs.data?.length, rota: 'servicos' },
    { titulo: 'Adicionar clientes', sub: 'Nome e WhatsApp', feito: !!clientes.data?.length, rota: 'clientes' },
    { titulo: 'Conectar WhatsApp', sub: 'Para os lembretes saírem sozinhos', feito: !!wa.data?.conectado, rota: 'ajustes' },
  ]
  const feitos = passos.filter((p) => p.feito).length
  const atual = passos.find((p) => !p.feito)

  return (
    <section className="card stack" aria-label="Configuração inicial" style={{ gap: 14 }}>
      <div className="row-between">
        <span className="h2">Vamos deixar sua agenda pronta</span>
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--brand)' }} className="tnum">
          {feitos}/{passos.length}
        </span>
      </div>
      <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={passos.length} aria-valuenow={feitos}>
        <div className="progress__bar" style={{ width: `${(feitos / passos.length) * 100}%` }} />
      </div>
      <div>
        {passos.map((p, i) => (
          <button
            key={p.titulo}
            className={`step${p.feito ? ' step--done' : p === atual ? ' step--current' : ''}`}
            onClick={() => ir(p.rota)}
            disabled={p.feito}
          >
            <span className="step__n">{p.feito ? <Icon name="check" size={16} stroke={2.6} /> : i + 1}</span>
            <span style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <span className="step__title">{p.titulo}</span>
              <span className="muted" style={{ fontSize: 12 }}>
                {p.sub}
              </span>
            </span>
            {!p.feito && <Icon name="chevronRight" size={18} />}
          </button>
        ))}
      </div>
      {atual && (
        <button className="btn btn--primary btn--block" onClick={() => ir(atual.rota)}>
          Continuar: {atual.titulo.toLowerCase()}
        </button>
      )}
    </section>
  )
}
