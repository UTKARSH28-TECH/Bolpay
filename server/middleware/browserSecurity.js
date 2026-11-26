const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export function securityHeaders(_req, res, next) {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    "Cache-Control": "no-store"
  });
  next();
}

/** CORS headers are sent to listed origins only. Other origins get none, so browsers block them. */
export function cors({ allowedOrigins }) {
  return (req, res, next) => {
    const origin = req.get("origin");
    const allowed = Boolean(origin) && allowedOrigins.includes(origin);
    res.vary("Origin");
    if (allowed) res.set({ "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true" });
    if (req.method !== "OPTIONS") return next();
    if (allowed) res.set({ "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE", "Access-Control-Allow-Headers": "Content-Type" });
    res.sendStatus(204);
  };
}

/**
 * CSRF defence for cookie sessions, on every state-changing request (together with SameSite=Lax):
 *  - a browser's Origin must be listed, and Sec-Fetch-Site must not be cross-site;
 *  - the body must be declared as JSON, which a plain HTML form cannot do.
 */
export function csrfGuard({ allowedOrigins }) {
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const origin = req.get("origin");
    if ((origin && !allowedOrigins.includes(origin)) || req.get("sec-fetch-site") === "cross-site") {
      return res.status(403).json({ success: false, code: "BAD_ORIGIN", error: "This request came from a site that is not allowed." });
    }
    const type = (req.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (type !== "application/json") {
      return res.status(415).json({ success: false, error: "Send requests as application/json." });
    }
    next();
  };
}
