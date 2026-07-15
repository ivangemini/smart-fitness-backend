FROM node:22-bookworm-slim AS base
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=base /app/package*.json ./
COPY --from=base /app/node_modules ./node_modules
COPY --from=base /app/dist ./dist
COPY --from=base /app/drizzle.config.ts ./drizzle.config.ts
COPY --from=base /app/src/db/migrations ./src/db/migrations
EXPOSE 3000
CMD ["node", "dist/scripts/start-production.js"]
