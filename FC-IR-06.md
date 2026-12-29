# FC-IR-06 frontend review

Release on hold. See PR #8 session integration and new artifacts below. Scope is the frontend at 2a0cf756c856c1963aa6384cb01f17d95fbd814f plus this change. No incident attribution.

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

### Previous local images (superseded)

Pinned node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 resolved after Docker access and retry. Earlier timeout cause unconfirmed. Final builds include six-digit input changes. Synthetic public arguments only. Docker context excludes reports and tests. Local artifacts only.

| Target | Platform manifest (sha256) | OCI index (sha256) | Runtime | Critical / High |
| --- | --- | --- | --- | --- |
| linux/amd64 | 4742581d191a211351ea6ce26cf0ed217b3d49c3a14c0c6f6576c04f15089935 | 0f4dd4302497224e40b8b4c50098dbe4029ae536598bcb4846e326f0801ee19d | x64 emulated | 1 / 34 |
| linux/arm64 | 11bde08385cf7396dfbd499f8a59521c915d972a98101a642e3e080c7eb7d29f | abb2b976e297e89bdf6eaca3a99a31d3e23676dac0c1e37c9c9f2fb07fda44b9 | arm64 native | 1 / 34 |

Both ran as UID 1000 on ARM Docker Desktop with isolated network, read-only root, temporary cache and tmp, capabilities dropped and no-new-privileges. Node child server GET /api/health returned 200. Native AMD64 and in-flight shutdown pending.

Trivy 0.77.0 vulnerability DB updated 2026-12-28 13:15:19 UTC. Each docker save archive scanned separately. Verified index, platform manifest and matching Trivy config digest. AMD64 config sha256:ce53ba499429b71486555d91ac3e913a0a9e075c2d85d905a821efbd2fdc36e7 and ARM64 config sha256:7cb94593fa32e05db46abd8b2c4a9cba4814c770914ae50d20956a81c00a6cdf. Excluded the historical cached artifact.

Historical findings, now dispositioned below. Critical zlib1g CVE-2023-45853 concerns MiniZip. Confirm affected code is shipped and reachable before disposition. Eleven Debian High matches cover dpkg, gzip, libacl1, libc-bin, libc6, libsystemd0, libtinfo6, libudev1, ncurses-base, ncurses-bin and perl-base. Runtime libc warrants direct review. No fixed versions listed for those OS matches. npm carries 22 High tar matches with fixes and one High promzard match. Tooling present in image, no demonstrated request path. Keep gate closed pending reviewed base refresh or tooling removal, rescans and documented applicability decisions. Require infra qualification with deployment-specific public configuration and independent review.


## Earlier image review — superseded by PR #8 integration below

PR #1 source before runtime changes was `5460862748e546b55dcd7d6a56622697bed6a7b0`. This section supersedes earlier image, UID, shutdown and browser-integration conclusions. All images remained local. Independent targeted re-review is mandatory.

### Runtime decision

The original pinned Debian slim base carried npm, package-management tools and glibc. A Node 24 Debian 13 distroless nonroot candidate (index `sha256:5fdb66b60fd1637afb585b529db7d4a3c58df77d6deecae93e6fb918844497fe`) removed npm but retained libc6 2.41-12+deb13u6, High CVE-2026-146838, on both platforms. No fixed version appeared in that scan. The server loads libc. The Node service uses UTF-8 by default. No CP1255 conversion path was established.

