#!/usr/bin/env bash

# Arrêter l'exécution en cas d'erreur
set -e

echo "========================================="
echo "   Tesla Game - Arrêt de l'application   "
echo "========================================="

# 1. Vérification de l'état de Docker
if ! docker info > /dev/null 2>&1; then
  echo "❕ Docker ne semble pas être lancé, il n'y a donc rien à éteindre."
  exit 0
fi

# 2. Extinction de docker-compose
echo -n "🛑 Extinction des services Docker (PostgreSQL, Redis, Insight)... "
pnpm services:down > /dev/null
echo "OK"

echo ""
echo "✨ Tous les services en arrière-plan ont été proprement arrêtés."
