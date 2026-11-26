import { LogOut, Save } from "lucide-react";
import { useState, type FormEvent } from "react";
import { ApiError, changePassword } from "../api/account.ts";
import { Badge } from "../components/ui/Badge.tsx";
import { Button } from "../components/ui/Button.tsx";
import { Card, CardBody, CardHeader } from "../components/ui/Card.tsx";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { ErrorState } from "../components/ui/States.tsx";
import { useToast } from "../components/ui/Toast.tsx";
import { useAccount } from "../features/auth/AuthProvider.tsx";
import { PasswordField } from "../features/auth/PasswordField.tsx";
import { ShopFields } from "../features/shop/ShopFields.tsx";
import { shopErrors, type Errors } from "../features/shop/shopForm.ts";

function ShopProfileCard() {
  const { user, shop: saved, saveShop } = useAccount();
  const toast = useToast();
  const [shop, setShop] = useState(() => {
    const { id: _id, ...details } = saved!;
    return details;
  });
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const readOnly = user.role !== "owner";

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found = shopErrors(shop);
    setErrors(found);
    setFailure("");
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      await saveShop(shop);
      toast("success", "Shop profile saved.");
    } catch (err) {
      const api = err as ApiError;
      setErrors(api.fields ?? {});
      setFailure(api.message);
    }
    setBusy(false);
  }

  return (
    <Card>
      <CardHeader title="Shop profile" description={readOnly ? "Only the shop owner can change these." : "Currency: INR · Time zone: Asia/Kolkata"} />
      <CardBody>
        <form onSubmit={submit} noValidate className="space-y-6">
          <ShopFields section="basics" value={shop} onChange={setShop} errors={errors} disabled={readOnly} />
          <ShopFields section="contact" value={shop} onChange={setShop} errors={errors} disabled={readOnly} />
          <ShopFields section="address" value={shop} onChange={setShop} errors={errors} disabled={readOnly} />
          {failure && <ErrorState message={failure} />}
          {!readOnly && (
            <Button type="submit" loading={busy} icon={<Save className="size-4" aria-hidden />}>
              Save shop profile
            </Button>
          )}
        </form>
      </CardBody>
    </Card>
  );
}

function PasswordCard() {
  const toast = useToast();
  const [currentPassword, setCurrent] = useState("");
  const [newPassword, setNew] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFailure("");
    if (!currentPassword) return setErrors({ currentPassword: "Enter your current password." });
    if (newPassword.length < 8) return setErrors({ newPassword: "Use at least 8 characters." });
    setErrors({});
    setBusy(true);
    try {
      await changePassword({ currentPassword, newPassword });
      setCurrent("");
      setNew("");
      toast("success", "Password changed. Other devices were signed out.");
    } catch (err) {
      const api = err as ApiError;
      setErrors(api.fields ?? {});
      setFailure(api.message);
    }
    setBusy(false);
  }

  return (
    <Card>
      <CardHeader title="Change password" description="Signs out your other devices." />
      <CardBody>
        <form onSubmit={submit} noValidate className="space-y-4">
          <PasswordField label="Current password" autoComplete="current-password" value={currentPassword} onChange={setCurrent} error={errors.currentPassword} />
          <PasswordField label="New password" autoComplete="new-password" value={newPassword} onChange={setNew} error={errors.newPassword} hint="At least 8 characters." />
          {failure && <ErrorState message={failure} />}
          <Button type="submit" variant="secondary" loading={busy}>
            Change password
          </Button>
        </form>
      </CardBody>
    </Card>
  );
}

export default function SettingsPage() {
  const { user, logout } = useAccount();
  const toast = useToast();
  return (
    <>
      <PageHeader title="Settings" breadcrumbs={["System", "Settings"]} description="Your shop and your account" />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <ShopProfileCard />
        <div className="space-y-4">
          <Card>
            <CardHeader title="Account" />
            <CardBody className="space-y-3 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-bold">{user.name}</span>
                <Badge tone="brand">{user.role === "owner" ? "Owner" : "Staff"}</Badge>
              </p>
              <p className="break-all text-muted">{user.email}</p>
              <Button variant="secondary" onClick={() => logout().catch((e: Error) => toast("error", e.message))} icon={<LogOut className="size-4" aria-hidden />}>
                Sign out
              </Button>
            </CardBody>
          </Card>
          <PasswordCard />
          <p className="text-xs text-faint">UPI and payment settings arrive in Phase 6; stock settings in Phase 3.</p>
        </div>
      </div>
    </>
  );
}
