import { ipKeyGenerator, rateLimit } from "express-rate-limit";

/** Counters are held in memory: they reset on restart and are not shared between server instances. */
export function createRateLimits({ rateLimits }) {
  const limiter = (limit, extra) =>
    rateLimit({
      windowMs: rateLimits.windowMs,
      limit,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      message: { success: false, code: "RATE_LIMITED", error: "Too many attempts. Please wait a few minutes and try again." },
      ...extra
    });
  const email = (req) => (typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase().slice(0, 254) : "");
  const failuresOnly = { skipSuccessfulRequests: true };

  return {
    login: [
      limiter(rateLimits.loginPerIp, failuresOnly),
      limiter(rateLimits.loginPerAccount, { ...failuresOnly, keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${email(req)}` })
    ],
    register: limiter(rateLimits.registerPerIp),
    password: limiter(rateLimits.loginPerAccount, failuresOnly)
  };
}
