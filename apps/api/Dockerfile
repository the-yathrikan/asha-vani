# Stateless API container. Build from the repo root:
#   docker build -f apps/api/Dockerfile -t asha-vaani-api .
# Deploy in an India region (GCP Cloud Run asia-south1 or AWS ECS/App Runner ap-south-1).
FROM node:22-slim AS build
WORKDIR /repo
RUN corepack enable
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
RUN pnpm install --frozen-lockfile --filter @asha/api...
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @asha/api build && pnpm --filter @asha/api deploy --prod --legacy /out && cp -r apps/api/dist /out/dist

FROM node:22-slim
ENV NODE_ENV=production PORT=8080 HOST=0.0.0.0
WORKDIR /app
COPY --from=build /out /app
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "dist/server.js"]
