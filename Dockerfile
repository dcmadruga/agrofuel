# Imagem de produção do AgroFuel: API NestJS servindo também o web exportado (um só serviço no Render).
# As variáveis NEXT_PUBLIC_* vão para dentro do JavaScript do navegador, então só entram valores públicos.

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/domain/package.json packages/domain/
COPY packages/db/package.json packages/db/
RUN npm ci
COPY . .
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ENV NEXT_PUBLIC_API_URL=/api/v1 \
    NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY \
    NEXT_TELEMETRY_DISABLED=1
RUN npm run build -w @agrofuel/domain -w @agrofuel/db -w @agrofuel/api \
 && npm run build -w agrofuel-web

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production WEB_DIST=/app/web
# node_modules inteiro: a CLI do Prisma (migrations no deploy) é dependência de desenvolvimento.
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./
COPY --from=build /app/packages/domain/package.json ./packages/domain/
COPY --from=build /app/packages/domain/dist ./packages/domain/dist
COPY --from=build /app/packages/db/package.json /app/packages/db/prisma.config.ts ./packages/db/
COPY --from=build /app/packages/db/prisma ./packages/db/prisma
COPY --from=build /app/packages/db/dist ./packages/db/dist
COPY --from=build /app/packages/db/src/generated ./packages/db/src/generated
COPY --from=build /app/apps/api/package.json ./apps/api/
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/web/out ./web
COPY --from=build /app/infra/start.sh ./start.sh
USER node
EXPOSE 10000
CMD ["./start.sh"]
