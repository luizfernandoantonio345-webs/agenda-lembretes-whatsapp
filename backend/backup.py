"""
Backup seguro do banco (funciona com o sistema rodando).

  python backup.py            # cria data/backups/agenda-AAAAMMDD-HHMM.db e mantém os 14 últimos

Agende no cron do servidor (todo dia às 3h), por exemplo:
  0 3 * * * cd /caminho/agenda && docker compose exec -T backend python backup.py
Depois copie a pasta dados/backups para outro lugar (Google Drive, outro servidor...).
"""
import sqlite3
from datetime import datetime

import config

MANTER = 14


def main():
    origem = config.DATA_DIR / "agenda.db"
    if not origem.exists():
        raise SystemExit("Banco ainda não existe.")
    pasta = config.DATA_DIR / "backups"
    pasta.mkdir(exist_ok=True)
    destino = pasta / f"agenda-{datetime.now():%Y%m%d-%H%M%S}.db"

    src, dst = sqlite3.connect(origem), sqlite3.connect(destino)
    with dst:
        src.backup(dst)  # cópia consistente, mesmo com escrita acontecendo
    src.close()
    dst.close()
    print(f"Backup criado: {destino}")

    antigos = sorted(pasta.glob("agenda-*.db"))[:-MANTER]
    for arq in antigos:
        arq.unlink()


if __name__ == "__main__":
    main()
