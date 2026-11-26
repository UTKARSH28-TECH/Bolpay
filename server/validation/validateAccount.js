// Registration, sign-in and password change. Only strings are accepted, so query operators cannot slip in.
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const text = (v) => (typeof v === "string" ? v.trim() : "");

export const isEmail = (v) => v.length <= 254 && EMAIL.test(v);

function passwordProblem(password) {
  if (typeof password !== "string" || password.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  return null;
}

const result = (errors, value) => (Object.keys(errors).length ? { ok: false, errors } : { ok: true, value });

export function validateRegistration(body) {
  const errors = {};
  const name = text(body?.name);
  const email = text(body?.email).toLowerCase();
  const password = body?.password;
  if (name.length < 1 || name.length > 60) errors.name = "Enter your name (up to 60 characters).";
  if (!isEmail(email)) errors.email = "Enter a valid email address.";
  const problem = passwordProblem(password);
  if (problem) errors.password = problem;
  else if (password.toLowerCase() === email) errors.password = "Do not use your email as the password.";
  return result(errors, { name, email, password });
}

export function validateLogin(body) {
  const email = text(body?.email).toLowerCase();
  const password = body?.password;
  const ok = email && email.length <= 254 && typeof password === "string" && password && password.length <= PASSWORD_MAX;
  return ok ? { ok: true, value: { email, password } } : { ok: false, errors: { form: "Enter your email and password." } };
}

export function validatePasswordChange(body) {
  const errors = {};
  const { currentPassword, newPassword } = body ?? {};
  if (typeof currentPassword !== "string" || !currentPassword || currentPassword.length > PASSWORD_MAX) {
    errors.currentPassword = "Enter your current password.";
  }
  const problem = passwordProblem(newPassword);
  if (problem) errors.newPassword = problem;
  return result(errors, { currentPassword, newPassword });
}
