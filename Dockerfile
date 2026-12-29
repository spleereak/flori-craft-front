FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit
COPY . .
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_STRAPI_URL
ARG NEXT_PUBLIC_STRAPI_BASE_URL
ARG NEXT_PUBLIC_YMAPS_API_KEY
ARG NEXT_PUBLIC_YGEO_API_URL
# Only the build-time SWC downloader uses the vendored tar extractor.
RUN --network=none npm run build && \
    rm -rf .next/standalone/node_modules/next/dist/compiled/tar \
           .next/standalone/node_modules/next/dist/lib/download-swc.js

# Keep the Node ABI and musl release aligned with the build stage.
FROM alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e AS runtime
# CVE-2026-124747 affects the three BusyBox packages in the pinned base.
RUN apk add --no-cache \
    busybox=1.38.0-r13 busybox-binsh=1.38.0-r13 ssl_client=1.38.0-r13 \
    libstdc++=15.2.0-r9 libgcc=15.2.0-r9
COPY --from=base /usr/local/bin/node /usr/local/bin/node
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
USER 65532:65532
HEALTHCHECK --interval=30s --timeout=5s CMD ["/usr/local/bin/node","-e","fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","server.js"]
