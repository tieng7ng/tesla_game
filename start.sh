#!/usr/bin/env bash

# Arrêter l'exécution en cas d'erreur
set -e

echo "========================================="
echo "   Tesla Game - Script de Démarrage 🚀   "
echo "========================================="

# 1. Vérification de l'état de Docker
if ! docker info > /dev/null 2>&1; then
  echo "❌ ERREUR : Docker ne semble pas démarré."
  echo "👉 Veuillez allumer Docker Desktop, puis relancer ce script."
  exit 1
fi

# 2. Chargement du fichier .env
if [ -f ".env" ]; then
  echo "🔑 Chargement des variables d'environnement depuis .env..."
  set -a
  source .env
  set +a
fi

# 3. Lancement de docker-compose
echo -n "📦 Démarrage des services Docker (PostgreSQL, Redis)... "
pnpm services:up > /dev/null
echo "OK"

# 3. Attente pour être sûr que PG accepte les requêtes
echo -n "⏳ Attente pour l'initialisation de la base de données... "
sleep 4
echo "OK"

# 4. Prisma : Synchronisation des schémas et Seed
echo "🗄️ Application du schéma Prisma..."
pnpm --filter server exec prisma db push

echo "🌱 Injection des données par défaut (Sécurité Anti-Doublon activée)..."
pnpm db:seed

echo ""
echo "✨ L'infrastructure est totalement opérationnelle !"
echo "🚀 Lancement des serveurs de développement (Frontend + Backend)..."
echo "-----------------------------------------"

# 5. Démarrage de l'environnement DEV
pnpm dev
