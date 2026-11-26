import { LogIn } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { Button } from "../components/ui/Button.tsx";
import { Field, TextInput } from "../components/ui/Form.tsx";
import { ErrorState } from "../components/ui/States.tsx";
import { useToast } from "../components/ui/Toast.tsx";
import { AuthLayout } from "../features/auth/AuthLayout.tsx";
import { useAuth } from "../features/auth/AuthProvider.tsx";
import { PasswordField } from "../features/auth/PasswordField.tsx";

export default function LoginPage() {
  const { auth, login } = useAuth();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const notice = auth.status === "anonymous" ? auth.notice : undefined;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) return setError("Enter your email and password.");
    setError("");
    setBusy(true);
    try {
      await login({ email: email.trim(), password });
      toast("success", "Signed in.");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Sign in" description="Welcome back. Sign in to your shop.">
      {notice && (
        <p role="status" className="mb-4 rounded-xl bg-brand-soft p-3 text-sm text-brand-strong">
          {notice}
        </p>
      )}
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Email">
          {(field) => <TextInput {...field} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />}
        </Field>
        <PasswordField label="Password" autoComplete="current-password" value={password} onChange={setPassword} />
        {error && <ErrorState message={error} />}
        <Button type="submit" size="lg" className="w-full" loading={busy} icon={<LogIn className="size-4" aria-hidden />}>
          Sign in
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-muted">
        New to BolPay?{" "}
        <Link to="/register" className="font-bold text-brand hover:underline">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  );
}
