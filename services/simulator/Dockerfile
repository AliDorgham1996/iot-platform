# Simulator image. Build context is the repo root (see infra/compose/compose.yaml).
FROM node:26.14.0-alpine AS build
RUN npm install -g pnpm@12.26.0
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY contracts/package.json contracts/
COPY services/simulator/package.json services/simulator/
RUN pnpm install --frozen-lockfile --filter @iotp/simulator...
COPY contracts/ contracts/
COPY services/simulator/ services/simulator/
RUN pnpm --filter @iotp/simulator... run build \
 && pnpm --filter @iotp/simulator deploy --prod --legacy /out

FROM node:26.14.0-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /out/ ./
USER node
CMD ["node", "dist/src/main.js"]
