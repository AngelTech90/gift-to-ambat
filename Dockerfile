# Stage 1: Install dependencies, generate assets, and compile
FROM oven/bun:1.1-alpine AS builder
WORKDIR /app

COPY package.json bun.lock* ./
RUN bun install

COPY . .
RUN bun run build

# Stage 2: Production runner
FROM oven/bun:1.1-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV CHESS_DB_PATH=/data/chess.db

COPY --from=builder /app/dist/nintendo-chess ./dist/nintendo-chess
COPY --from=builder /app/public ./public
COPY --from=builder /app/data/playlist.json ./data/playlist.json

RUN mkdir -p /data && chmod 777 /data

EXPOSE 3000
CMD ["./dist/nintendo-chess"]
