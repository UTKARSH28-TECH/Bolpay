// Camera lifecycle: at most one session; stopped on leaving the screen or hiding the tab.
import { useCallback, useEffect, useRef, useState } from "react";
import { CameraError, CAMERA_MESSAGES, openCamera, type CameraSession } from "./camera.ts";

export type CameraState =
  | { status: "off"; note?: string }
  | { status: "starting" }
  | { status: "on"; cameras: CameraSession["cameras"]; deviceId: string; torch: "none" | "off" | "on" }
  | { status: "error"; message: string };

export function useCamera(onCode: (code: string) => void) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [camera, setCamera] = useState<CameraState>({ status: "off" });
  const session = useRef<CameraSession | null>(null);
  const generation = useRef(0); // a start that is no longer current releases what it gets
  const handler = useRef(onCode);
  handler.current = onCode;

  const release = useCallback(() => {
    generation.current++;
    session.current?.stop();
    session.current = null;
  }, []);

  const stop = useCallback(
    (note?: string) => {
      release();
      setCamera({ status: "off", note });
    },
    [release]
  );

  const start = useCallback(
    async (deviceId?: string) => {
      release();
      const mine = generation.current;
      const current = () => mine === generation.current;
      setCamera({ status: "starting" });
      try {
        const opened = await openCamera({
          video: videoRef.current!,
          deviceId,
          onCode: (code) => current() && handler.current(code),
          onFailure: () => {
            if (!current()) return;
            release();
            setCamera({ status: "error", message: CAMERA_MESSAGES.failed });
          }
        });
        if (!current()) return opened.stop(); // stopped or left while permission was pending
        session.current = opened;
        setCamera({ status: "on", cameras: opened.cameras, deviceId: opened.deviceId, torch: opened.setTorch ? "off" : "none" });
      } catch (error) {
        if (current()) setCamera({ status: "error", message: error instanceof CameraError ? error.message : CAMERA_MESSAGES.failed });
      }
    },
    [release]
  );

  const toggleTorch = useCallback(async () => {
    if (camera.status !== "on" || camera.torch === "none") return;
    const on = camera.torch !== "on";
    try {
      await session.current?.setTorch?.(on);
      setCamera({ ...camera, torch: on ? "on" : "off" });
    } catch {
      setCamera({ ...camera, torch: "none" }); // the device refused: hide the control
    }
  }, [camera]);

  // Never keep the camera on in the background or after leaving.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden" && (session.current || camera.status === "starting")) {
        stop("The camera was stopped while the page was hidden.");
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [camera.status, stop]);
  useEffect(() => release, [release]);

  return { videoRef, camera, start, stop, toggleTorch };
}
