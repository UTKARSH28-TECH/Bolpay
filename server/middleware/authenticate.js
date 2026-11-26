import { hashToken, readSessionToken } from "../services/session.js";

const unauthenticated = (res) => res.status(401).json({ success: false, code: "UNAUTHENTICATED", error: "Please sign in to continue." });

/** Sets req.auth from the session cookie. Role and shop come from the database, never from the request. */
export function createAuthenticate({ User, Shop, Session, isDbConnected, config }) {
  return async function authenticate(req, res, next) {
    try {
      if (!isDbConnected()) {
        return res.status(503).json({ success: false, error: "Database is unavailable. Please try again shortly." });
      }
      const token = readSessionToken(req, config.cookieName);
      if (!token) return unauthenticated(res);
      const session = await Session.findOne({ tokenHash: hashToken(token), expiresAt: { $gt: new Date() } });
      const user = session && (await User.findById(session.userId));
      if (!user || user.status !== "active") return unauthenticated(res);
      const shop = user.shopId ? await Shop.findById(user.shopId) : null;
      req.auth = { user, shop, shopId: shop?._id ?? null, role: user.role, timeZone: shop?.timezone };
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireShop(req, res, next) {
  if (!req.auth?.shopId) {
    return res.status(403).json({ success: false, code: "SHOP_REQUIRED", error: "Set up your shop first." });
  }
  next();
}
