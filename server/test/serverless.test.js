// The serverless handler: used on hosting such as Vercel.
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import mongoose from "mongoose";
import handler, { serverlessEnv } from "../serverless.js";

test("hosting defaults are secure and never replace what was set", () => {
  const env = serverlessEnv({ VERCEL_PROJECT_PRODUCTION_URL: "bolpay.example.app" });
  assert.deepEqual([env.NODE_ENV, env.TRUST_PROXY, env.APP_ORIGIN], ["production", "1", "https://bolpay.example.app"]);
  const own = serverlessEnv({ APP_ORIGIN: "https://shop.example.com", TRUST_PROXY: "2", VERCEL_PROJECT_PRODUCTION_URL: "x.app" });
  assert.deepEqual([own.APP_ORIGIN, own.TRUST_PROXY], ["https://shop.example.com", "2"]);
});

const uri = process.env.MONGODB_TEST_URI;

test("the handler answers 503 until it is set up, then serves the API", { skip: uri ? false : "MONGODB_TEST_URI not set" }, async () => {
  const saved = { ...process.env };
  const server = http.createServer(handler).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const origin = "https://bolpay.example.app";
  const post = (path, body, from = origin) => fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json", Origin: from }, body: JSON.stringify(body) });
  try {
    delete process.env.MONGODB_URI;
    process.env.APP_ORIGIN = origin;
    const unset = await fetch(`${base}/api/health`);
    assert.equal(unset.status, 503);
    assert.equal((await unset.json()).success, false);

    const target = new URL(uri);
    target.pathname = `/bolpay_test_serverless_${Date.now()}`;
    process.env.MONGODB_URI = target.href;
    assert.equal((await fetch(`${base}/api/health`)).status, 200);
    const account = { name: "Asha", email: "asha@example.test", password: "a-long-test-password" };
    assert.equal((await post("/api/auth/register", account, "https://evil.example")).status, 403);
    const registered = await post("/api/auth/register", account);
    assert.equal(registered.status, 201);
    assert.match(registered.headers.get("set-cookie"), /^__Host-bp_session=.*Secure/);
    assert.equal((await fetch(`${base}/api/products`)).status, 401);
  } finally {
    server.close();
    if (mongoose.connection.name?.startsWith("bolpay_test_")) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
    process.env = saved;
  }
});
