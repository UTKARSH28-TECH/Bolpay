import type { Address, ShopDetails } from "../../api/account.ts";
import { Field, Select, TextInput } from "../../components/ui/Form.tsx";
import { CATEGORIES, LANGUAGE_OPTIONS, type Errors, type ShopSection } from "./shopForm.ts";

interface Props {
  section: ShopSection;
  value: ShopDetails;
  onChange: (value: ShopDetails) => void;
  errors: Errors;
  disabled?: boolean;
}

export function ShopFields({ section, value, onChange, errors, disabled }: Props) {
  const set = (change: Partial<ShopDetails>) => onChange({ ...value, ...change });

  const address = (key: keyof Address, label: string, maxLength: number, autoComplete: string) => (
    <Field label={label} error={errors[key]}>
      {(field) => (
        <TextInput
          {...field}
          disabled={disabled}
          maxLength={maxLength}
          autoComplete={autoComplete}
          inputMode={key === "pincode" ? "numeric" : undefined}
          value={value.address[key]}
          onChange={(e) => set({ address: { ...value.address, [key]: e.target.value } })}
        />
      )}
    </Field>
  );

  if (section === "basics") {
    return (
      <div className="space-y-4">
        <Field label="Shop name" error={errors.name}>
          {(field) => <TextInput {...field} disabled={disabled} maxLength={80} value={value.name} onChange={(e) => set({ name: e.target.value })} />}
        </Field>
        <Field label="Shop category" error={errors.category}>
          {(field) => (
            <Select {...field} disabled={disabled} value={value.category} onChange={(e) => set({ category: e.target.value })}>
              <option value="">Choose a category...</option>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Preferred language" hint="Sets the default language for voice input.">
          {(field) => (
            <Select {...field} disabled={disabled} value={value.language} onChange={(e) => set({ language: e.target.value as ShopDetails["language"] })}>
              {LANGUAGE_OPTIONS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
    );
  }

  if (section === "payments") {
    return (
      <div className="space-y-4">
        <Field label="UPI ID for payment QR (optional)" error={errors.upiId} hint="For example shopname@bank. Check it carefully: customers pay to it.">
          {(field) => <TextInput {...field} disabled={disabled} maxLength={100} autoComplete="off" value={value.upiId ?? ""} onChange={(e) => set({ upiId: e.target.value })} />}
        </Field>
        <Field label="Name shown to payers (optional)" error={errors.upiName} hint="The shop name is used when empty.">
          {(field) => <TextInput {...field} disabled={disabled} maxLength={50} value={value.upiName ?? ""} onChange={(e) => set({ upiName: e.target.value })} />}
        </Field>
      </div>
    );
  }

  if (section === "contact") {
    return (
      <div className="space-y-4">
        <Field label="Shop phone (optional)" error={errors.phone}>
          {(field) => (
            <TextInput {...field} type="tel" autoComplete="tel" disabled={disabled} maxLength={20} value={value.phone} onChange={(e) => set({ phone: e.target.value })} />
          )}
        </Field>
        <Field label="Shop email (optional)" error={errors.email}>
          {(field) => <TextInput {...field} type="email" disabled={disabled} maxLength={254} value={value.email} onChange={(e) => set({ email: e.target.value })} />}
        </Field>
      </div>
    );
  }

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="sm:col-span-2">{address("line1", "Address line 1 (optional)", 120, "address-line1")}</div>
      <div className="sm:col-span-2">{address("line2", "Address line 2 (optional)", 120, "address-line2")}</div>
      {address("city", "City (optional)", 60, "address-level2")}
      {address("state", "State (optional)", 60, "address-level1")}
      {address("pincode", "PIN code (optional)", 6, "postal-code")}
    </div>
  );
}
