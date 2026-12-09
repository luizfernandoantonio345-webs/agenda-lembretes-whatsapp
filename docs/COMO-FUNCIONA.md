# Como o sistema funciona (guia para ler)

## 1. O que é
Uma agenda de atendimentos para profissionais autônomas (ex.: manicure). A profissional
cadastra seus procedimentos (com duração) e clientes, marca os horários, e o sistema
**avisa a cliente sozinho pelo WhatsApp**: confirmação 1 dia antes e lembrete 1 hora antes.

O pedido original da primeira cliente: "simples; colocar o tempo de cada procedimento e o
procedimento de cada cliente no agendamento; que o aplicativo mande a confirmação sozinho".

## 2. O caminho de uso
1. A profissional entra (login).
2. **Cadastros:** procedimentos (nome + minutos) e clientes (nome + WhatsApp).
3. **Agendar:** escolhe cliente, procedimento, data e hora. O sistema calcula o horário de
   término pela duração e **recusa** se bater com outro atendimento.
4. **Conta → Conectar WhatsApp:** escaneia o QR code com o número do negócio.
5. Pronto: o robô cuida dos avisos. Ela só olha a **Agenda** do dia.

## 3. Mapa dos arquivos
```
agenda-saas/
├── iniciar.bat              duplo clique: instala (1ª vez) e abre tudo no Windows
├── docker-compose.yml       sobe backend + Caddy (servidor de produção)
├── Caddyfile                site + HTTPS + repasse de /api para o backend
├── backend/                 (Python / FastAPI)
│   ├── main.py              liga a API e o robô que roda a cada 1 minuto
│   ├── config.py            lê o .env (modo de envio, convite, segredo do login)
│   ├── database.py          conexão com o banco SQLite
│   ├── models.py            as tabelas e as travas de isolamento entre empresas
│   ├── schemas.py           validação do que entra e sai (ex.: telefone, senha)
│   ├── security.py          senha (bcrypt) e token de login (JWT)
│   ├── ratelimit.py         bloqueia tentativas demais de senha
│   ├── routes_auth.py       cadastro, login
│   ├── routes_dados.py      clientes, procedimentos, agendamentos, lembretes
│   ├── routes_whatsapp.py   conectar / status / desconectar o WhatsApp da empresa
│   ├── lembretes.py         O ROBÔ: decide quem recebe o quê e quando
│   ├── whatsapp.py          escolhe a instância certa e envia
│   ├── evolution.py         fala HTTP com a Evolution API (WhatsApp)
│   ├── util.py              fuso de São Paulo, validação de telefone
│   ├── admin.py             comandos do DONO: listar, bloquear, redefinir senha
│   ├── backup.py            backup do banco
│   ├── tools/teste_whatsapp.py   teste real do WhatsApp (1 vez, antes de vender)
│   └── tests/               47 testes automáticos
└── frontend/src/            (React)
    ├── App.jsx              abas e controle de sessão
    ├── Login.jsx            entrar / criar conta
    ├── Agenda.jsx           agenda do dia + avisos de lembrete
    ├── NovoAgendamento.jsx  tela de agendar
    ├── Cadastros.jsx        clientes e procedimentos
    ├── Conta.jsx            conexão do WhatsApp (QR) e sair
    └── api.js               todas as chamadas ao backend
```

## 4. Por dentro

### Login
Ao entrar, o servidor devolve um **token** (vale 30 dias) que o navegador guarda e envia em
toda requisição. A empresa da pessoa é descoberta **no servidor**, a partir do token.

### Isolamento entre empresas (base do multi-SaaS)
- Toda tabela de dados tem `empresa_id`; toda consulta filtra por ele.
- O ID de uma empresa nunca vem de dados enviados pelo usuário.
- Pedir algo de outra empresa responde 404.
- O banco recusa misturar: agendamento só aceita cliente/procedimento da mesma empresa.

### Agendamento
`fim = início + duração do procedimento`. Conflito = existe outro atendimento que começa
antes do meu fim **e** termina depois do meu início. Atendimento colado (um termina quando
o outro começa) é permitido.

### Lembretes (o robô)
A cada minuto, para cada empresa ativa com WhatsApp conectado:
- Falta **até 1 hora** → lembrete de 1 hora.
- Faltam **entre 1 hora e 24 horas** → confirmação de 1 dia, **só entre 8h e 20h**.
- Marcou como enviado **antes** de enviar (impede duplicar). Falha clara → tenta de novo.
  Resposta incerta (timeout) → **não** reenvia.
- Agendamento criado em cima da hora recebe só o lembrete de 1 hora.

### WhatsApp
- Cada empresa tem **sua instância** na Evolution API, criada ao clicar em *Conectar* e
  ligada ao número dela por QR code.
- **Modo simulado** (`MODO_ENVIO=simulado`): nada sai; a mensagem é impressa no terminal.
- **Sem WhatsApp conectado:** o app mostra "Lembretes para enviar" com botão que abre o
  WhatsApp da profissional com a mensagem pronta (link `wa.me`).

## 5. Banco de dados (SQLite)
| Tabela | Guarda |
|---|---|
| `empresas` | nome, ativa (bloqueio), instância do WhatsApp |
| `usuarios` | e-mail, senha criptografada, empresa |
| `clientes` | nome, telefone (sempre no formato 55DDNNNNNNNNN) |
| `procedimentos` | nome, duração em minutos |
| `agendamentos` | cliente, procedimento, início, fim, se cada lembrete já foi enviado |

## 6. Rotas da API (resumo)
`/auth/cadastro` · `/auth/login` · `/clientes` · `/procedimentos` · `/agendamentos` ·
`/lembretes` · `/whatsapp/conectar|status|desconectar` · `/health`

## 7. O que ainda NÃO existe
- A cliente **não consegue responder/confirmar dentro do sistema** (só por conversa no WhatsApp).
- Não há reagendamento (cancela e marca de novo), nem visão semanal.
- Não há página pública da profissional (foto, apresentação).
- Não há cobrança/mensalidade automática, nem tela de administração (só `admin.py`).
- Uma única instalação, um único processo (serve dezenas de empresas; depois disso, PostgreSQL + fila).
