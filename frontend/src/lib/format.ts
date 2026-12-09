// Datas são tratadas como "data local" (o backend usa YYYY-MM-DDTHH:MM:SS sem fuso).
// Nunca usamos new Date(iso) para horário: evita o clássico bug de -3h do UTC.

export const pad = (n: number) => String(n).padStart(2, '0')

export const toISODate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export const fromISODate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export const addDays = (s: string, n: number) => {
  const d = fromISODate(s)
  d.setDate(d.getDate() + n)
  return toISODate(d)
}

/** segunda-feira da semana de `s` */
export const startOfWeek = (s: string) => {
  const wd = fromISODate(s).getDay() // 0 = dom
  return addDays(s, wd === 0 ? -6 : 1 - wd)
}

export const hoje = () => toISODate(new Date())
export const agoraHHMM = () => {
  const d = new Date()
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export const horaDe = (iso: string) => iso.slice(11, 16)
export const diaDe = (iso: string) => iso.slice(0, 10)

export const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}
export const fromMin = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`

export const fmtDuracao = (min: number) => {
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const r = min % 60
  return r ? `${h}h${pad(r)}` : `${h}h`
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })
export const fmtMoeda = (v: number) => brl.format(v).replace(/ /g, ' ')

const WD_CURTO = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const WD_LONGO = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

export const diaSemanaCurto = (s: string) => WD_CURTO[fromISODate(s).getDay()]
export const diaNumero = (s: string) => fromISODate(s).getDate()
export const mesNome = (s: string) => MES[fromISODate(s).getMonth()]

/** "Segunda, 2 de novembro" */
export const fmtDataLonga = (s: string) => {
  const d = fromISODate(s)
  return `${WD_LONGO[d.getDay()]}, ${d.getDate()} de ${MES[d.getMonth()]}`
}
/** "Seg, 2 nov" */
export const fmtDataCurta = (s: string) => {
  const d = fromISODate(s)
  const wd = WD_CURTO[d.getDay()]
  return `${wd[0].toUpperCase()}${wd.slice(1)}, ${d.getDate()} ${MES[d.getMonth()].slice(0, 3)}`
}
/** "hoje", "amanhã", "ontem" ou data curta */
export const fmtDataRelativa = (s: string) => {
  const h = hoje()
  if (s === h) return 'hoje'
  if (s === addDays(h, 1)) return 'amanhã'
  if (s === addDays(h, -1)) return 'ontem'
  return fmtDataCurta(s)
}

export const saudacao = () => {
  const h = new Date().getHours()
  if (h < 12) return 'Bom dia'
  if (h < 18) return 'Boa tarde'
  return 'Boa noite'
}

// ---------- telefone ----------
export const soDigitos = (s: string) => s.replace(/\D/g, '')

/** (31) 98765-4321 — aceita colar com +55 */
export const mascaraTelefone = (raw: string) => {
  let d = soDigitos(raw)
  if (d.startsWith('55') && d.length > 11) d = d.slice(2)
  d = d.slice(0, 11)
  if (d.length <= 2) return d.length ? `(${d}` : ''
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}
export const telefoneValido = (s: string) => {
  const d = soDigitos(s)
  return d.length === 11 && d[2] === '9'
}
export const linkWhatsApp = (tel: string, texto?: string) => {
  let d = soDigitos(tel)
  if (!d.startsWith('55')) d = `55${d}`
  return `https://wa.me/${d}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`
}

// ---------- pessoas ----------
export const iniciais = (nome: string) => {
  const p = nome.trim().split(/\s+/).filter(Boolean)
  if (!p.length) return '?'
  return ((p[0][0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase()
}
export const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? nome

/** cor estável por pessoa (0–3) */
export const tomAvatar = (seed: string | number) => {
  const s = String(seed)
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
  return h % 4
}

/** busca sem acento e sem caixa */
export const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export const vibrar = (ms: number | number[] = 10) => {
  try {
    navigator.vibrate?.(ms)
  } catch {
    /* sem suporte */
  }
}
