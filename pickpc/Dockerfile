FROM node:24-bookworm-slim AS ui
WORKDIR /app
COPY pickpc/package.json pickpc/package-lock.json ./pickpc/
RUN npm --prefix pickpc ci --no-fund --no-audit
COPY backend/src ./backend/src
COPY frontend/src/chartMath.ts ./frontend/src/chartMath.ts
COPY pickpc/ ./pickpc/
RUN npm --prefix pickpc run build

FROM python:3.13-slim-bookworm
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUTF8=1 PYTHONUNBUFFERED=1 \
    PICKPC_DEPLOYMENT=container PICKPC_HOME=/data
WORKDIR /app
RUN apt-get update && apt-get install --no-install-recommends -y libgomp1 libgl1 libglib2.0-0 \
 && rm -rf /var/lib/apt/lists/* \
 && useradd -m -u 10001 radar && install -d -o radar -g radar /data
COPY pickpc/requirements.txt ./
RUN python -m pip install --no-cache-dir -r requirements.txt
COPY pickpc/*.py pickpc/schema.sql pickpc/hardware.ps1 ./
COPY pickpc/data ./data/
COPY --from=ui /app/pickpc/dist ./dist/
USER radar
EXPOSE 8456
HEALTHCHECK --interval=10s --timeout=4s --start-period=15s --retries=5 \
  CMD ["python","-c","import os,urllib.request as u; r=u.Request('http://127.0.0.1:8456/api/health',headers={'Host':'127.0.0.1:'+os.getenv('PICKPC_SITE_PORT','8456')}); assert u.build_opener(u.ProxyHandler({})).open(r,timeout=3).status==200"]
CMD ["python", "-B", "server.py", "--port", "8456", "--no-browser"]
