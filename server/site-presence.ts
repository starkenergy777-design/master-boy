import { performance } from 'node:perf_hooks';

type Device = 'mobile' | 'desktop';
const ACTIVE_MS = 60_000;
const MAX_VISITORS = 20_000;

// The live service has one web instance. Keep only transient anonymous browser
// IDs, with no connection to login sessions and no database writes.
export class SitePresence {
  private visitors = new Map<string, { device: Device; lastSeen: number }>();

  private expire(now: number) {
    for (const [id, visitor] of this.visitors) {
      if (now - visitor.lastSeen < ACTIVE_MS) break;
      this.visitors.delete(id);
    }
  }

  touch(id: string, device: Device, now = performance.now()) {
    this.expire(now);
    this.visitors.delete(id);
    if (this.visitors.size >= MAX_VISITORS) return false;
    this.visitors.set(id, { device, lastSeen: now });
    return true;
  }

  count(now = performance.now()) {
    this.expire(now);
    let mobile = 0;
    let desktop = 0;
    for (const { device } of this.visitors.values()) {
      if (device === 'mobile') mobile++; else desktop++;
    }
    return { total: mobile + desktop, mobile, desktop };
  }
}
