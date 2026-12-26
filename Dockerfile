FROM node:22-alpine AS builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .
RUN npm run build

FROM node:22-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=10000

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server
COPY --from=builder /app/src/financialTerms.ts ./src/financialTerms.ts
COPY --from=builder /app/src/platformInformation.ts ./src/platformInformation.ts
COPY --from=builder /app/src/servicePolicies.ts ./src/servicePolicies.ts
COPY --from=builder /app/src/craftSeo.ts ./src/craftSeo.ts
COPY --from=builder /app/src/catalogSeo.ts ./src/catalogSeo.ts
COPY --from=builder /app/src/profileSeo.ts ./src/profileSeo.ts
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/migrations ./migrations

EXPOSE 10000

CMD ["./node_modules/.bin/tsx", "server.ts"]
