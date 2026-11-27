// The API as a request handler for serverless hosting (Vercel). Local use starts index.js instead.
// Settings come from the host's environment; no .env file is read here.
import { createApp } from "./app.js";
import { connectDatabase, isDatabaseConnected } from "./config/database.js";
import { loadConfig } from "./config/security.js";
import { ALL_MODELS } from "./models/all.js";
import { Product } from "./models/Product.js";
import { Session } from "./models/Session.js";
import { Shop } from "./models/Shop.js";
import { StockMovement } from "./models/StockMovement.js";
import { Transaction } from "./models/Transaction.js";
import { User } from "./models/User.js";
import { assertValidTimeZone, DEFAULT_TIME_ZONE } from "./services/businessDay.js";

/** The host's settings, with safe defaults for a public HTTPS address behind one proxy. */
export function serverlessEnv(source) {
  const env = { ...source };
  env.NODE_ENV ||= "production";
  env.TRUST_PROXY ||= "1";
  if (!env.APP_ORIGIN && env.VERCEL_PROJECT_PRODUCTION_URL) env.APP_ORIGIN = `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return env;
}

async function start() {
  const env = serverlessEnv(process.env);
  const timeZone = env.BUSINESS_TIMEZONE || DEFAULT_TIME_ZONE;
  assertValidTimeZone(timeZone);
  const config = loadConfig(env);
  if (!isDatabaseConnected()) await connectDatabase(env.MONGODB_URI);
  // Unique indexes must exist before the first write is accepted.
  await Promise.all(ALL_MODELS.map((model) => model.init()));
  return createApp({ Transaction, isDbConnected: isDatabaseConnected, timeZone, models: { User, Shop, Session, Product, StockMovement }, config });
}

let ready; // one start per running instance, shared by its requests

export default async function handler(req, res) {
  let app;
  try {
    app = await (ready ??= start());
  } catch (err) {
    ready = undefined; // the next request tries again
    console.error("Startup failed:", err.message);
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ success: false, error: "The server is not set up or cannot reach its database." }));
    return;
  }
  app(req, res);
}
