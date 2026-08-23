#!/usr/bin/env bash
set -e
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

if ! command -v node >/dev/null 2>&1; then
  echo "❌ No se encontró Node.js. Instálalo desde https://nodejs.org (versión 18+) y vuelve a intentar."
  exit 1
fi

if [ ! -f "config/.env" ]; then
  cp "config/.env.example" "config/.env"
  echo "ℹ️  Se creó config/.env con valores por defecto."
fi

if [ ! -d "backend/node_modules" ]; then
  echo "📦 Instalando dependencias (solo la primera vez)…"
  npm install --prefix backend
fi

echo "🚀 Iniciando servidor en http://localhost:3000"
npm start --prefix backend
