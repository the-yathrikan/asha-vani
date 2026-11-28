# Static PWA frontend container. Build from the repo root:
#   docker build -f apps/web/Dockerfile -t asha-vaani-web .
FROM node:22-slim AS build
WORKDIR /repo
RUN corepack enable

ARG VITE_API_URL=http://localhost:8080
ARG VITE_SUPABASE_URL=
ARG VITE_SUPABASE_ANON_KEY=
ENV VITE_API_URL=$VITE_API_URL \
    VITE_SUPABASE_URL=$VITE_SUPABASE_URL \
    VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @asha/web...

COPY packages/shared packages/shared
COPY apps/web apps/web
RUN pnpm --filter @asha/web build

FROM nginx:1.27-alpine
COPY apps/web/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:80/ > /dev/null || exit 1
CMD ["nginx", "-g", "daemon off;"]
