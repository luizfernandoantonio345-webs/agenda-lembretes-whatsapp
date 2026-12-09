#!/usr/bin/env bash
# ============================================================
#  Blindagem do VPS contra o travamento que derrubou a producao.
#  Rodar NO SERVIDOR:
#     cd /root/agenda-saas && bash hardening.sh
#  Idempotente: pode rodar quantas vezes precisar.
# ============================================================
set -uo pipefail
cd /root/agenda-saas

echo "================ ANTES ================"
echo "--- memoria ---"; free -h | head -2
echo "--- disco ---";   df -h / | tail -1
echo "--- quem morreu por falta de RAM (OOM killer) ---"
dmesg -T 2>/dev/null | grep -iE "out of memory|killed process" | tail -5 || echo "(sem registro de OOM no dmesg)"

echo ""
echo "================ 1) SWAP (memoria de emergencia) ================"
if swapon --show | grep -q '/swapfile'; then
  echo "swap ja existe, ok"
else
  fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo "swap de 2G criado e ativado"
fi
sysctl -w vm.swappiness=10 >/dev/null 2>&1 || true
grep -q '^vm.swappiness' /etc/sysctl.conf 2>/dev/null || echo 'vm.swappiness=10' >> /etc/sysctl.conf

echo ""
echo "================ 2) STACK COM LIMITES DE MEMORIA ================"
docker compose -f docker-compose.yml -f docker-compose.evolution.yml -f docker-compose.limits.yml up -d

echo ""
echo "================ DEPOIS ================"
sleep 6
echo "--- memoria ---"; free -h | head -2
echo "--- consumo por container ---"
docker stats --no-stream --format 'table {{.Name}}\t{{.MemUsage}}\t{{.MemPerc}}\t{{.CPUPerc}}'
echo ""
echo "OK. Com swap + limites, um container inchado nao derruba mais o servidor inteiro."
