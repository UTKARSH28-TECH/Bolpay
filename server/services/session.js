import { createHash, randomBytes } from "node:crypto";

export const hashToken = (token) => createHash("sha256").update(token).digest("hex");

export function readSessionToken(req, cookieName) {
  for (const part of (req.headers.cookie || "").split(";")) {
    const [name, ...value] = part.trim().split("=");
    if (name === cookieName) {
      const token = value.join("=");
      return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null; // 32 random bytes, base64url
    }
  }
  return null;
}

const cookieOptions = (config) => ({ httpOnly: true, secure: config.cookieSecure, sameSite: "lax", path: "/" });

export async function startSession({ res, Session, userId, config }) {
  const token = randomBytes(32).toString("base64url");
  await Session.create({ tokenHash: hashToken(token), userId, expiresAt: new Date(Date.now() + config.sessionTtlMs) });
  res.cookie(config.cookieName, token, { ...cookieOptions(config), maxAge: config.sessionTtlMs });
}

/** Revokes the session named by the request's cookie, if there is one. */
export async function revokeSession({ req, Session, config }) {
  const token = readSessionToken(req, config.cookieName);
  if (token) await Session.deleteOne({ tokenHash: hashToken(token) });
}

export const clearSessionCookie = (res, config) => res.clearCookie(config.cookieName, cookieOptions(config));
