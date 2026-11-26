// Camera preview and controls, with typed entry that works whatever the camera does.
import { Camera, CameraOff, Keyboard, Loader2, ScanLine, Zap, ZapOff } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "../../components/ui/Button.tsx";
import { Card, CardBody } from "../../components/ui/Card.tsx";
import { Field, Select, TextInput } from "../../components/ui/Form.tsx";
import { ErrorState } from "../../components/ui/States.tsx";
import { cn } from "../../lib/cn.ts";
import { normalizeBarcode } from "../../scan/barcode.ts";
import type { useCamera } from "../../scan/useCamera.ts";

export const MANUAL_INPUT_ID = "barcode-entry";

export function ScannerPanel({ scanner, paused, onManual }: { scanner: ReturnType<typeof useCamera>; paused: boolean; onManual: (code: string) => void }) {
  const { videoRef, camera, start, stop, toggleTorch } = scanner;
  const [typed, setTyped] = useState("");
  const [typedError, setTypedError] = useState("");
  const on = camera.status === "on";

  function submit(e: FormEvent) {
    e.preventDefault();
    const code = normalizeBarcode(typed);
    if (!code) return setTypedError(typed.trim() ? "Use 3 to 64 letters, numbers or symbols." : "Enter a barcode.");
    setTypedError("");
    setTyped("");
    onManual(code);
  }

  const status = on
    ? paused
      ? "Waiting for your answer below"
      : "Scanning. Hold the barcode inside the frame."
    : camera.status === "starting"
      ? "Starting the camera..."
      : "Camera is off";

  return (
    <Card className="overflow-hidden">
      <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden bg-nav text-nav-ink">
        {/* Always present so the camera has somewhere to play; shown only while on. */}
        <video ref={videoRef} aria-label="Camera preview" muted playsInline autoPlay className={cn("absolute inset-0 size-full object-cover", !on && "hidden")} />
        {on ? (
          <div aria-hidden className="pointer-events-none absolute inset-x-[10%] inset-y-[28%] rounded-2xl border-2 border-white/80 shadow-[0_0_0_999px_rgb(0_0_0/0.35)]">
            {!paused && <div className="absolute inset-x-3 top-1/2 h-0.5 animate-pulse bg-accent" />}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3 p-6 text-center">
            {camera.status === "starting" ? <Loader2 className="size-9 animate-spin" aria-hidden /> : <ScanLine className="size-10 text-accent" aria-hidden />}
            <p className="max-w-xs text-sm text-nav-muted">
              {camera.status === "off" && camera.note ? camera.note : "The camera is used only after you start it. Pictures stay on this device."}
            </p>
          </div>
        )}
      </div>

      <CardBody className="space-y-4">
        <p role="status" className="flex items-center gap-2 text-sm font-semibold">
          <span aria-hidden className={cn("size-2 rounded-full", on ? (paused ? "bg-warning" : "animate-pulse bg-success") : "bg-line-strong")} />
          {status}
        </p>
        {camera.status === "error" && <ErrorState message={`${camera.message} You can still enter barcodes by hand.`} />}

        <div className="flex flex-wrap items-center gap-2">
          {on || camera.status === "starting" ? (
            <Button variant="secondary" onClick={() => stop()} icon={<CameraOff className="size-4" aria-hidden />}>
              Stop scanning
            </Button>
          ) : (
            <Button onClick={() => start()} icon={<Camera className="size-4" aria-hidden />}>
              {camera.status === "error" ? "Try the camera again" : "Start scanning"}
            </Button>
          )}
          {on && camera.torch !== "none" && (
            <Button variant="secondary" aria-pressed={camera.torch === "on"} onClick={toggleTorch} icon={camera.torch === "on" ? <ZapOff className="size-4" aria-hidden /> : <Zap className="size-4" aria-hidden />}>
              {camera.torch === "on" ? "Torch off" : "Torch on"}
            </Button>
          )}
        </div>

        {on && camera.cameras.length > 1 && (
          <Field label="Camera">
            {(field) => (
              <Select {...field} value={camera.deviceId} onChange={(e) => start(e.target.value)}>
                {camera.cameras.map((c) => (
                  <option key={c.deviceId} value={c.deviceId}>
                    {c.label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}

        <form onSubmit={submit} noValidate>
          <label htmlFor={MANUAL_INPUT_ID} className="mb-1.5 block text-xs font-semibold text-muted">
            Enter barcode by hand
          </label>
          <div className="flex gap-2">
            <TextInput
              id={MANUAL_INPUT_ID}
              value={typed}
              maxLength={100}
              autoComplete="off"
              aria-invalid={Boolean(typedError) || undefined}
              aria-describedby={typedError ? `${MANUAL_INPUT_ID}-error` : undefined}
              onChange={(e) => {
                setTyped(e.target.value);
                setTypedError("");
              }}
            />
            <Button type="submit" variant="secondary" icon={<Keyboard className="size-4" aria-hidden />}>
              Find
            </Button>
          </div>
          {typedError && (
            <p id={`${MANUAL_INPUT_ID}-error`} className="mt-1 text-xs font-semibold text-danger">
              {typedError}
            </p>
          )}
        </form>
      </CardBody>
    </Card>
  );
}
