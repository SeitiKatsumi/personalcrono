FROM node:24-bookworm-slim AS web
WORKDIR /build
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY index.html tsconfig*.json vite.config.* ./
COPY src ./src
COPY public ./public
COPY scripts/build-pwa.mjs ./scripts/build-pwa.mjs
RUN pnpm build

FROM python:3.13-slim-bookworm AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PORT=80
WORKDIR /app
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && useradd --uid 10001 --create-home crono \
    && mkdir -p /data/backups && chown -R crono:crono /data /app
COPY --chown=crono:crono server ./server
COPY --chown=crono:crono integration ./integration
COPY --chown=crono:crono scripts ./scripts
COPY --chown=crono:crono docs ./docs
COPY --from=web --chown=crono:crono /build/dist ./dist
USER crono
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:80/api/health',timeout=4)"
CMD ["python", "-m", "uvicorn", "server.main:app", "--host", "0.0.0.0", "--port", "80", "--proxy-headers", "--forwarded-allow-ips", "*"]
