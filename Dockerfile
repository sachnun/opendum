FROM oven/bun:1.4.5-alpine AS build

WORKDIR /app

COPY package.json bun.lock tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/auth/package.json packages/auth/package.json
COPY packages/database/package.json packages/database/package.json
COPY packages/models/package.json packages/models/package.json
COPY packages/platform/package.json packages/platform/package.json
COPY packages/protocol/package.json packages/protocol/package.json
COPY packages/providers/package.json packages/providers/package.json

RUN bun install --frozen-lockfile --filter @opendum/api

COPY . .
RUN bun run --filter @opendum/api build

FROM oven/bun:1.4.5-alpine

WORKDIR /app

COPY --from=build /app/apps/api/.output ./.output
COPY --from=build /app/packages/models/data ./packages/models/data
COPY --from=build /app/packages/models/generated ./packages/models/generated
COPY CHECKS /CHECKS

ENV NODE_ENV=production
ENV PORT=8000

EXPOSE 8000

CMD ["bun", "--smol", ".output/server/index.mjs"]
