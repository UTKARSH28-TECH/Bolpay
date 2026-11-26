// How save responses are turned into results and messages (fetch is faked).
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { saveTransaction, SaleError } from "./transactions.js";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});
const answer = (status, body) => {
  globalThis.fetch = async () => ({ ok: status < 400, status, json: async () => body });
};
const failure = async () => {
  try {
    await saveTransaction({});
  } catch (e) {
    assert.ok(e instanceof SaleError);
    return e;
  }
  assert.fail("expected an error");
};

test("a new sale and a repeated one both succeed, and are told apart", async () => {
  answer(201, { success: true, transaction: { _id: "a" } });
  assert.deepEqual(await saveTransaction({}), { transaction: { _id: "a" }, repeated: false });
  answer(200, { success: true, repeated: true, transaction: { _id: "a" } });
  assert.equal((await saveTransaction({})).repeated, true);
});

test("a lost connection says that saving again is safe", async () => {
  globalThis.fetch = async () => {
    throw new TypeError("network");
  };
  assert.match((await failure()).message, /not be recorded twice/);
});

test("price changes and reused keys keep their code and details", async () => {
  answer(409, { success: false, code: "PRICE_CHANGED", error: "A price has changed.", items: [{ unitPrice: 12 }] });
  const price = await failure();
  assert.deepEqual([price.code, price.message, price.data.items[0].unitPrice], ["PRICE_CHANGED", "A price has changed.", 12]);
  answer(409, { success: false, code: "IDEMPOTENCY_KEY_REUSED", error: "Already saved.", transaction: { total: 10 } });
  assert.equal((await failure()).code, "IDEMPOTENCY_KEY_REUSED");
});

test("other failures get plain messages without server details", async () => {
  for (const [status, pattern] of [[401, /sign-in has ended/], [503, /database is unavailable/i], [400, /rejected/], [500, /Could not save/]]) {
    answer(status, { success: false, error: "internal detail" });
    const error = await failure();
    assert.match(error.message, pattern);
    assert.doesNotMatch(error.message, /internal detail/);
  }
});
