import { ArrowRight } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { ApiError } from "../api/account.ts";
import { Button } from "../components/ui/Button.tsx";
import { Field, TextInput } from "../components/ui/Form.tsx";
import { ErrorState } from "../components/ui/States.tsx";
import { useToast } from "../components/ui/Toast.tsx";
import { AuthLayout } from "../features/auth/AuthLayout.tsx";
import { useAuth } from "../features/auth/AuthProvider.tsx";
import { PasswordField } from "../features/auth/PasswordField.tsx";

export default function RegisterPage() {
  const { register } = useAuth();
  const toast = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (!name.trim()) found.name = "Enter your name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) found.email = "Enter a valid email address.";
    if (password.length < 8) found.password = "Use at least 8 characters.";
    setErrors(found);
    setFailure("");
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      await register({ name: name.trim(), email: email.trim(), password });
      toast("success", "Account created. Now set up your shop.");
    } catch (err) {
      const api = err as ApiError;
      setErrors(api.fields ?? {});
      setFailure(api.message);
      setBusy(false);
    }
  }

  return (
    <AuthLayout title="Create your account" description="Step 1 of 5. Your shop details come next.">
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="Your name" error={errors.name}>
          {(field) => <TextInput {...field} autoComplete="name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} autoFocus />}
        </Field>
        <Field label="Email" error={errors.email} hint="You will use this to sign in.">
          {(field) => <TextInput {...field} type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />}
        </Field>
        <PasswordField label="Password" autoComplete="new-password" value={password} onChange={setPassword} error={errors.password} hint="At least 8 characters." />
        {failure && <ErrorState message={failure} />}
        <Button type="submit" size="lg" className="w-full" loading={busy} icon={<ArrowRight className="size-4" aria-hidden />}>
          Continue
        </Button>
      </form>
      <p className="mt-4 text-center text-sm text-muted">
        Already have an account?{" "}
        <Link to="/login" className="font-bold text-brand hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
