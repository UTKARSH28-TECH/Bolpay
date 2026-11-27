import express from "express";
import { loadConfig } from "./config/security.js";
import { createAuthenticate, requireShop } from "./middleware/authenticate.js";
import { cors, csrfGuard, securityHeaders } from "./middleware/browserSecurity.js";
import { createAuthRouter } from "./routes/auth.js";
import { createShopRouter } from "./routes/shop.js";
import { createInventoryRouter } from "./routes/inventory.js";
import { createProductsRouter } from "./routes/products.js";
import { createTransactionsRouter } from "./routes/transactions.js";
import { createAnalyticsRouter } from "./routes/analytics.js";
import { DEFAULT_TIME_ZONE } from "./services/businessDay.js";
import { Counter } from "./models/Counter.js";
import { Customer } from "./models/Customer.js";
import { LedgerEntry } from "./models/LedgerEntry.js";
import { createCustomersRouter } from "./routes/customers.js";
import { Purchase } from "./models/Purchase.js";
import { Supplier } from "./models/Supplier.js";
import { SupplierEntry } from "./models/SupplierEntry.js";
import { createPurchasingRouters } from "./routes/purchasing.js";
import { Expense } from "./models/Expense.js";
import { createExpensesRouter } from "./routes/expenses.js";
import { createBusinessRouters } from "./routes/business.js";
import { StockMovement } from "./models/StockMovement.js";

/**
 * `models` is { User, Shop, Session } plus { Product, StockMovement } for the inventory APIs. Tests of the transaction routes may pass `authenticate` instead.
 * One of the two is mandatory: there is no way to build the app with unprotected data routes.
 */
export function createApp({ Transaction, Product, isDbConnected, timeZone = DEFAULT_TIME_ZONE, models, authenticate, checkout, config = loadConfig({}) }) {
  const requireUser = authenticate ?? (models && createAuthenticate({ ...models, isDbConnected, config }));
  if (!requireUser) throw new Error("createApp needs the account models (or an authenticate middleware).");

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", config.trustProxy);
  app.use(securityHeaders, cors(config));
  app.use("/api", csrfGuard(config));
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/health", (_req, res) => {
    const connected = isDbConnected();
    res.status(connected ? 200 : 503).json({ success: connected, database: connected ? "connected" : "disconnected" });
  });

  if (models) {
    app.use("/api/auth", createAuthRouter({ ...models, isDbConnected, config, authenticate: requireUser }));
    app.use("/api/shop", createShopRouter({ ...models, authenticate: requireUser }));
  }
  if (models?.Product && models.StockMovement) {
    app.use("/api/products", requireUser, requireShop, createProductsRouter(models));
    app.use("/api/inventory", requireUser, requireShop, createInventoryRouter(models));
  }
  app.use("/api/transactions", requireUser, requireShop, createTransactionsRouter({
    Transaction,
    Product: Product ?? models?.Product,
    StockMovement: models?.StockMovement ?? StockMovement,
    Counter,
    Customer,
    LedgerEntry,
    isDbConnected,
    timeZone,
    ...checkout // tests may replace the models or the transaction runner
  }));
  if (models) {
    app.use("/api/customers", requireUser, requireShop, createCustomersRouter({ Customer, LedgerEntry, Counter, Transaction, timeZone, ...checkout }));
  }
  if (models?.Product && models.StockMovement) {
    const { suppliers, purchases } = createPurchasingRouters({
      Supplier,
      SupplierEntry,
      Purchase,
      Product: models.Product,
      StockMovement: models.StockMovement,
      Counter,
      Transaction,
      timeZone,
      ...checkout
    });
    app.use("/api/suppliers", requireUser, requireShop, suppliers);
    app.use("/api/purchases", requireUser, requireShop, purchases);
    app.use("/api/expenses", requireUser, requireShop, createExpensesRouter({ Expense, Supplier, Counter, timeZone }));
    const business = createBusinessRouters({
      timeZone,
      models: { Transaction, Product: models.Product, StockMovement: models.StockMovement, Expense, Purchase, Customer, Supplier }
    });
    app.use("/api/insights", requireUser, requireShop, business.insights);
    app.use("/api/reports", requireUser, requireShop, business.reports);
    app.use("/api/assistant", requireUser, requireShop, business.assistant);
  }
  app.use("/api/analytics", requireUser, requireShop, createAnalyticsRouter({ Transaction, isDbConnected, timeZone }));

  app.use((req, res) => res.status(404).json({ success: false, error: "Not found." }));

  // Never leak stack traces or driver messages to the client.
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.type === "entity.parse.failed") return res.status(400).json({ success: false, error: "Request body is not valid JSON." });
    if (err.type === "entity.too.large") return res.status(413).json({ success: false, error: "Request is too large." });
    if (err.name === "CastError") return res.status(404).json({ success: false, error: "Not found." });
    console.error("[server]", err);
    res.status(500).json({ success: false, error: "Something went wrong on the server. Please try again." });
  });

  return app;
}
