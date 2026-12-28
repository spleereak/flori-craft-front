# FC-IR-06 frontend review

Release gate pending. Scope is the frontend at 2a0cf756c856c1963aa6384cb01f17d95fbd814f plus this change. No incident attribution.

## Original findings and inventory (superseded where updated below)

- Critical dependency exposure in package-lock.json. Next 16.1.6 had RSC denial of service, cache and Server Action origin advisories. No application-defined Server Actions found. React and React DOM 19.2.0 moved together to 19.2.9 and Next to 16.5.3. The framework bundles RSC code. npm audit alone cannot establish exploitability. See [Next advisories](https://github.com/vercel/next.js/security/advisories) and [React RSC advisory](https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components).
- npm registry audit initially counted 4 critical (next, request, cross-spawn, form-data), 23 high, 6 moderate and 1 low packages. Removed unused cn and axios, refreshed transitives and scoped minimatch override to formatting tooling. Final audit zero. Reproduce detailed GHSA inventory with npm audit --json on both locks.
- High in app/api/categories/sync/route.ts and src/pages/home/model/index.model.ts. Missing secret previously authorized POST and page views triggered writes. Schedule trusted POST /api/categories/sync with x-sync-secret after catalog changes. Include express-delivery separately if required by the CMS. Route now fails closed and masks upstream errors. Strapi fetch rejects redirects. Rate limit and restrict this route at ingress.
- High conditional risk in middleware.ts and src/entities/{user,order,cart}/api. Browser-controlled user_id drives routing and requests. Verify backend session binding and per-object authorization with two staging accounts before release. Secure Lax cookies remain JS-readable. Private reads bypass caching. Backend-issued HttpOnly sessions require coordination.
- High in src/pages/order/ui and src/pages/home/components/HomeClient/ui. Payment navigation assumes YooKassa returns https://yoomoney.ru. Verify provider redirects before release. CMS links require HTTPS and isolate opener but still permit phishing destinations. app/layout.tsx includes trusted inline analytics and third-party scripts with page access. Review consent, script trust and CSP before enforcing a policy.
- Medium in next.config.ts. Removed localhost and image redirects. Verify both HTTPS image hosts and CMS loader paths. Restrict outbound access to approved services.
- High in Dockerfile. Removed production defaults, isolated build network during compilation and reduced writable runtime paths. Root-owned standalone output runs as node. Refresh digest and rescan regularly.

## Deployment example

Use compose.fc.yml on Linux AMD64 with an existing isolated proxy network named proxy. Terminate TLS at the proxy, overwrite forwarding headers and Host, route to frontend:3000 and probe GET /api/health for liveness. Check catalog readiness independently. Only expose the proxy. Use separate staging DNS and HTTPS endpoints reachable by browser and SSR. Pass the five NEXT_PUBLIC values listed in Compose at build time from environment-specific CI variables. Restrict the public maps key by domain. Inject only CATEGORY_SYNC_SECRET at runtime from a secret store. Use a random header-safe value shared with the trusted caller and CMS. Redact headers from logs. Cache and tmp are ephemeral. Check ISR writes under read-only operation before rollout.

## Original verification

Clean npm ci --ignore-scripts, TypeScript, production build, 17 existing tests and diff whitespace passed. Lint reported 33 errors and 24 warnings including formatting and React hooks. No live checkout or account tests. Standalone smoke used temporary loopback fixtures. To repeat with the stricter fixture run node tests/mock-api.mjs, build with API and Strapi URLs http://127.0.0.1:17861/api and corresponding origin as base. Start node .next/standalone/server.js with HOSTNAME=127.0.0.1 on PORT=17863 with CATEGORY_SYNC_SECRET=fc_test_only and 17864 with empty secret. Run FC_SMOKE=1 node --test tests/security.test.mjs. Static chunks checked for sync key name and synthetic value. Runtime-only injection cannot prove Docker context exclusion. Verify synthetic .env and .npmrc canaries in CI across layers and build context.

AMD64 Docker build succeeded with loopback public values. Network-disabled read-only container returned 200 on health as UID 1000, could write cache and lacked write access to server.js. Manifest also lists ARM64. ARM64 execution pending. Docker Scout required authentication for base scan. Require a completed image scan before promotion.


## FC-IR-06 targeted remediation — HOLD

PR #1 reviewed baseline cd004ef8d9f9b4e3027bb25dc1258fadd4db6db1. Backend PR #5 head 26604a187492cb6d69b13ab8f39a847a56f91622 verified against the remote pull ref. No merge or deployment. Independent targeted review required after remediation.

### Checkout and sessions

Cart and order use a native disabled button and visible Russian downtime notice. Removed submission and payment navigation. Direct access with a nonempty basket allows switching delivery and pickup. Keep backend 503 enforcement. Chromium intercepted orders with a 503 fixture and counted zero requests across repeat clicks, Enter, both tabs and reloads. Guest localStorage matched the fixture after reload. The 503 body never reaches the UI. No claim of live payment or order acceptance.

Account status comes from GET custom_auth/profile/ and cart reads use GET cart/ with credentials and no-store. Removed cookie middleware, JS cookie access and identity query parameters. Each write bootstraps custom_auth/csrf/ and sends X-CSRFToken with credentials and redirect rejection. Six-digit OTP, no account lookup dependency. check_phone/ returns status ok, so neither form branches on exists. Guest items transfer sequentially and leave local storage after each acknowledged write. No automatic order retry.

Chromium 3/3 passed with disposable fixtures including login, registration, inaccessible HttpOnly cookies, CSRF header and cookie pairing, profile denial after expiry and authenticated basket. Run tests/checkout.browser.mjs with Node and disposable Playwright via NODE_PATH against standalone port 17866, loopback API 17861/api and static assets copied before startup. Browser fixtures simulate expiry via denial. Separately ran Django PR #5 with in-memory SQLite, synthetic SMS and enforced CSRF. Four passing checks cover login, expiry/legacy signatures, lookup/rate limits and a registration contract probe. Verified exact status ok, HttpOnly CSRF and session cookies, stale token 403 and fresh bootstrap reaching cart validation 400 with empty input. HTTPS fixture without Origin or Referer gave 403 as expected. Trusted test Origin passed. No live browser-to-Django transport or PostgreSQL ownership proof.

Backend lacks logout and immediate revocation. Profile discloses unavailable logout. Backend must supply CSRF-protected logout, cookie expiry and server revocation, then verify replay rejection and cross-account isolation. Coordinate trusted HTTPS origins, credentialed CORS, cookies, proxy headers and same-site routing. Confirm sync ownership and ingress controls with FC-IR-03/10.

### Evidence

Clean npm ci, production build with TypeScript and synthetic loopback services, 17 existing tests and separate production smoke passed. ESLint 0 errors / 10 warnings (image elements, anonymous default export and console calls), no added rule suppressions. Removed payment redirect and client-side payment success claim. Whitespace clean. Browser tests require isolated Playwright.

### Final local images

Pinned node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 resolved after Docker access and retry. Earlier timeout cause unconfirmed. Final builds include six-digit input changes. Synthetic public arguments only. Docker context excludes reports and tests. Local artifacts only.

| Target | Platform manifest (sha256) | OCI index (sha256) | Runtime | Critical / High |
| --- | --- | --- | --- | --- |
| linux/amd64 | 4742581d191a211351ea6ce26cf0ed217b3d49c3a14c0c6f6576c04f15089935 | 0f4dd4302497224e40b8b4c50098dbe4029ae536598bcb4846e326f0801ee19d | x64 emulated | 1 / 34 |
| linux/arm64 | 11bde08385cf7396dfbd499f8a59521c915d972a98101a642e3e080c7eb7d29f | abb2b976e297e89bdf6eaca3a99a31d3e23676dac0c1e37c9c9f2fb07fda44b9 | arm64 native | 1 / 34 |

Both ran as UID 1000 on ARM Docker Desktop with isolated network, read-only root, temporary cache and tmp, capabilities dropped and no-new-privileges. Node child server GET /api/health returned 200. Native AMD64 and in-flight shutdown pending.

Trivy 0.77.0 vulnerability DB updated 2026-12-28 13:15:19 UTC. Each docker save archive scanned separately. Verified index, platform manifest and matching Trivy config digest. AMD64 config sha256:ce53ba499429b71486555d91ac3e913a0a9e075c2d85d905a821efbd2fdc36e7 and ARM64 config sha256:7cb94593fa32e05db46abd8b2c4a9cba4814c770914ae50d20956a81c00a6cdf. Excluded the historical cached artifact.

Both scans match. Critical zlib1g CVE-2023-45853 concerns MiniZip. Confirm affected code is shipped and reachable before disposition. Eleven Debian High matches cover dpkg, gzip, libacl1, libc-bin, libc6, libsystemd0, libtinfo6, libudev1, ncurses-base, ncurses-bin and perl-base. Runtime libc warrants direct review. No fixed versions listed for those OS matches. npm carries 22 High tar matches with fixes and one High promzard match. Tooling present in image, no demonstrated request path. Keep gate closed pending reviewed base refresh or tooling removal, rescans and documented applicability decisions. Require infra qualification with deployment-specific public configuration and independent review.
