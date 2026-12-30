#!/bin/sh
set -eu
export PORT="${PORT:-10000}" NODE_ENV=development STRIPE_CURRENCY=bdt LOG_LEVEL=warn
export MONGO_URI='mongodb://127.0.0.1:27017/medcore_demo?replicaSet=rs0&directConnection=true'
export REDIS_URL='redis://127.0.0.1:6379' LOGIN_RATE_LIMIT=45
export JWT_ACCESS_SECRET="$(node -p "require('node:crypto').randomBytes(48).toString('hex')")"
unset STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET
db=$(mktemp -d)
redis-server --bind 127.0.0.1 --save '' --appendonly no --maxmemory 24mb --loglevel warning &
mongod --bind_ip 127.0.0.1 --dbpath "$db" --replSet rs0 --oplogSize 64 --wiredTigerCacheSizeGB 0.25 --setParameter diagnosticDataCollectionEnabled=false --quiet --logpath "$db/mongo.log" &
exec node --max-old-space-size=120 apps/api/dist/demo/server.js
