from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker, declarative_base

import config

engine = create_engine(
    f"sqlite:///{config.DATA_DIR / 'agenda.db'}",
    connect_args={"check_same_thread": False},
)


@event.listens_for(engine, "connect")
def _pragmas(conexao, _):
    cur = conexao.cursor()
    cur.execute("PRAGMA foreign_keys=ON")   # o banco passa a impor as chaves estrangeiras
    cur.execute("PRAGMA journal_mode=WAL")  # leitura e escrita não se bloqueiam
    cur.execute("PRAGMA busy_timeout=5000")
    cur.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False)
Base = declarative_base()


# Dependência: abre uma sessão por requisição e fecha no final
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
