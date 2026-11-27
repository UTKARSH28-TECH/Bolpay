import "dotenv/config";
import { connectDatabase, isDatabaseConnected } from "./config/database.js";
import { loadConfig } from "./config/security.js";
import mongoose from "mongoose";
import { Counter } from "./models/Counter.js";
import { Customer } from "./models/Customer.js";
import { LedgerEntry } from "./models/LedgerEntry.js";
import { Expense } from "./models/Expense.js";
import { Purchase } from "./models/Purchase.js";
import { Supplier } from "./models/Supplier.js";
import { SupplierEntry } from "./models/SupplierEntry.js";
import { Product } from "./models/Product.js";
import { Session } from "./models/Session.js";
import { Shop } from "./models/Shop.js";
import { StockMovement } from "./models/StockMovement.js";
import { Transaction } from "./models/Transaction.js";
import { User } from "./models/User.js";
import { createApp } from "./app.js";
import { assertValidTimeZone, DEFAULT_TIME_ZONE } from "./services/businessDay.js";

const PORT = process.env.PORT || 5000;
const TIME_ZONE = process.env.BUSINESS_TIMEZONE || DEFAULT_TIME_ZONE;

try {
  assertValidTimeZone(TIME_ZONE);
} catch {
  console.error(`Startup failed: BUSINESS_TIMEZONE "${TIME_ZONE}" is not a valid IANA time zone (e.g. Asia/Kolkata).`);
  process.exit(1);
}

let config;
try {
  config = loadConfig(process.env);
  await connectDatabase(process.env.MONGODB_URI);
  // Unique indexes (email, SKU, barcode) must exist before the first request is accepted.
  await Promise.all([User, Shop, Session, Transaction, Product, StockMovement, Counter, Customer, LedgerEntry, Supplier, SupplierEntry, Purchase, Expense].map((model) => model.init()));
  console.log("MongoDB connected.");
  const { setName } = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!setName) console.warn("Checkout will not work: MongoDB is not a replica set (see MONGODB_REPLICA_SET_SETUP.md).");
} catch (err) {
  console.error("Startup failed:", err.message);
  process.exit(1);
}

const app = createApp({
  Transaction,
  isDbConnected: isDatabaseConnected,
  timeZone: TIME_ZONE,
  models: { User, Shop, Session, Product, StockMovement },
  config
});
app.listen(PORT, config.host, () => {
  console.log(`BolPay server running on http://${config.host}:${PORT} (business day: ${TIME_ZONE})`);
});
