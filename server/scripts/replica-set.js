// Local single-node replica set helper. See MONGODB_REPLICA_SET_SETUP.md.
//   node scripts/replica-set.js status                      read only
//   node scripts/replica-set.js init                        one time, after mongod.cfg names rs0
//   node scripts/replica-set.js verify [backup-folder]      tests transactions in a throwaway database
// MONGO_PORT overrides the port (used to rehearse on a temporary server).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import mongoose from "mongoose";

const SET = "rs0";
const host = `127.0.0.1:${process.env.MONGO_PORT || 27017}`;
const { MongoClient } = mongoose.mongo;
const { EJSON } = mongoose.mongo.BSON;
const [command, backupDir] = process.argv.slice(2);

const connect = (query) => new MongoClient(`mongodb://${host}/?${query}`, { serverSelectionTimeoutMS: 8000 }).connect();
const hello = (client) => client.db("admin").command({ hello: 1 });

async function status() {
  const client = await connect("directConnection=true");
  const info = await hello(client);
  console.log(`server ${host}`);
  console.log(`replica set: ${info.setName ?? "none (standalone)"}`);
  console.log(`writable primary: ${info.isWritablePrimary}`);
  await client.close();
}

async function init() {
  const client = await connect("directConnection=true");
  const options = await client.db("admin").command({ getCmdLineOpts: 1 });
  const configured = options.parsed?.replication?.replSetName ?? options.parsed?.replication?.replSet;
  if (configured !== SET) throw new Error(`mongod is not started with replSetName ${SET}. Edit mongod.cfg and restart the service first.`);
  if ((await hello(client)).setName) {
    console.log("Already initiated. Nothing to do.");
  } else {
    await client.db("admin").command({ replSetInitiate: { _id: SET, members: [{ _id: 0, host }] } });
    console.log("Initiated. Waiting for this server to become primary...");
  }
  for (let i = 0; i < 60; i++) {
    if ((await hello(client)).isWritablePrimary) {
      console.log("Primary is ready.");
      return client.close();
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("The server did not become primary within 60 seconds. Check mongod.log.");
}

async function verify() {
  const client = await connect(`replicaSet=${SET}`);
  const info = await hello(client);
  if (info.setName !== SET || !info.isWritablePrimary) throw new Error("Not connected to a writable rs0 primary.");

  const name = `bolpay_rs_check_${Date.now()}`;
  const db = client.db(name);
  const counts = async () => [await db.collection("sales").countDocuments(), (await db.collection("stock").findOne({ _id: 1 })).quantity];
  await db.createCollection("sales");
  await db.collection("stock").insertOne({ _id: 1, quantity: 5 });
  const attempt = (fail) =>
    client.withSession((session) =>
      session.withTransaction(async () => {
        await db.collection("sales").insertOne({ at: new Date() }, { session });
        await db.collection("stock").updateOne({ _id: 1 }, { $inc: { quantity: -2 } }, { session });
        if (fail) throw new Error("forced failure");
      })
    );
  await attempt(true).catch((err) => {
    if (err.message !== "forced failure") throw err;
  });
  const afterRollback = await counts();
  await attempt(false);
  const afterCommit = await counts();
  await db.dropDatabase(); // only the database created above
  const ok = String(afterRollback) === "0,5" && String(afterCommit) === "1,3";
  console.log(`rollback leaves no trace: ${String(afterRollback) === "0,5"}`);
  console.log(`commit applies both writes: ${String(afterCommit) === "1,3"}`);

  let dataOk = true;
  if (backupDir) {
    const manifest = JSON.parse(readFileSync(join(resolve(backupDir), "manifest.json"), "utf8"));
    const source = client.db(manifest.database);
    const sha = async (collection, filter = {}) => {
      const docs = await source.collection(collection).find(filter, { promoteValues: false }).sort({ _id: 1 }).toArray();
      return { count: docs.length, sha256: createHash("sha256").update(EJSON.stringify(docs, { relaxed: false })).digest("hex") };
    };
    for (const [collection, expected] of Object.entries(manifest.collections)) {
      const now = await sha(collection);
      console.log(`${collection}: ${now.count} now, ${expected.count} in backup, ${now.sha256 === expected.sha256 ? "identical" : "different"}`);
    }
    const legacy = await sha("transactions", { shopId: { $exists: false } });
    dataOk = legacy.sha256 === manifest.legacyTransactions.sha256;
    console.log(`historical sales without a shop: ${legacy.count}, ${dataOk ? "unchanged" : "CHANGED"}`);
  }
  await client.close();
  if (!ok || !dataOk) throw new Error("Verification failed.");
  console.log("VERIFIED");
}

const commands = { status, init, verify };
if (!commands[command]) {
  console.error("Use: node scripts/replica-set.js status | init | verify [backup-folder]");
  process.exit(1);
}
try {
  await commands[command]();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
