import assert from "node:assert/strict";
import test from "node:test";

const site = "http://127.0.0.1:17863";
const sync = (origin, secret) =>
  fetch(origin + "/api/categories/sync", {
    method: "POST",
    headers: secret ? { "x-sync-secret": secret } : {},
  });

test(
  "isolated production server",
  { skip: !process.env.FC_SMOKE },
  async () => {
    assert.equal((await fetch(site + "/api/health")).status, 200);
    assert.equal((await fetch(site)).status, 200);
    assert.equal((await sync(site)).status, 401);
    assert.equal((await sync(site, "wrong")).status, 401);
    assert.equal((await sync("http://127.0.0.1:17864")).status, 401);
    assert.equal((await sync(site, "fc_test_only")).status, 200);
    const local = encodeURIComponent("http://localhost/private");
    assert.equal(
      (await fetch(site + "/_next/image?url=" + local + "&w=640&q=75")).status,
      400
    );
  }
);
