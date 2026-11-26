// Security pieces that need no database.
import { test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createApp } from "../app.js";
import { loadConfig } from "../config/security.js";
import { hashPassword, verifyPassword } from "../services/password.js";
import { scopeToShop } from "../services/shopScope.js";
import { validateShop } from "../validation/validateShop.js";

test("passwords: salted hash, never the plain text, verifies only the right one", async () => {
  const a = await hashPassword("correct horse battery");
  const b = await hashPassword("correct horse battery");
  assert.notEqual(a, b, "same password must give different hashes (random salt)");
  assert.match(a, /^scrypt\$32768\$8\$3\$/);
  assert.doesNotMatch(a, /correct/);
  assert.equal(await verifyPassword("correct horse battery", a), true);
  assert.equal(await verifyPassword("Correct horse battery", a), false);
  assert.equal(await verifyPassword("x", "not-a-hash"), false);
  assert.equal(await verifyPassword("x", undefined), false);
});

test("config: safe development defaults", () => {
  const c = loadConfig({});
  assert.equal(c.host, "127.0.0.1");
  assert.equal(c.cookieSecure, false);
  assert.ok(c.allowedOrigins.includes("http://localhost:5173"));
});

test("config: production requires APP_ORIGIN and turns on Secure cookies", () => {
  assert.throws(() => loadConfig({ NODE_ENV: "production" }), /APP_ORIGIN/);
  const c = loadConfig({ NODE_ENV: "production", APP_ORIGIN: "https://shop.example.com/" });
  assert.equal(c.cookieSecure, true);
  assert.equal(c.cookieName, "__Host-bp_session");
  assert.deepEqual(c.allowedOrigins, ["https://shop.example.com"]);
  assert.throws(() => loadConfig({ SESSION_TTL_DAYS: "0" }));
  assert.throws(() => loadConfig({ SESSION_TTL_DAYS: "365" }));
});

test("the app cannot be built with unprotected data routes", () => {
  assert.throws(() => createApp({ Transaction: {}, isDbConnected: () => true }), /account models/);
});

test("scopeToShop refuses a missing shop and always overrides shopId", async () => {
  assert.throws(() => scopeToShop({}, undefined), /shopId/);
  assert.throws(() => scopeToShop({}, null), /shopId/);
  const mine = new mongoose.Types.ObjectId();
  const theirs = new mongoose.Types.ObjectId();
  const seen = {};
  const scoped = scopeToShop(
    { create: (d) => (seen.create = d), find: (f) => (seen.find = f), aggregate: (p) => (seen.aggregate = p) },
    mine
  );
  scoped.create({ total: 1, shopId: theirs });
  scoped.find({ shopId: theirs });
  scoped.aggregate([{ $match: { total: 1 } }]);
  assert.equal(seen.create.shopId, mine);
  assert.equal(seen.find.shopId, mine);
  assert.deepEqual(seen.aggregate[0], { $match: { shopId: mine } });
});

test("shop validation keeps only known fields and sets India defaults", () => {
  const r = validateShop({ name: "  Sharma Store ", category: "kirana", ownerId: "someone-else", _id: "x" });
  assert.equal(r.ok, true);
  assert.equal(r.value.name, "Sharma Store");
  assert.equal(r.value.currency, "INR");
  assert.equal(r.value.timezone, "Asia/Kolkata");
  assert.equal(r.value.language, "en");
  assert.equal("ownerId" in r.value, false);
  assert.equal("_id" in r.value, false);
});

test("shop validation rejects bad values", () => {
  const r = validateShop({
    name: "A",
    category: "casino",
    phone: "12ab",
    email: "nope",
    language: "fr",
    currency: "USD",
    timezone: "Mars/Base",
    address: { pincode: "012345", city: { $ne: null } }
  });
  assert.equal(r.ok, false);
  assert.deepEqual(Object.keys(r.errors).sort(), ["category", "city", "currency", "email", "language", "name", "phone", "pincode", "timezone"]);
});
