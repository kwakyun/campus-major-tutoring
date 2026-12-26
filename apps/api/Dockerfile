FROM node:22-alpine

WORKDIR /app

# 비루트 USER node에서도 corepack 캐시에 접근할 수 있도록 공유 경로 지정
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

# 주의: pg 패키지가 루트 package.json devDependencies에 위치하므로
# --prod로 devDependencies를 제거하면 PERSISTENCE_MODE=postgres 기동 시 크래시한다.
RUN pnpm install --frozen-lockfile

# API·도메인 빌드 및 마이그레이션/시드 실행에 필요한 파일 복사
COPY packages/domain/time ./packages/domain/time
COPY apps/api ./apps/api
COPY db ./db
COPY scripts ./scripts

RUN pnpm --filter @campus-major-tutoring/api build \
  && mkdir -p /app/var/textbook-exports \
  && chown -R node:node /app

ENV NODE_ENV=production
ENV PORT=4000

USER node

EXPOSE 4000

HEALTHCHECK --interval=10s --timeout=5s --start-period=15s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:4000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "apps/api/dist_app/main.js"]
