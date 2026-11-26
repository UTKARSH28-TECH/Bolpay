// Opens one camera session and decodes from it. Frames stay in the browser; nothing is uploaded.
// The decoding library is loaded only when a camera is first started.

export type CameraProblem = "insecure" | "unsupported" | "denied" | "no-camera" | "busy" | "failed";

export const CAMERA_MESSAGES: Record<CameraProblem, string> = {
  insecure: "The camera works only on a secure address (https) or on this computer (localhost).",
  unsupported: "This browser cannot use the camera.",
  denied: "Camera permission was denied. Allow the camera for this site in the browser, then start again.",
  "no-camera": "No camera was found.",
  busy: "The camera could not be opened. Close other apps or tabs that are using it and try again.",
  failed: "The camera stopped working."
};

export class CameraError extends Error {
  constructor(readonly problem: CameraProblem) {
    super(CAMERA_MESSAGES[problem]);
  }
}

export interface CameraSession {
  stop: () => void;
  cameras: Array<{ deviceId: string; label: string }>;
  deviceId: string;
  /** Present only when the camera reports a torch. */
  setTorch?: (on: boolean) => Promise<void>;
}

export interface CameraOptions {
  video: HTMLVideoElement;
  deviceId?: string;
  onCode: (code: string) => void;
  /** The session broke after it had started. */
  onFailure: () => void;
}

const PROBLEMS: Record<string, CameraProblem> = {
  NotAllowedError: "denied",
  SecurityError: "denied",
  NotFoundError: "no-camera",
  OverconstrainedError: "no-camera",
  NotReadableError: "busy",
  AbortError: "busy"
};

// Decode errors that just mean "no readable barcode in this frame".
const ORDINARY = new Set(["NotFoundException", "ChecksumException", "FormatException"]);

export async function openCamera({ video, deviceId, onCode, onFailure }: CameraOptions): Promise<CameraSession> {
  if (window.isSecureContext === false) throw new CameraError("insecure");
  if (!navigator.mediaDevices?.getUserMedia) throw new CameraError("unsupported");

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: "environment" } }), width: { ideal: 1280 } }
    });
  } catch (error) {
    throw new CameraError(PROBLEMS[(error as Error).name] ?? "failed");
  }

  const release = () => {
    stream.getTracks().forEach((track) => track.stop());
    video.srcObject = null;
  };

  try {
    const [{ BrowserMultiFormatOneDReader }, { decodeHints }] = await Promise.all([import("@zxing/browser"), import("./decoder.ts")]);
    const reader = new BrowserMultiFormatOneDReader(decodeHints() as Map<any, any>, { delayBetweenScanAttempts: 120, delayBetweenScanSuccess: 250 });
    const controls = await reader.decodeFromStream(stream, video, (result, error) => {
      if (result) onCode(result.getText());
      else if (error && !ORDINARY.has((error as any).getKind?.() ?? error.name)) onFailure();
    });

    const [track] = stream.getVideoTracks();
    track?.addEventListener("ended", onFailure); // unplugged, or permission withdrawn

    const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
    const cameras = devices
      .filter((d) => d.kind === "videoinput")
      .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Camera ${i + 1}` }));
    const hasTorch = Boolean((track?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch);

    return {
      cameras,
      deviceId: track?.getSettings?.().deviceId ?? deviceId ?? "",
      ...(hasTorch && { setTorch: (on: boolean) => track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] }) }),
      stop: () => {
        track?.removeEventListener("ended", onFailure);
        controls.stop();
        release();
      }
    };
  } catch {
    release();
    throw new CameraError("failed");
  }
}
