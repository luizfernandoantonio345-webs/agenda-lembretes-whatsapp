from contextlib import asynccontextmanager

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

import config
import models
import routes_auth
import routes_dados
import routes_webhook
import routes_whatsapp
from database import engine
from lembretes import job_enviar_lembretes

models.Base.metadata.create_all(bind=engine)


def _migrar():
    """Migrações idempotentes p/ bancos antigos (SQLite não adiciona colunas novas
    sozinho em tabelas que já existem)."""
    with engine.begin() as con:
        cols = [r[1] for r in con.exec_driver_sql("PRAGMA table_info(empresas)").fetchall()]
        if "horarios" not in cols:
            con.exec_driver_sql("ALTER TABLE empresas ADD COLUMN horarios TEXT")


_migrar()


# Liga o robô junto com a API e desliga quando ela para
@asynccontextmanager
async def lifespan(app: FastAPI):
    config.validar()
    sched = BackgroundScheduler(timezone="America/Sao_Paulo")
    # max_instances=1: nunca roda dois ciclos ao mesmo tempo
    sched.add_job(job_enviar_lembretes, "interval", minutes=1, max_instances=1, coalesce=True)
    sched.start()
    yield
    sched.shutdown(wait=False)


app = FastAPI(
    title="Agenda",
    lifespan=lifespan,
    docs_url="/docs" if config.EXPOR_DOCS else None,
    redoc_url=None,
    openapi_url="/openapi.json" if config.EXPOR_DOCS else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(routes_auth.router)
app.include_router(routes_dados.router)
app.include_router(routes_whatsapp.router)
app.include_router(routes_webhook.router)


@app.get("/health")
def health():
    return {"ok": True}
