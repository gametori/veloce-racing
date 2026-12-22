FROM node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS node-base
WORKDIR /app

FROM node-base AS build
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.json THIRD_PARTY.md ./
COPY scripts/build.mjs scripts/
COPY assets/ assets/
COPY src/ src/
COPY server/ server/
RUN npm run build

FROM node-base AS rooms
COPY --from=build /app/runtime/ runtime/
USER node
EXPOSE 8787
HEALTHCHECK --interval=15s --timeout=4s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8787/health || exit 1
CMD ["node", "runtime/rooms.mjs"]

FROM caddy:2-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS game
COPY deploy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist/ /srv/
RUN chown 65532:65532 /data/caddy && chmod 0700 /data/caddy
USER 65532:65532
EXPOSE 8080 8081 8443
HEALTHCHECK --interval=30s --timeout=4s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
