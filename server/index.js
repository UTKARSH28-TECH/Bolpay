import "dotenv/config";
import { connectDatabase, isDatabaseConnected } from "./config/database.js";
import { loadConfig } from "./config/security.js";
import { Session } from "./models/Session.js";
import { Shop } from "./models/Shop.js";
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
  // The unique email index must exist before the first registration is accepted.
  await Promise.all([User.init(), Shop.init(), Session.init(), Transaction.init()]);
  console.log("MongoDB connected.");
} catch (err) {
  console.error("Startup failed:", err.message);
  process.exit(1);
}

const app = createApp({
  Transaction,
  isDbConnected: isDatabaseConnected,
  timeZone: TIME_ZONE,
  models: { User, Shop, Session },
  config
});
app.listen(PORT, config.host, () => {
  console.log(`BolPay server running on http://${config.host}:${PORT} (business day: ${TIME_ZONE})`);
});
