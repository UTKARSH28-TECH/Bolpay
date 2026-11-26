import "dotenv/config";
import { connectDatabase, isDatabaseConnected } from "./config/database.js";
import { Transaction } from "./models/Transaction.js";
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

try {
  await connectDatabase(process.env.MONGODB_URI);
  console.log("MongoDB connected.");
} catch (err) {
  console.error("Startup failed:", err.message);
  process.exit(1);
}

createApp({ Transaction, isDbConnected: isDatabaseConnected, timeZone: TIME_ZONE }).listen(PORT, () => {
  console.log(`BolPay server running on http://localhost:${PORT} (business day: ${TIME_ZONE})`);
});
