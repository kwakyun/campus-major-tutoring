FROM node:22-alpine

WORKDIR /app

# 비루트 USER node에서도 corepack 캐시(pnpm@10.28.0)를 바로 사용할 수 있도록 공유 경로 지정
ENV COREPACK_HOME=/usr/local/share/corepack

RUN corepack enable \
  && corepack prepare pnpm@10.28.0 --activate \
  && chmod -R a+rX /usr/local/share/corepack

# 워크스페이스 매니페스트·락파일 선복사 (의존성 레이어 캐시)
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json ./apps/api/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/domain/time/package.json ./packages/domain/time/package.json
COPY packages/ui/package.json ./packages/ui/package.json

# next build에 필요한 devDependencies(TypeScript 등) 포함 설치
RUN pnpm install --frozen-lockfile

ARG NEXT_PUBLIC_API_BASE_URL=http://localhost:4000
ENV NEXT_PUBLIC_API_BASE_URL=${NEXT_PUBLIC_API_BASE_URL}
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

COPY packages/ui ./packages/ui
COPY apps/web ./apps/web

RUN pnpm --filter @campus-major-tutoring/web build \
  && chown -R node:node /app

USER node

EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:3000').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["pnpm", "--filter", "@campus-major-tutoring/web", "start"]
