
# Stage 1: Install all dependencies
FROM node:24-alpine AS dependencies

WORKDIR /app

RUN apk add --no-cache openssl

COPY package*.json ./

RUN npm ci


# Stage 2: Build NestJS application
FROM node:24-alpine AS build

WORKDIR /app

RUN apk add --no-cache openssl

COPY --from=dependencies /app/node_modules ./node_modules
COPY . .

RUN npx prisma generate
RUN npm run build


# Stage 3: Install production dependencies
FROM node:24-alpine AS production-dependencies

WORKDIR /app

RUN apk add --no-cache openssl

COPY package*.json ./

RUN npm ci --omit=dev \
    && npm cache clean --force


# Stage 4: Production runtime
FROM node:20-alpine AS runtime

WORKDIR /app

ENV NODE_ENV=production

RUN apk add --no-cache openssl postgresql16-client \
    && addgroup -S app \
    && adduser -S app -G app

COPY --from=production-dependencies /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules/.prisma ./node_modules/.prisma

COPY package*.json ./
# The standalone backup verifier lives in prisma and uses only runtime dependencies.
COPY prisma ./prisma
COPY assets ./assets
COPY tsconfig.json ./
COPY --from=build /app/src/common ./src/common
COPY --from=build /app/src/media/image-processing.ts ./src/media/image-processing.ts
COPY --from=build /app/scripts/regenerate-thumbnails.ts /app/scripts/regenerate-thumbnails-core.ts ./scripts/
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN chmod +x /usr/local/bin/docker-entrypoint.sh \
    && mkdir -p /backups \
    && pg_dump --version | grep -Eq '^pg_dump \(PostgreSQL\) 16\.' \
    && pg_restore --version | grep -Eq '^pg_restore \(PostgreSQL\) 16\.' \
    && chown -R app:app /app /backups

USER app

EXPOSE 3001

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]

CMD ["node", "dist/src/main.js"]
