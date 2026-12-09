"""Limitador simples em memória contra tentativa de adivinhar senha."""
import threading
import time


class Limitador:
    def __init__(self, max_falhas: int = 8, janela_seg: int = 600):
        self.max = max_falhas
        self.janela = janela_seg
        self._falhas: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def _recentes(self, chave: str) -> list[float]:
        agora = time.time()
        lista = [t for t in self._falhas.get(chave, []) if agora - t < self.janela]
        self._falhas[chave] = lista
        return lista

    def bloqueado(self, chave: str) -> bool:
        with self._lock:
            return len(self._recentes(chave)) >= self.max

    def falha(self, chave: str):
        with self._lock:
            self._recentes(chave).append(time.time())

    def limpar(self, chave: str):
        with self._lock:
            self._falhas.pop(chave, None)

    def resetar_tudo(self):
        with self._lock:
            self._falhas.clear()


limitador_login = Limitador(max_falhas=8, janela_seg=600)
limitador_cadastro = Limitador(max_falhas=10, janela_seg=3600)
