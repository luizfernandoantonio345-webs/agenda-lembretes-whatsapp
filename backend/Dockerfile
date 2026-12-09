FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
ENV TZ=America/Sao_Paulo
ENV DATA_DIR=/app/data
# 1 worker só (obrigatório: o robô de lembretes vive neste processo).
# --proxy-headers: enxerga o IP real do usuário atrás do Caddy (limite de tentativas de login)
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips=*"]
