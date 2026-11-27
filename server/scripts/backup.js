// Backup and restore of the database named in MONGODB_URI (server/.env), without extra tools.
//   node scripts/backup.js                      writes ../backups/<database>-<date-time>/
//   node scripts/backup.js restore <folder> <new-database-name>
// Restore only ever writes into an EMPTY database, so it cannot overwrite anything.
// Backups contain password hashes and customer details: keep them private (Git ignores backups/).
import "dotenv/config";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";

const { EJSON } = mongoose.mongo.BSON;
const [command, folder, target] = process.argv.slice(2);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "backups");

async function backup() {
  await mongoose.connect(process.env.MONGODB_URI);
  const { db } = mongoose.connection;
  const out = join(root, `${db.databaseName}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}`);
  mkdirSync(out, { recursive: true });
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) {
    const docs = await db.collection(name).find({}, { promoteValues: false }).toArray();
    writeFileSync(join(out, `${name}.json`), EJSON.stringify(docs, { relaxed: false }));
    writeFileSync(join(out, `${name}.indexes.json`), EJSON.stringify(await db.collection(name).indexes(), { relaxed: false }));
    console.log(`${name}: ${docs.length}`);
  }
  console.log(`Backup written to ${out}`);
}

async function restore() {
  if (!folder || !target || !/^[A-Za-z0-9_-]{1,40}$/.test(target)) throw new Error("Use: node scripts/backup.js restore <folder> <new-database-name>");
  await mongoose.connect(process.env.MONGODB_URI, { dbName: target });
  const { db } = mongoose.connection;
  if ((await db.listCollections().toArray()).length) throw new Error(`"${target}" already has data. Nothing was written.`);
  const from = resolve(folder);
  const load = (file) => EJSON.parse(readFileSync(join(from, file), "utf8"), { relaxed: false });
  for (const file of readdirSync(from).filter((f) => f.endsWith(".indexes.json"))) {
    const name = file.replace(".indexes.json", "");
    await db.createCollection(name);
    const docs = load(`${name}.json`);
    if (docs.length) await db.collection(name).insertMany(docs);
    for (const { key, v: _v, ns: _ns, name: indexName, ...options } of load(file)) {
      if (indexName === "_id_") continue;
      const plain = Object.fromEntries(Object.entries(key).map(([k, v]) => [k, Number(v)]));
      await db.collection(name).createIndex(plain, { ...JSON.parse(EJSON.stringify(options, { relaxed: true })), name: indexName });
    }
    console.log(`restored ${name}: ${docs.length}`);
  }
  console.log(`Restored into database "${target}". Point MONGODB_URI at it only after checking it.`);
}

try {
  if (command === undefined) await backup();
  else if (command === "restore") await restore();
  else throw new Error("Use: node scripts/backup.js [restore <folder> <new-database-name>]");
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
