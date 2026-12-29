FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
# Use the locked platform package and test a real transform before the production build.
# Avoid esbuild's self-replacing postinstall binary on overlay filesystems.
RUN npm ci --no-audit --no-fund --ignore-scripts
RUN node -e "require('esbuild').transformSync('const ready = true', { minify: true })"
COPY . .
RUN npm run build

FROM caddy:2.11-alpine
RUN chown -R 1000:1000 /data /config && chmod 700 /data/caddy /config/caddy
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist/ /srv/site/

ENV SITE_ADDRESS=http://:8080
USER 1000:1000
RUN caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
EXPOSE 8080 8443
