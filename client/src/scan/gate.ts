// A camera decodes the same barcode many times a second. A code counts again only after it has
// been OUT OF VIEW for the cooldown, so holding a packet still never adds it twice.

export const SCAN_COOLDOWN_MS = 1500;

export function createScanGate(cooldownMs: number = SCAN_COOLDOWN_MS, now: () => number = Date.now) {
  const lastSeen = new Map<string, number>();
  return {
    /** Call for every decode. True when it is a new scan. */
    accept(code: string): boolean {
      const time = now();
      const seen = lastSeen.get(code);
      lastSeen.set(code, time);
      return seen === undefined || time - seen >= cooldownMs;
    }
  };
}
