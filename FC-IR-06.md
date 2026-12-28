# FC-IR-06 frontend review

Release gate pending. Scope is the frontend at 2a0cf756c856c1963aa6384cb01f17d95fbd814f plus this change. No incident attribution.

## Findings and inventory

- Critical dependency exposure in package-lock.json. Next 16.1.6 had RSC denial of service, cache and Server Action origin advisories. No application-defined Server Actions found. React and React DOM 19.2.0 moved together to 19.2.9 and Next to 16.5.3. The framework bundles RSC code. npm audit alone cannot establish exploitability. See [Next advisories](https://github.com/vercel/next.js/security/advisories) and [React RSC advisory](https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components).
- npm registry audit initially counted 4 critical (next, request, cross-spawn, form-data), 23 high, 6 moderate and 1 low packages. Removed unused cn and axios, refreshed transitives and scoped minimatch override to formatting tooling. Final audit zero. Reproduce detailed GHSA inventory with npm audit --json on both locks.
- High in app/api/categories/sync/route.ts and src/pages/home/model/index.model.ts. Missing secret previously authorized POST and page views triggered writes. Schedule trusted POST /api/categories/sync with x-sync-secret after catalog changes. Include express-delivery separately if required by the CMS. Route now fails closed and masks upstream errors. Strapi fetch rejects redirects. Rate limit and restrict this route at ingress.
- High conditional risk in middleware.ts and src/entities/{user,order,cart}/api. Browser-controlled user_id drives routing and requests. Verify backend session binding and per-object authorization with two staging accounts before release. Secure Lax cookies remain JS-readable. Private reads bypass caching. Backend-issued HttpOnly sessions require coordination.
- High in src/pages/order/ui and src/pages/home/components/HomeClient/ui. Payment navigation assumes YooKassa returns https://yoomoney.ru. Verify provider redirects before release. CMS links require HTTPS and isolate opener but still permit phishing destinations. app/layout.tsx includes trusted inline analytics and third-party scripts with page access. Review consent, script trust and CSP before enforcing a policy.
- Medium in next.config.ts. Removed localhost and image redirects. Verify both HTTPS image hosts and CMS loader paths. Restrict outbound access to approved services.
- High in Dockerfile. Removed production defaults, isolated build network during compilation and reduced writable runtime paths. Root-owned standalone output runs as node. Refresh digest and rescan regularly.

## Deployment example

Use compose.fc.yml on Linux AMD64 with an existing isolated proxy network named proxy. Terminate TLS at the proxy, overwrite forwarding headers and Host, route to frontend:3000 and probe GET /api/health for liveness. Check catalog readiness independently. Only expose the proxy. Use separate staging DNS and HTTPS endpoints reachable by browser and SSR. Pass the five NEXT_PUBLIC values listed in Compose at build time from environment-specific CI variables. Restrict the public maps key by domain. Inject only CATEGORY_SYNC_SECRET at runtime from a secret store. Use a random header-safe value shared with the trusted caller and CMS. Redact headers from logs. Cache and tmp are ephemeral. Check ISR writes under read-only operation before rollout.

## Verification

Clean npm ci --ignore-scripts, TypeScript, production build, 17 existing tests and diff whitespace passed. Lint reported 33 errors and 24 warnings including formatting and React hooks. No live checkout or account tests. Standalone smoke used temporary loopback fixtures. To repeat with the stricter fixture run node tests/mock-api.mjs, build with API and Strapi URLs http://127.0.0.1:17861/api and corresponding origin as base. Start node .next/standalone/server.js with HOSTNAME=127.0.0.1 on PORT=17863 with CATEGORY_SYNC_SECRET=fc_test_only and 17864 with empty secret. Run FC_SMOKE=1 node --test tests/security.test.mjs. Static chunks checked for sync key name and synthetic value. Runtime-only injection cannot prove Docker context exclusion. Verify synthetic .env and .npmrc canaries in CI across layers and build context.

AMD64 Docker build succeeded with loopback public values. Network-disabled read-only container returned 200 on health as UID 1000, could write cache and lacked write access to server.js. Manifest also lists ARM64. ARM64 execution pending. Docker Scout required authentication for base scan. Require a completed image scan before promotion.
