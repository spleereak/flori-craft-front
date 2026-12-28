import { createServer } from "node:http";

createServer((req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.method === "POST") {
    if (req.headers["x-sync-secret"] !== "fc_test_only") {
      res.writeHead(401).end();
      return;
    }
    res.end(JSON.stringify({ data: { processed: 0 } }));
    return;
  }
  if (req.url.includes("/feature")) {
    res.writeHead(404).end();
    return;
  }
  res.end(
    JSON.stringify(
      req.url.includes("bouquets") ? [] : { categories: [], data: [] }
    )
  );
}).listen(17861, "127.0.0.1");
