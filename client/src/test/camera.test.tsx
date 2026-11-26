// The camera wrapper and its lifecycle, with the browser camera and the library MOCKED.
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createScanGate, SCAN_COOLDOWN_MS } from "../scan/gate.ts";
import { normalizeBarcode } from "../scan/barcode.ts";
import { openCamera } from "../scan/camera.ts";
import { useCamera } from "../scan/useCamera.ts";

const library = vi.hoisted(() => ({ controlsStop: vi.fn(), callback: null as any, fail: false }));
vi.mock("@zxing/browser", () => ({
  BrowserMultiFormatOneDReader: class {
    async decodeFromStream(_stream: unknown, _video: unknown, callback: unknown) {
      if (library.fail) throw new Error("cannot play");
      library.callback = callback;
      return { stop: library.controlsStop };
    }
  }
}));

const fakeStream = (capabilities: object = {}) => {
  const track = {
    stop: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    getCapabilities: () => capabilities,
    getSettings: () => ({ deviceId: "back" }),
    applyConstraints: vi.fn(async () => {})
  };
  return { track, stream: { getTracks: () => [track], getVideoTracks: () => [track] } };
};

let getUserMedia: ReturnType<typeof vi.fn<(...args: any[]) => Promise<any>>>;
let current: ReturnType<typeof fakeStream>;
const video = () => document.createElement("video");

beforeEach(() => {
  library.controlsStop.mockClear();
  library.fail = false;
  current = fakeStream();
  getUserMedia = vi.fn(async () => current.stream);
  Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: (...a: unknown[]) => getUserMedia(...a),
      enumerateDevices: async () => [
        { kind: "videoinput", deviceId: "back", label: "Back camera" },
        { kind: "videoinput", deviceId: "front", label: "" },
        { kind: "audioinput", deviceId: "mic", label: "Mic" }
      ]
    }
  });
});

const open = () => openCamera({ video: video(), onCode: () => {}, onFailure: () => {} });

describe("opening the camera", () => {
  test("prefers the rear camera, lists cameras and offers no torch the device lacks", async () => {
    const session = await open();
    expect(getUserMedia.mock.calls[0][0]).toMatchObject({ audio: false, video: { facingMode: { ideal: "environment" } } });
    expect(session.cameras).toEqual([{ deviceId: "back", label: "Back camera" }, { deviceId: "front", label: "Camera 2" }]);
    expect(session.setTorch).toBeUndefined();
  });

  test("offers the torch only when the camera reports one", async () => {
    current = fakeStream({ torch: true });
    const session = await open();
    await session.setTorch!(true);
    expect(current.track.applyConstraints).toHaveBeenCalledWith({ advanced: [{ torch: true }] });
  });

  test("stop releases the decoder and every track", async () => {
    (await open()).stop();
    expect(library.controlsStop).toHaveBeenCalled();
    expect(current.track.stop).toHaveBeenCalled();
  });

  test("decoded text is passed on; frames without a barcode are ignored", async () => {
    const onCode = vi.fn();
    const onFailure = vi.fn();
    await openCamera({ video: video(), onCode, onFailure });
    library.callback(undefined, Object.assign(new Error("none"), { name: "NotFoundException" }));
    library.callback({ getText: () => "8901719100000" });
    expect(onCode).toHaveBeenCalledWith("8901719100000");
    expect(onFailure).not.toHaveBeenCalled();
    library.callback(undefined, new Error("device lost"));
    expect(onFailure).toHaveBeenCalled();
  });

  test.each([
    ["NotAllowedError", "denied"],
    ["NotFoundError", "no-camera"],
    ["NotReadableError", "busy"],
    ["SomethingElse", "failed"]
  ])("%s is reported as %s", async (name, problem) => {
    getUserMedia = vi.fn(async () => {
      throw Object.assign(new Error(name), { name });
    });
    await expect(open()).rejects.toMatchObject({ problem });
  });

  test("an insecure address is explained without asking for the camera", async () => {
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: false });
    await expect(open()).rejects.toMatchObject({ problem: "insecure" });
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  test("if decoding cannot start, the camera is released", async () => {
    library.fail = true;
    await expect(open()).rejects.toMatchObject({ problem: "failed" });
    expect(current.track.stop).toHaveBeenCalled();
  });
});

describe("camera lifecycle", () => {
  const mount = () => {
    const hook = renderHook(() => useCamera(() => {}));
    (hook.result.current.videoRef as { current: HTMLVideoElement }).current = video();
    return hook;
  };

  test("nothing is requested until start; leaving the screen releases the camera", async () => {
    const hook = mount();
    expect(getUserMedia).not.toHaveBeenCalled();
    await act(() => hook.result.current.start());
    expect(hook.result.current.camera.status).toBe("on");
    hook.unmount();
    expect(current.track.stop).toHaveBeenCalled();
  });

  test("starting again closes the previous session first", async () => {
    const hook = mount();
    await act(() => hook.result.current.start());
    const first = current;
    current = fakeStream();
    await act(() => hook.result.current.start("front"));
    expect(first.track.stop).toHaveBeenCalled();
    expect(current.track.stop).not.toHaveBeenCalled();
  });

  test("a camera that arrives after stop (slow permission) is closed at once", async () => {
    let grant!: (stream: unknown) => void;
    getUserMedia = vi.fn(() => new Promise((resolve) => (grant = resolve)));
    const hook = mount();
    let starting!: Promise<void>;
    act(() => {
      starting = hook.result.current.start();
    });
    act(() => hook.result.current.stop());
    await act(async () => {
      grant(current.stream);
      await starting;
    });
    expect(current.track.stop).toHaveBeenCalled();
    expect(hook.result.current.camera.status).toBe("off");
  });

  test("hiding the page stops the camera", async () => {
    const hook = mount();
    await act(() => hook.result.current.start());
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    expect(current.track.stop).toHaveBeenCalled();
    expect(hook.result.current.camera).toMatchObject({ status: "off", note: expect.stringMatching(/hidden/) });
  });
});

describe("duplicate scans and barcode text", () => {
  test("a code held in view counts once; it counts again only after leaving view", () => {
    let time = 0;
    const gate = createScanGate(SCAN_COOLDOWN_MS, () => time);
    expect(gate.accept("A")).toBe(true);
    for (time = 100; time <= 6000; time += 100) expect(gate.accept("A")).toBe(false); // still in view
    time = 6100 + SCAN_COOLDOWN_MS;
    expect(gate.accept("A")).toBe(true);
    expect(gate.accept("B")).toBe(true); // a different product at once
    expect(gate.accept("A")).toBe(false); // alternating between two does not add repeatedly
  });

  test("the cooldown can be configured", () => {
    let time = 0;
    const gate = createScanGate(200, () => time);
    gate.accept("A");
    time = 199;
    expect(gate.accept("A")).toBe(false);
    time = 400;
    expect(gate.accept("A")).toBe(true);
  });

  test("spaces are removed; empty, short and non-printable input is refused", () => {
    expect(normalizeBarcode(" 8901 7191 0000 0 ")).toBe("8901719100000");
    for (const bad of ["", "   ", "12", "चाय123", "x".repeat(65)]) expect(normalizeBarcode(bad)).toBeNull();
  });
});
