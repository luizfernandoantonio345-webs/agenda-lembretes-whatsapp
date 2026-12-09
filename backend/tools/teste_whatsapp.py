"""
TESTE REAL com a Evolution API (rode UMA vez antes de vender).

Cria uma instância de teste, mostra onde pegar o QR, espera você escanear
e manda uma mensagem para o SEU número. Prova que a integração funciona
de verdade no seu servidor Evolution.

  python tools/teste_whatsapp.py 31999991111

Precisa de EVOLUTION_URL e EVOLUTION_KEY no .env.
"""
import base64
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import evolution  # noqa: E402
from util import normalizar_telefone  # noqa: E402

NOME = "teste_agenda"


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    numero = normalizar_telefone(sys.argv[1])

    est = evolution.estado(NOME)
    qr = None
    if est == "inexistente":
        print("Criando instância de teste...")
        qr = evolution.criar_instancia(NOME)
    if est != "open":
        qr = qr or evolution.qr_code(NOME)
        if qr:
            arq = Path("qr_teste.png")
            arq.write_bytes(base64.b64decode(qr.split(",", 1)[1]))
            print(f"Abra o arquivo {arq.resolve()} e escaneie com o WhatsApp do número de teste")
            print("(WhatsApp > Aparelhos conectados > Conectar um aparelho).")
        for _ in range(60):
            time.sleep(3)
            if evolution.estado(NOME) == "open":
                break
        else:
            sys.exit("Tempo esgotado: o QR não foi escaneado.")

    print("Conectado! Enviando mensagem de teste...")
    evolution.enviar_texto(NOME, numero, "Teste do sistema de agenda: se você recebeu, está tudo certo ✅")
    print(f"Enviado para {numero}. Confira o celular.")


if __name__ == "__main__":
    main()
