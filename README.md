# Agenda com lembretes automáticos no WhatsApp

Sistema de agendamento **multiempresa** para prestadores de serviço (salões, clínicas, estúdios). Cada empresa cria a própria conta, cadastra procedimentos e clientes, agenda sem conflito de horário e conecta o próprio WhatsApp por QR Code. O sistema envia sozinho a **confirmação 1 dia antes** e o **lembrete 1 hora antes** do horário.

Em produção com a primeira cliente.

**Stack:** Python · FastAPI · SQLAlchemy · SQLite · APScheduler · React + TypeScript + Vite (PWA) · Evolution API (WhatsApp) · Docker · Caddy · Pytest

## Destaques de engenharia

- **Isolamento entre empresas em três camadas**: toda tabela tem `empresa_id`; a empresa vem do token, nunca do corpo da requisição; e o banco recusa misturar dados com **chave estrangeira composta** (agendamento só aceita cliente e procedimento da mesma empresa).
- **Sem mensagem duplicada**: o lembrete é *reservado* no banco com operação atômica antes do envio. Dois ciclos do agendador, ou um envio manual junto com o automático, nunca mandam duas vezes.
- **Falha segura no envio**: em timeout (não dá para saber se a mensagem saiu) o sistema não reenvia; em falha clara (erro 500, WhatsApp fora) tenta de novo no minuto seguinte.
- **Uma empresa não derruba as outras**: cada empresa é processada isoladamente no ciclo de lembretes, e cada uma usa a própria instância de WhatsApp.
- **Segurança**: senhas com bcrypt, JWT, rate limit no login com resposta genérica, cadastro por código de convite, webhook protegido por segredo na URL.
- **Regras de negócio**: detecção de conflito de horário, bloqueios de agenda, confirmação só entre 8h e 20h, pausa entre mensagens para reduzir risco de bloqueio do número.
- **67 testes automatizados** (pytest), incluindo testes de isolamento entre empresas. Para validar a suíte, sabotei o código de propósito (tirar um filtro, usar a instância errada, desligar a trava de duplicidade) e os testes pegaram todas as sabotagens.

## Como rodar

**Backend** (modo teste: as mensagens aparecem no terminal em vez de ir para o WhatsApp)

```bash
cd backend
python -m venv venv
source venv/bin/activate          # Windows: venv\Scripts\activate
pip install -r requirements-dev.txt
pytest                            # roda a suíte de testes
uvicorn main:app --reload
```

**Frontend**

```bash
cd frontend
npm install
npm run dev
```

Abra http://localhost:5173, crie uma conta e vá em **Conta → Conectar WhatsApp**. No modo teste a conexão é simulada e os lembretes aparecem no terminal do backend.

## Produção

Deploy com Docker Compose: backend, frontend estático servido pelo Caddy (HTTPS automático) e Evolution API na mesma rede interna, sem porta exposta para a internet. Passo a passo em [`docs/DEPLOY-VPS.md`](docs/DEPLOY-VPS.md); arquitetura e fluxo em [`docs/COMO-FUNCIONA.md`](docs/COMO-FUNCIONA.md).

## Limites conhecidos

- A Evolution API não é oficial, então o WhatsApp pode bloquear um número. Como cada empresa usa o próprio número, um bloqueio afeta só aquela empresa. Para escalar, a troca pela WhatsApp Cloud API (oficial) fica isolada em `backend/evolution.py` e `backend/whatsapp.py`.
- O agendador roda dentro do backend (1 processo), o que atende dezenas de empresas. Acima disso, o caminho é PostgreSQL + fila (Celery).
- LGPD: nome e telefone de clientes são dados pessoais. Por isso o sistema exige HTTPS, faz backup consistente e permite desativar uma empresa na hora.
