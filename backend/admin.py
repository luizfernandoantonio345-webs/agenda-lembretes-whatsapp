"""
Painel de linha de comando para VOCÊ (dono do sistema) gerenciar clientes.

  python admin.py listar
  python admin.py desativar 3     # bloqueia a empresa (ex.: não pagou). Vale na hora.
  python admin.py ativar 3
  python admin.py senha cliente@email.com   # redefine a senha de um usuário

No Docker:  docker compose exec backend python admin.py listar
"""
import getpass
import sys

import models
from database import SessionLocal, engine
from security import hash_senha

models.Base.metadata.create_all(bind=engine)


def listar(db):
    print(f"{'ID':<4} {'EMPRESA':<28} {'E-MAIL':<30} {'ATIVA':<6} {'WHATSAPP':<10} AGEND.")
    for e in db.query(models.Empresa).order_by(models.Empresa.id):
        usuario = db.query(models.Usuario).filter_by(empresa_id=e.id).first()
        n = db.query(models.Agendamento).filter_by(empresa_id=e.id).count()
        zap = "sim" if e.whatsapp_instancia else "não"
        print(f"{e.id:<4} {e.nome[:27]:<28} {(usuario.email if usuario else '-')[:29]:<30} "
              f"{'sim' if e.ativa else 'NÃO':<6} {zap:<10} {n}")


def definir_ativa(db, empresa_id: int, ativa: bool):
    e = db.get(models.Empresa, empresa_id)
    if not e:
        sys.exit(f"Empresa {empresa_id} não existe.")
    e.ativa = ativa
    db.commit()
    print(f"Empresa {e.id} ({e.nome}) agora está {'ATIVA' if ativa else 'DESATIVADA'}.")


def redefinir_senha(db, email: str):
    u = db.query(models.Usuario).filter_by(email=email.strip().lower()).first()
    if not u:
        sys.exit("Usuário não encontrado.")
    nova = getpass.getpass("Nova senha (mín. 8 caracteres): ")
    if len(nova) < 8 or len(nova.encode()) > 72:
        sys.exit("Senha inválida (8 a 72 caracteres).")
    u.senha_hash = hash_senha(nova)
    db.commit()
    print("Senha alterada.")


def main():
    args = sys.argv[1:]
    db = SessionLocal()
    try:
        if args[:1] == ["listar"]:
            listar(db)
        elif args[:1] == ["ativar"] and len(args) == 2:
            definir_ativa(db, int(args[1]), True)
        elif args[:1] == ["desativar"] and len(args) == 2:
            definir_ativa(db, int(args[1]), False)
        elif args[:1] == ["senha"] and len(args) == 2:
            redefinir_senha(db, args[1])
        else:
            print(__doc__)
    finally:
        db.close()


if __name__ == "__main__":
    main()
