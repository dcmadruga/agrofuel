#!/bin/sh
# Início do container em produção: aplica as migrations pendentes (papel dono) e sobe a API.
# Se as migrations falharem, a API não sobe e a versão anterior continua no ar.
set -e
if [ -n "$DATABASE_URL_OWNER" ]; then
  (cd /app/packages/db && npx prisma migrate deploy)
fi
exec node /app/apps/api/dist/main.js