The selected runtime uses [Alpine 3.25](https://alpinelinux.org/releases/) with main support through 2028-11-01. The [official Node Alpine image](https://github.com/nodejs/docker-node#nodealpine) supplies the Node 24 executable and builds the standalone output on the same musl branch and target CPU. Node upstream classifies musl support separately from glibc. Retest native modules on every pin update, particularly ARM64. The final root filesystem contains Alpine, Node and the traced application. npm, npx, Yarn, Corepack, compilers and development dependencies from the builder are unnecessary at startup. Alpine retains its shell and package database. The lockfile is unchanged. The standalone server uses Next 16.5.3 with sharp 0.35.6. Final local Docker sizes fell by about 21% on each CPU.

- `node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f`
- `alpine:3.25@sha256:deacde40308b959536d03736c06b3d40e090189155a25fe244ec5c606cf9dc2e`

The root filesystem uses the pinned Alpine release and matches the builder’s libstdc++ and libgcc versions. The first Alpine scan flagged CVE-2026-124747 in busybox, busybox-binsh and ssl_client at 1.38.0-r9 on both targets. Trivy lists r12 for High and r13 for an additional Medium. The Dockerfile pins all three to 1.38.0-r13. If the repository retires these revisions, review a new signed package set and pins before rebuilding. No blanket upgrade, exclusions, scanner ignore file or severity filter.

### Disposition of all 35 original matches per architecture

The two original Trivy JSON inventories match by CVE, package, installed and fixed versions, severity and ecosystem. Each row applies to both architectures. OS means Debian binary package. npm means a tool dependency inside /usr/local/lib/node_modules/npm/node_modules. All entries were present in the old runtime. Each was removed with its owning package in both final images. A dash means Trivy supplied no fixed version for that package. Reachability is based on the startup command, package contents and application use. The table counts package matches, including repeated CVEs.

| CVE | Package | Installed | Fixed | Severity | Source | Prior runtime exposure | Remediation and remaining exposure |
| --- | --- | --- | --- | --- | --- | --- | --- |
| CVE-2026-91094 | dpkg | 1.21.23 | — | HIGH | OS | Package installation only; no request-driven dpkg | Drop Debian package; absent |
| CVE-2026-41992 | gzip | 1.12-1 | — | HIGH | OS | LZH file decompression utility, unused by server | Drop Debian package; absent |
| CVE-2026-54369 | libacl1 | 2.3.1-3 | — | HIGH | OS | ACL operations possible locally; no user-controlled ACL workflow | Drop Debian package; absent |
| CVE-2026-146838 | libc-bin | 2.36-9+deb12u15 | — | HIGH | OS | glibc utilities; no locale management endpoint | Use musl; glibc absent |
| CVE-2026-146838 | libc6 | 2.36-9+deb12u15 | — | HIGH | OS | Loaded by Node; affected CP1255 conversion unproven | Use musl; glibc absent |
| CVE-2026-16742 | libsystemd0 | 252.39-1~deb12u2 | — | HIGH | OS | Shared systemd code; no homed service | Drop Debian package; absent |
| CVE-2025-69720 | libtinfo6 | 6.4-4 | — | HIGH | OS | Terminal handling; no interactive terminal | Drop Debian package; absent |
| CVE-2026-16742 | libudev1 | 252.39-1~deb12u2 | — | HIGH | OS | Device library; no homed service | Drop Debian package; absent |
| CVE-2025-69720 | ncurses-base | 6.4-4 | — | HIGH | OS | Terminal data; no interactive terminal | Drop Debian package; absent |
| CVE-2025-69720 | ncurses-bin | 6.4-4 | — | HIGH | OS | Terminal utilities; no interactive terminal | Drop Debian package; absent |
| CVE-2026-9538 | perl-base | 5.36.0-7+deb12u4 | — | HIGH | OS | Perl archive parser; no Perl execution | Drop Debian package; absent |
| CVE-2023-45853 | zlib1g | 1:1.2.13.dfsg-1+deb12u1 | — | CRITICAL | OS | Compression library present; MiniZip tooling absent from package | Debian package removed; Alpine zlib separately scanned |
| CVE-2026-127109 | promzard | 3.0.1 | — | HIGH | npm | npm initialization templates; no runtime npm invocation | Omit npm; bundled copy absent |
| CVE-2026-140118 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140119 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140229 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140230 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140231 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140234 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140235 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140236 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140238 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140239 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140240 | tar | 7.5.22 | 8.0.2 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140241 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140242 | tar | 7.5.22 | 7.5.24 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140244 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140245 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140246 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140247 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140248 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140249 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140250 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140251 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |
| CVE-2026-140252 | tar | 7.5.22 | 8.0.0 | HIGH | npm | npm archive handling; no npm execution or upload extraction | Omit npm; bundled copy absent |

For the original Critical, see the [Debian MiniZip disposition](https://security-tracker.debian.org/tracker/CVE-2023-45853). Both original archives contained libz. No MiniZip file was identified in their layer inventories. The fixed versions above belong to the scanner's affected packages. No major tar upgrade was applied to the application. Next also ships a separate versionless compiled tar module referenced by its SWC downloader. No request path to the downloader was identified. Preserve offline compilation and prohibit untrusted archive imports. Require SBOM attribution of this bundled code and a Node binary advisory review before release. A package scan alone cannot close those coverage gaps.

### Earlier scan targets

Built with docker build --platform linux/<arch> using disposable HTTP loopback API and Strapi values and synthetic map settings. No registry push. Reconstruct the scan with docker save per platform and Trivy image --format json --input ARCHIVE. The fresh Trivy 0.77.0 DB v2 was updated 2026-12-28 19:13:12 UTC and downloaded 21:56:33 UTC. Both local archives were scanned with vulnerability and secret checks, including unfixed matches. All reported severity counts and secret counts are zero. No residual scanner finding or exception requested. A new finding blocks promotion pending evidence, compensating controls and explicit recorded owner approval.

| Linux target | Platform manifest | OCI index | Config checked against Trivy ImageID | Critical / High | Local size before → after (bytes) |
| --- | --- | --- | --- | --- | --- |
| amd64 | `sha256:757a6bb3749c95cd13e90313efeeecb07137c19ad139ade0d84593596b2e2342` | `sha256:aa43c94013d89654b5a4f0b3f418b0645496970b47e488af405fcedfc6a3830a` | `sha256:99b4731a8490e65ccb641e0a659e11ec7bc344d56fd40a0590f2b2df06c20838` | 0 / 0 | 124981632 → 98024204 |
| arm64 | `sha256:a696f5645b286625fb553209633d14b7be72659a961e427e596376d18a4b39fb` | `sha256:cba588432d41d6bd4b4561b46bec224caa63ed064267066c0e566db5ae74ab24` | `sha256:e13a02498b61479597ae792a2d128331d180a40f2ec21078971769c623b1029c` | 0 / 0 | 125063068 → 98341603 |

Verified the archive index, platform manifest and config by hashing their referenced blobs. Docker ran the matching indices. Archive comparison includes the following original platform manifests and report hashes.

- amd64 original manifest `sha256:4742581d191a211351ea6ce26cf0ed217b3d49c3a14c0c6f6576c04f15089935`, original JSON SHA256 `1a99aecd328a068dbc9cb3c32f5a3f3278adc664dbddd7d47aab49dac75bb521`, final JSON SHA256 `32022a61852e46b05d5bb098415ffc66cef649dbb12150a7fd133dc46f9db579`.
- arm64 original manifest `sha256:11bde08385cf7396dfbd499f8a59521c915d972a98101a642e3e080c7eb7d29f`, original JSON SHA256 `d96c75d26b94e82eb0a10834bcec92dbf816f0afa1a25247f0f956c9d9e4eba3`, final JSON SHA256 `648184a75558bf5b1477a6deca464d014734de6fba0aecf4bd355e4b49725367`.

Both saved files contain the expected Node executable, Next standalone tree and native sharp. Layer inspection found no npm installation, Debian package manager, Perl runtime or GNU libc. The old npm tar and template paths were confirmed in both original archives. The Alpine image still includes BusyBox utilities.

Trivy detected Alpine 3.25.1, 18 OS packages and one Node language inventory per image. It warned that the branch was missing from its EOL lookup. The Alpine release schedule above independently supplies the support date. The scanner has limited visibility into standalone Node binaries and bundled JavaScript. Recheck with the current DB and SBOM at the release gate. Diagnostic reports and saved images are local temporary artifacts. No signed release provenance is implied.

### Runtime and controlled handoff

Both targets ran the default server as PID 1 on ARM Docker Desktop, Node v24.24.0, UID/GID 65532, read-only root, no capabilities, no-new-privileges, and writable tmpfs at /tmp and /app/.next/cache. Writes under /app, /etc and /usr/local/bin failed EROFS. Cache and tmp writes, health 200 and sharp resize to PNG passed. Compose now assigns cache ownership to this UID. A loopback synthetic sync service held a request for four seconds. SIGTERM reached PID 1 after the fixture saw the request. Both clients received HTTP 200 success before exit 143, the explicit Next SIGTERM cleanup status in next/dist/server/lib/start-server.js. No forced kill was needed.

| Execution | SIGTERM to exit | Result |
| --- | --- | --- |
| ARM64 native | 4.23 s | Drained HTTP 200, exit 143 |
| AMD64 emulated via Rosetta | 4.08 s | Drained HTTP 200, exit 143 |

**Native AMD64 verification pending.** Only an ARM64 engine was available. FC-IR-10 must verify the exact AMD64 manifest on a native x86-64 runner, confirm the runner architecture, health, sharp, cache ownership, read-only behavior and SIGTERM during an active request. Verify the proxy drain window with production-equivalent timeouts. Repeat for deployment-specific public build arguments because these change the digest.

Chromium passed all three browser cases against the ARM64 runtime. Guest cart contents survived reloads, both delivery and pickup stayed disabled with zero order sends, and synthetic login, registration and expiry passed. Checkout remains contained and the server-side order gate remains required.

[FC-IR-07 handoff on PR #5](https://github.com/MaximGit-tech/flori-craft-backend/pull/5#issuecomment-8165496058) requests the staging origin pair, fixture window, session rotation and CSRF-protected logout with expiry and server revocation. Backend head `26604a187492cb6d69b13ab8f39a847a56f91622` was tested using its actual Django WSGI routes, in-memory SQLite, test TLS certificates, two loopback HTTPS origins with fixture trust and disposable Chromium. The frontend client and auth/cart modules were transpiled directly with the fixture API origin. Only SMS delivery and OTP generation were stubbed. Guest profile 403, lookup status ok, registration and profile 200, empty basket, missing CSRF 403, fresh token reaching invalid cart payload 400, Secure HttpOnly cookies invisible to JS and profile 403 after cookie removal passed. This local contract probe used fixture CORS and CSRF trust. Real ingress, PostgreSQL, cross-account isolation and deployed origin policy remain pending. Clearing a browser cookie does not revoke a signed session. PR #5 has no logout route. Require server revocation, rejection of replay after logout, explicit owner disposition of unresolved coverage and independent targeted re-review. No merge or deployment.

## PR #1 session integration — HOLD for independent targeted QA

Source commit `2e9e3ac335b46875619baa014459387a81e71bad`, tree `26da47d089f98e86087c214546116031892cd2d9`, parent `dfe1fbf91f3772e593eb33856301224b8774808c` on the existing PR #1 branch. Backend [PR #8](https://github.com/MaximGit-tech/flori-craft-backend/pull/8) at `8713a50adb569e91e8e7722c01cea45bba846fb0` was checked against the remote ref and FC-IR-07-session-revocation.md. This section supersedes earlier cookie, logout, image and advisory conclusions. A separate evidence commit updates this report after the build. Checkout stays unavailable for pickup and delivery. Keep the backend pricing gate closed. No push of an image, merge or deployment.

### Session boundary

The tracked browser integration aid is tests/fixtures/session_https.py. Start the build fixtures on loopback only. Use a throwaway backend environment with bytecode writes disabled and Django SMS delivery stubbed. Never pass a populated development or production environment to the fixture. The original independent QA file in this checkout predates this integration and remains external to the PR.

The profile logout action performs a new credentialed no-store GET /api/custom_auth/csrf/ on each attempt followed by POST /api/custom_auth/logout/ with X-CSRFToken, credentials, no parameters, no body and redirects rejected. Require exactly HTTP 200 and a JSON object with the single status field equal to ok. A failed bootstrap, denial, invalid body, non-200 or transport error gives a manual retry. A lost acknowledgement can follow actual server revocation, so the UI never treats the loss alone as confirmation.

Account data is held in memory. Confirmed logout cancels the previous session's reads and writes, resets the order store and return marker, remounts customer views and notifies other tabs. Guest storage (cart) is separate. Only acknowledged guest transfers are removed on sign-in. Account changes publish a random value at fc:account-change. No profile, OTP, signed cookie or CSRF token is written to that key. The server remains the session authority.

Storage notifications, focus, visibility and BFCache restoration trigger checks. The store gates protected UI while checking, cancels outdated reads and compares the profile before and after a basket read. Baskets are reloaded rather than replaying writes of unknown outcome. Auth transitions and cart writes share an origin Web Lock where supported. The client compares the in-memory owner to a no-store profile after CSRF bootstrap before a write. Profile phone is the available comparison field. A browser-side comparison cannot make two independent HTTP requests atomic against an unrelated cookie issuer. Require backend owner scoping and CSRF rotation on every account switch. There is no order submission path.

### Evidence against the session contract

- Isolated synthetic Python/Django database, SMS delivery stub, local certificate and Chromium. Django PR #8 session suite 8/8. Two tabs, two disposable customers and an independent browser context holding a synthetic copy. Registration, guest transfer, basket reload, denied logout, failed JSON status, HTTP 202 and dropped response preserved the displayed account and guest basket on unconfirmed outcomes. Retry with a fresh bootstrap succeeded. Both tabs discarded A, retained the guest basket and displayed B without A's item after registration. The copied session then received 403 on profile, cart, order and payment reads. Zero order writes. No real SMS or payment provider.
- The missed-notification fixture changed A to B during CSRF bootstrap, blocked the old basket mutation, and used focus and a persisted pageshow to recover. A delayed A basket response did not replace B. The first run exposed a test selector mismatch. The corrected test passed. A separate held DELETE started under A, changed to B before its response and produced exactly one write. B remained visible after reconciliation.
- A delayed logout initially left the tab waiting for a refresh when another principal arrived. Session invalidation now aborts the old request and services the pending refresh after rotation finishes. Targeted Chromium regression passed. One pending POST, disabled repeat click, prior profile and guest state retained before confirmation, newer B profile preserved. The successful PR #8 live logout run predates the final deferred-refresh fix. The final targeted delayed-logout and late-write cases ran on the corrected standalone. The real two-tab case and denied, malformed and lost responses require independent re-review on the final source.
- Clean npm ci --ignore-scripts --no-audit, TypeScript, fixture production build, ESLint (0 errors, 10 warnings), 17 ordinary tests passed. One opt-in smoke was skipped by the ordinary test glob. Git whitespace clean. Browser tests are opt-in. The Chromium fixture used an isolated Playwright install. Public endpoints were never contacted.
- Reproduction: use a fresh PR #8 checkout and an empty environment with local-only integration settings, a disposable fixture secret, ALLOWED_HOSTS=testserver,localhost, DJANGO_ENV=development, DEBUG=True and DATABASE_URL=sqlite://:memory:. Run manage.py shell with the contents of tests/fixtures/session_https.py. It requires in-memory SQLite, test HTTP fixtures only, ephemeral loopback TLS and fake SMS. Use localhost HTTPS frontend 19456, backend 19457. Build a separate test-only standalone with NEXT_PUBLIC_API_URL=https://localhost:19457/api, inert map input and isolated loopback CMS and geocoder fixtures. Serve it on 127.0.0.1:19893 including public and static. Run node --test tests/session.browser.mjs with Playwright available. Test-only origins are excluded from the final image builds.

### Approved production-mode build inputs

- `NEXT_PUBLIC_API_URL=https://api.floricraft.ru/api`
- `NEXT_PUBLIC_STRAPI_BASE_URL=https://admin.floricraft.ru`
- `NEXT_PUBLIC_STRAPI_URL=https://admin.floricraft.ru/api`
- `NEXT_PUBLIC_YGEO_API_URL=https://geocode-maps.yandex.ru/1.x`
- `NEXT_PUBLIC_YMAPS_API_KEY=inactive-qa`

The map value is deliberately inactive for QA. The caller approved these public endpoints and an inactive placeholder. A clean local clone was checked out detached at the source above. BuildKit used the digest-pinned Node and Alpine bases in Dockerfile, npm ci and isolated compilation with --network=none. Separate docker buildx build --platform linux/ARCH --provenance=mode=max --load invocations set the OCI revision and source labels and used the listed five public arguments. Verified all five values in both build records and emitted browser chunks, with no loopback API fixture in those assets. Changing any public build argument requires a new build, digest and scan. Live maps and public API/Strapi reachability are outside this test.

### Exact local artifacts and scans

BuildKit provenance and OCI revision labels use the source SHA above. Checked each saved archive's index, descriptor, native platform manifest, config, layers and in-toto subject hashes, plus the two pinned materials. Matched each image config digest to the corresponding Trivy ImageID and ran the exact local indices. Each index contains one platform and its attestation. The local builder host is ARM64. These are unsigned local SLSA statements. Registry signing, promotion and production authorization are separate.

#### linux/amd64

| Evidence | Digest |
| --- | --- |
| OCI index | `sha256:d47e7276e2a6b40e6e99701728f9a44fb3e359e664d6ea8e30a205d2ee2913d4` |
| Platform manifest | `sha256:1750365a5a06d4215f000909ba3da3cd9ff5069a0cdd5701ab4c93db1f57b039` |
| Image config | `sha256:28f3362be9e14a98e8137614aabeacf20208ad297f9f85f3eb2ecd48da8d367c` |
| BuildKit attestation manifest | `sha256:35ff9b7afb7c9918770108d8a875766c21428f44cc696d2c1927b68c30fbc46a` |
| docker save SHA-256 | `a7b43fa8c6097f8535c21fe153e0b9dc52aada528dc5e26d40499d58f80b1bbb` |
| Trivy JSON SHA-256 | `321cdee632620fd86247e8d4cbe0126cec02d33fc6f88b5a32508980d1fd17fa` |

#### linux/arm64

| Evidence | Digest |
| --- | --- |
| OCI index | `sha256:0ffe3d060fdda19d76257de5e56377622dac435de051ef15b5a21bd5c79380dc` |
| Platform manifest | `sha256:beffdcb0987b1cabedf2f7c8a329c1b00f2ac8d5cc0d69e2198404c3dff025c0` |
| Image config | `sha256:491e391b4be89a79f3cc83be15350368b7ad585aa6e7f38b5f8cd746e152b2ce` |
| BuildKit attestation manifest | `sha256:a4af47c32e46d6891cd76fda386a96e7c5e61d39012043080ef39997ad0f08b0` |
| docker save SHA-256 | `f88b45694ba2b51ffd91833e3ce8ca394c4f0dcee902c5e7de720cd4ae27dbc9` |
| Trivy JSON SHA-256 | `7887db9e716b9423983c78bbee69b16aecc8e774bdddaa5e74cebd20de65ab37` |

Trivy 0.77.0, DB v2, updated **2026-12-28 19:13:12 UTC**. Fresh DB volume. Offline image scans of both exact archives with --input, --list-all-pkgs, --skip-db-update and JSON output. Vulnerability and secret scanners enabled. No severity exclusions, ignore file or unfixed filtering. Each scan returned **0 Critical, 0 High, 0 Medium, 0 Low, 0 secrets**. Trivy recognized 18 Alpine packages and 18 Node records. Alpine 3.25.1 triggered a missing EOL-list warning. Verify [branch support](https://alpinelinux.org/releases/) separately. No finding was waived.

Both final images ran without network, nonroot UID 65532, read-only root, dropped capabilities, no-new-privileges and tmpfs. Node v24.24.0 and Next 16.5.3 served /api/health, /profile, /auth, /cart, /cart/order with HTTP 200. Sharp PNG resize and cache write passed. Stop returned 143 without OOM. ARM64 native. AMD64 under Rosetta on this host. No new native AMD64 or proxy drain certification. Prior active-request test evidence is historical. Chromium fetched the new approved-origin artifacts through an isolated loopback bridge and intercepted the approved API origin. Both platforms retained the cart across reloads, displayed disabled pickup and delivery controls and sent zero order requests. A test proxy cleanup race was corrected by waiting for pending resource handlers before removing the container. Both final targeted cases exited cleanly.

### Vendored tar review

The installed [Next 16.5.3 source tag](https://github.com/vercel/next.js/blob/v16.5.3/packages/next/package.json) declares tar 7.5.11. Its compiled extractor matched the tagged file byte-for-byte, SHA-256 `afc929b535e65468c4891a31b2243f3e6a24874707135b8e183ddc4e7cabba77`. The [upstream packaging task](https://github.com/vercel/next.js/blob/v16.5.3/packages/next/taskfile.js) compiles tar into Next. The versionless package metadata explains the gap in lockfile and image inventory. Matching the [GitHub advisory ranges](https://api.github.com/advisories?ecosystem=npm&affects=tar%407.5.11&per_page=100) against 7.5.11 yielded 19 advisories, including [Critical CVE-2026-59873](https://github.com/advisories/GHSA-23hp-3jrh-7fpw), 15 High and 3 Medium. These are version matches. The Critical affects archive parsing and decompression. Versionless vendored JS is outside normal npm and package-manifest coverage. The toolchain itself continues to require advisory monitoring. No storefront path feeding customer archives to this extractor was found.

Only the SWC installer imports this vendored module in the reviewed Next JS distribution. Both the downloader and extractor are excluded from the standalone output before the runtime COPY. Examined all seven layers per platform, including files underneath later layers, for the compiled tar directory, downloader, direct tar package, npm and references to next/dist/compiled/tar. All absent. Standalone startup and cart routes work without them. The dependency remains in the builder. Keep locked installation, no untrusted archive inputs, isolated compilation, and explicit security-owner review of builder reachability. Re-evaluate the exclusion at every Next update. Require a vendor release with a fixed bundle and verify it before dropping the exclusion. No blanket npm override or vulnerability suppression.

The native ARM64 and emulated AMD64 runs used the isolated approved-origin images only for health, image resizing, server routes and guest checkout. Real two-account Django traffic used the HTTPS test build. No signed release provenance or native AMD64 result is asserted.

### Gate and coordination

Independent targeted QA remains mandatory on this source and these digests. Require native AMD64 on the exact manifest, trusted HTTPS through FC-IR-10, disposable restricted PostgreSQL fixtures, and independent cross-account, expiry, logout and PR #8 replay verification. Coordinate migration 0006 and minimum runtime grants with FC-IR-05/07, drain legacy cookie verifiers, and check the same signing configuration and authoritative primary across replicas. Require explicit security-owner disposition of remaining builder exposure, staged public CMS reachability and egress, QA map configuration and artifact signing before promotion. The map placeholder is inactive. Preserve sync ingress and ownership review. No payment or checkout changes, registry publication, merge or deployment authorized here.
