# syntax=docker/dockerfile:1

# ---- build: compila o TypeScript (inclui o plugin do Swagger) ----
FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

# ---- runtime: só dist/ e dependências de produção, usuário sem root ----
FROM node:20-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- "http://localhost:${PORT:-${APP_PORT:-3000}}/api/v1/health" || exit 1
# Migrations: docker run --rm <imagem> npm run migration:run:prod
CMD ["node", "dist/main"]
