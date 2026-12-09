import { Icon, type IconName } from './Icon'
import { ir, type Rota } from '../lib/nav'

const ITENS: { rota: Rota; label: string; icon: IconName }[] = [
  { rota: 'agenda', label: 'Agenda', icon: 'calendar' },
  { rota: 'clientes', label: 'Clientes', icon: 'users' },
  { rota: 'servicos', label: 'Serviços', icon: 'sparkle' },
  { rota: 'ajustes', label: 'Ajustes', icon: 'settings' },
]

export function BottomNav({ atual }: { atual: Rota }) {
  return (
    <nav className="nav" aria-label="Principal">
      <div className="nav__inner">
        {ITENS.map((i) => (
          <button key={i.rota} className="nav__item" aria-current={atual === i.rota ? 'page' : undefined} onClick={() => ir(i.rota)}>
            <span className="nav__pill">
              <Icon name={i.icon} stroke={atual === i.rota ? 2.2 : 1.8} />
            </span>
            {i.label}
          </button>
        ))}
      </div>
    </nav>
  )
}
