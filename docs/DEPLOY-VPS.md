# Publicar para valer (VPS + Docker + WhatsApp real)

Guia completo, do zero, para colocar a agenda no ar **24h por dia** com o WhatsApp
funcionando de verdade. É aqui que o sistema deve rodar — não no PC da cliente,
porque os lembretes precisam sair mesmo com o computador dela desligado.

Ao final você terá: o app no seu domínio com HTTPS, a Evolution API (WhatsApp)
rodando protegida, e um teste real comprovando que a mensagem chega no celular.

---

## 0) O que você precisa antes de começar

- **Um VPS** (servidor na nuvem) Linux, Ubuntu 22.04/24.04, com disco persistente.
  Mínimo confortável: 2 vCPU / 4 GB RAM (a Evolution + Postgres + Redis pesam).
  Ex.: Hetzner, Contabo, DigitalOcean, Vultr.
- **Um domínio** apontando para o IP do VPS (registro **A**). Ex.: `agenda.seudominio.com.br`.
  HTTPS é obrigatório (senhas trafegam aqui) — o Caddy cuida do certificado sozinho.
- Acesso **SSH** ao VPS.

> Por quê domínio e não só IP? O Caddy só emite certificado HTTPS gratuito (Let's Encrypt)
> para um domínio. Sem HTTPS, as senhas da empresa e das clientes trafegariam abertas.

---

## 1) Preparar o VPS (uma vez)

Conecte por SSH e instale o Docker (jeito oficial do Ubuntu):

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME) stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo docker run --rm hello-world   # deve imprimir "Hello from Docker!"
```

Firewall: deixe aberto só o essencial.

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80,443/tcp
sudo ufw enable
```

> A Evolution (porta 8080) **nunca** é aberta no firewall: ela vive dentro da rede
> do Docker e só o backend fala com ela.

---

## 2) Pegar o código no servidor

```bash
git clone <URL-do-seu-repositorio> agenda-saas   # ou envie os arquivos via scp
cd agenda-saas
```

---

## 3) Configurar o backend (`backend/.env`)

```bash
cp backend/.env.exemplo backend/.env
nano backend/.env
```

Preencha assim (gere uma chave forte para a Evolution, ex.: `openssl rand -hex 24`):

```
MODO_ENVIO=evolution
EVOLUTION_URL=http://evolution:8080          # nome do serviço na rede do Docker
EVOLUTION_KEY=<a-chave-forte-que-voce-gerou> # a MESMA será usada pela Evolution
EVOLUTION_PREFIX=prod
PAUSA_ENVIO=3

CODIGO_CONVITE=<um-codigo-secreto>           # só quem tiver cria conta
EXPOR_DOCS=0
JWT_SECRET=                                   # vazio: o sistema gera e guarda em data/
```

> A `EVOLUTION_KEY` do `.env` **precisa ser idêntica** à `AUTHENTICATION_API_KEY`
> da Evolution. Com o compose abaixo, basta definir uma vez (veja o passo 5).

---

## 4) Montar o frontend

O Caddy serve os arquivos prontos de `frontend/dist`. Gere-os:

```bash
# Opção A: no próprio VPS (precisa de Node 20+)
sudo apt-get install -y nodejs npm
cd frontend && npm install && npm run build && cd ..

# Opção B: no seu PC (onde o Node já está) e suba só a pasta dist:
#   npm run build  →  envie frontend/dist/ para o VPS via scp
```

---

## 5) Apontar o domínio e subir tudo

No `Caddyfile`, troque a primeira linha `:80` pelo seu domínio:

```
agenda.seudominio.com.br {
    ...
}
```

Defina a chave da Evolution para o compose (a MESMA do `.env`) e suba os dois arquivos
juntos (backend + caddy + evolution + postgres + redis), no mesmo projeto:

```bash
export EVOLUTION_KEY=<a-mesma-chave-do-.env>
docker compose -f docker-compose.yml -f docker-compose.evolution.yml up -d --build
```

Confira se subiu:

```bash
docker compose -f docker-compose.yml -f docker-compose.evolution.yml ps
```

Abra `https://agenda.seudominio.com.br` — o app deve carregar com o cadeado (HTTPS).

---

## 6) Teste REAL do WhatsApp (faça ANTES de vender!)

Com um chip/número de teste em mãos:

```bash
docker compose -f docker-compose.yml -f docker-compose.evolution.yml \
  exec backend python tools/teste_whatsapp.py 31999991111
```

Isso cria uma instância de teste, gera `qr_teste.png`, você escaneia com o WhatsApp
do número de teste e ele manda uma mensagem para o número informado. **Chegou? A
integração está funcionando no seu servidor.**

Depois, no app (Conta → Conectar WhatsApp), cada empresa escaneia o **QR real** para
vincular o próprio número. A partir daí os lembretes saem sozinhos (confirmação 1 dia
antes, lembrete 1h antes).

---

## 7) Dia a dia

```bash
# atalho: defina uma vez por sessão
C="docker compose -f docker-compose.yml -f docker-compose.evolution.yml"

$C exec backend python admin.py listar              # todas as empresas
$C exec backend python admin.py desativar 3         # bloqueia (ex.: inadimplente)
$C exec backend python admin.py ativar 3
$C exec backend python admin.py senha email@cliente.com   # redefine senha
$C exec -T backend python backup.py                 # backup consistente
```

- Agende o backup no cron (ex.: todo dia às 3h) e copie `dados/backups/` para outro lugar.
- Os dados ficam em `dados/agenda.db` (backend) e nos volumes do Docker (Evolution).

---

## 8) Checklist antes de vender

- [ ] HTTPS ativo (cadeado) no domínio.
- [ ] `EXPOR_DOCS=0` e `CODIGO_CONVITE` definido no `.env`.
- [ ] Porta 8080 (Evolution) **não** aparece em `sudo ufw status`.
- [ ] Teste real do WhatsApp chegou no celular (passo 6).
- [ ] Backup diário agendado e sendo copiado para fora do servidor.
- [ ] No contrato: a Evolution API **não é oficial**; o WhatsApp pode bloquear um número
      (cada empresa usa o próprio; o risco é baixo para poucos lembretes a clientes que já
      conversam com a empresa, mas não é zero). Ver [README.md](../README.md) → "Limites".

---

## Observações

- **1 servidor, 1 processo:** o robô de lembretes vive dentro do backend, por isso o
  Docker usa 1 worker de propósito. Serve para dezenas de empresas. Acima disso,
  migre para PostgreSQL + fila (Celery).
- **Trocar para WhatsApp oficial** (Cloud API, paga por mensagem): só mudam
  `backend/evolution.py` e `backend/whatsapp.py`.
- **Atualizar a Evolution:** confira a última tag `v2` em doc.evolution-api.com e ajuste
  a `image:` em `docker-compose.evolution.yml`.
