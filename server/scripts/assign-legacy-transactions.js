// Assigns pre-account transactions to the shop of one user. Preview by default.
//
//   node scripts/assign-legacy-transactions.js --email you@example.com            preview only
//   node scripts/assign-legacy-transactions.js --email you@example.com --apply    back up, then assign
//   node scripts/assign-legacy-transactions.js --revert backups/<file>.json       undo an --apply
import "dotenv/config";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import mongoose from "mongoose";
import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { Shop } from "../models/Shop.js";
import { Transaction } from "../models/Transaction.js";
import { User } from "../models/User.js";
import { assignTransactions, findUnowned, unassignTransactions } from "../services/legacyMigration.js";

const { EJSON } = mongoose.mongo.BSON;
const BACKUP_DIR = fileURLToPath(new URL("../backups/", import.meta.url)); // ignored by Git

async function main() {
  const { values } = parseArgs({ options: { email: { type: "string" }, apply: { type: "boolean" }, revert: { type: "string" } } });
  if (!values.email === !values.revert) throw new Error("Give either --email <address> (optionally with --apply) or --revert <backup file>.");

  await connectDatabase(process.env.MONGODB_URI);
  const collection = Transaction.collection;
  console.log(`Database: ${mongoose.connection.name}`);

  if (values.revert) {
    const backup = EJSON.parse(await readFile(values.revert, "utf8"), { relaxed: false });
    const count = await unassignTransactions(collection, backup.transactions.map((t) => t._id), backup.shopId);
    console.log(`Removed the shop from ${count} of ${backup.transactions.length} transactions.`);
    return;
  }

  const user = await User.findOne({ email: values.email.trim().toLowerCase() });
  const shop = user?.shopId && (await Shop.findById(user.shopId));
  if (!shop) throw new Error("No account with a finished shop setup has that email. Register and complete onboarding first.");

  const unowned = await findUnowned(collection);
  const total = unowned.reduce((sum, t) => sum + (t.total ?? 0), 0);
  console.log(`${unowned.length} transactions have no shop (total ₹${total}). Target shop: "${shop.name}".`);
  if (!values.apply) return console.log("Preview only, nothing was changed. Add --apply to assign them.");
  if (unowned.length === 0) return console.log("Nothing to do.");

  await mkdir(BACKUP_DIR, { recursive: true });
  const file = `${BACKUP_DIR}transactions-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  await writeFile(file, EJSON.stringify({ shopId: shop._id, transactions: unowned }, { relaxed: false }, 2), { flag: "wx" });
  console.log(`Backup written: ${file}`);

  const count = await assignTransactions(collection, unowned.map((t) => t._id), shop._id);
  console.log(`Assigned ${count} transactions to "${shop.name}".`);
}

try {
  await main();
} catch (err) {
  console.error("Migration stopped:", err.message);
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
