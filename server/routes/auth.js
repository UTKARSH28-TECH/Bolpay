import { Router } from "express";
import { createRateLimits } from "../middleware/rateLimits.js";
import { dummyHash, hashPassword, verifyPassword } from "../services/password.js";
import { publicShop, publicUser } from "../services/publicViews.js";
import { clearSessionCookie, revokeSession, startSession } from "../services/session.js";
import { validateLogin, validatePasswordChange, validateRegistration } from "../validation/validateAccount.js";

const DUPLICATE = "An account may already exist for this email. Try signing in.";
const BAD_LOGIN = "Email or password is incorrect.";

export function createAuthRouter({ User, Shop, Session, isDbConnected, config, authenticate }) {
  const router = Router();
  const limits = createRateLimits(config);
  const requireDb = (_req, res, next) =>
    isDbConnected() ? next() : res.status(503).json({ success: false, error: "Database is unavailable. Please try again shortly." });
  const invalid = (res, errors) => res.status(400).json({ success: false, error: "Please check the highlighted fields.", fields: errors });

  // Express 5 passes errors from async handlers to the error handler.
  router.post("/register", limits.register, requireDb, async (req, res) => {
    const input = validateRegistration(req.body);
    if (!input.ok) return invalid(res, input.errors);
    const { name, email, password } = input.value;
    if (await User.exists({ email })) return res.status(409).json({ success: false, error: DUPLICATE });

    let user;
    try {
      user = await User.create({ name, email, passwordHash: await hashPassword(password) });
    } catch (err) {
      if (err.code === 11000) return res.status(409).json({ success: false, error: DUPLICATE }); // lost a race
      throw err;
    }
    await revokeSession({ req, Session, config });
    await startSession({ res, Session, userId: user._id, config });
    res.status(201).json({ success: true, user: publicUser(user), shop: null });
  });

  router.post("/login", ...limits.login, requireDb, async (req, res) => {
    const input = validateLogin(req.body);
    if (!input.ok) return res.status(400).json({ success: false, error: input.errors.form });
    const { email, password } = input.value;

    const user = await User.findOne({ email }).select("+passwordHash");
    const matches = await verifyPassword(password, user?.passwordHash ?? (await dummyHash));
    // One message for unknown email, wrong password and disabled account.
    if (!user || !matches || user.status !== "active") return res.status(401).json({ success: false, error: BAD_LOGIN });

    await revokeSession({ req, Session, config }); // a new sign-in always gets a new token
    await startSession({ res, Session, userId: user._id, config });
    const shop = user.shopId ? await Shop.findById(user.shopId) : null;
    res.json({ success: true, user: publicUser(user), shop: publicShop(shop) });
  });

  // Succeeds even without a valid session, so a stale cookie can always be cleared.
  router.post("/logout", requireDb, async (req, res) => {
    await revokeSession({ req, Session, config });
    clearSessionCookie(res, config);
    res.json({ success: true });
  });

  router.get("/me", authenticate, (req, res) => {
    res.json({ success: true, user: publicUser(req.auth.user), shop: publicShop(req.auth.shop) });
  });

  // Changing the password signs out every other browser.
  router.post("/password", limits.password, authenticate, async (req, res) => {
    const input = validatePasswordChange(req.body);
    if (!input.ok) return invalid(res, input.errors);
    const user = await User.findById(req.auth.user._id).select("+passwordHash");
    if (!(await verifyPassword(input.value.currentPassword, user.passwordHash))) {
      // 400, not 401: the session is fine, only this field is wrong.
      return invalid(res, { currentPassword: "That is not your current password." });
    }
    await User.updateOne({ _id: user._id }, { passwordHash: await hashPassword(input.value.newPassword) });
    await Session.deleteMany({ userId: user._id });
    await startSession({ res, Session, userId: user._id, config });
    res.json({ success: true });
  });

  return router;
}
