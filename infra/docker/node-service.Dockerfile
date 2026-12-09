# One image recipe for every TypeScript service (DRY). Build context is the repo root.
# Usage: build arg SERVICE=<folder name under services/>, e.g. simulator, ingest, dashboard.
FROM node:26.14.0-alpine AS build
ARG SERVICE
RUN npm install -g pnpm@12.26.0
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY contracts/package.json contracts/
COPY device-types/package.json device-types/
COPY services/${SERVICE}/package.json services/${SERVICE}/
RUN pnpm install --frozen-lockfile --filter "@iotp/${SERVICE}..."
COPY contracts/ contracts/
COPY device-types/ device-types/
COPY services/${SERVICE}/ services/${SERVICE}/
RUN pnpm --filter "@iotp/${SERVICE}..." run build \
 && pnpm --filter "@iotp/${SERVICE}" deploy --prod --legacy /out

FROM node:26.14.0-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out/ ./
USER node
CMD ["node", "dist/src/main.js"]
