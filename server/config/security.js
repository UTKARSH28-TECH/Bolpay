// Security settings, read from the environment once at startup.
const DEV_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173", "http://127.0.0.1:4173"];
const DAY_MS = 24 * 60 * 60 * 1000;

export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === "production";
  const origins = (env.APP_ORIGIN || "")
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean);
  if (production && origins.length === 0) {
    throw new Error("APP_ORIGIN must be set in production (the exact address of the web app, e.g. https://shop.example.com).");
  }
  const ttlDays = Number(env.SESSION_TTL_DAYS || 7);
  if (!Number.isFinite(ttlDays) || ttlDays <= 0 || ttlDays > 90) {
    throw new Error("SESSION_TTL_DAYS must be a number of days, more than 0 and at most 90.");
  }
  const hops = Number(env.TRUST_PROXY || 0);
  if (!Number.isInteger(hops) || hops < 0) throw new Error("TRUST_PROXY must be the number of proxies in front of the server (0 or more).");

  return {
    production,
    host: env.HOST || "127.0.0.1",
    allowedOrigins: origins.length ? origins : DEV_ORIGINS,
    sessionTtlMs: ttlDays * DAY_MS,
    trustProxy: hops,
    // The __Host- prefix makes browsers require Secure, Path=/ and no Domain.
    cookieName: production ? "__Host-bp_session" : "bp_session",
    cookieSecure: production,
    rateLimits: {
      windowMs: 15 * 60 * 1000,
      loginPerAccount: 10, // failed attempts per IP and email
      loginPerIp: 50, // failed attempts per IP
      registerPerIp: 10
    }
  };
}
