# Disposable recruiter sandbox. Only the web port is exposed.
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
RUN npm ci --no-audit --no-fund
COPY apps/api/ apps/api/
COPY apps/web/ apps/web/
RUN npm run build -w @medcore/api && npm run build -w @medcore/web && npm prune --omit=dev --no-audit --no-fund

FROM mongo:7.0-jammy AS mongo
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends redis-server libcurl4 libssl3 liblzma5 tini && rm -rf /var/lib/apt/lists/*
COPY --from=mongo /usr/bin/mongod /usr/local/bin/mongod
RUN mongod --version
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/api/package.json apps/api/
COPY --from=build /app/apps/web/dist apps/web/dist
COPY scripts/start-demo.sh scripts/
USER node
EXPOSE 10000
ENTRYPOINT ["tini","-g","--"]
CMD ["sh","scripts/start-demo.sh"]
