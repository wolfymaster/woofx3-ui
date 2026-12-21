import type { Id } from "@convex/_generated/dataModel";
import type { AwakeHoursReading } from "@convex/awakeHours";
import type { MaintenancePowerState } from "@convex/lib/maintenanceClient";
import { isPowerChanging, POWER_IDLE_POLL_MS, POWER_POLL_MS } from "./awake-hours-view";

/**
 * A reading older than this is dropped rather than shown, so a failing read
 * makes the meter and any banner disappear instead of freezing on an old
 * percentage. Two idle polls: one missed poll is tolerated, a second is not.
 */
export const AWAKE_HOURS_MAX_AGE_MS = 2 * POWER_IDLE_POLL_MS;

export interface AwakeHoursSnapshot {
  reading: AwakeHoursReading;
  fetchedAt: number;
}

export type ReadAwakeHours = (instanceId: Id<"instances">) => Promise<AwakeHoursReading | null>;

/**
 * The one polled reading of an engine's awake hours. The meter card and the
 * usage banners subscribe to the same source, so they poll once and always
 * show the same numbers.
 *
 * Maintenance counts the live awake session on every read, so a reading is
 * exact at the moment it is taken; the only staleness is the poll interval.
 */
export class AwakeHoursSource {
  private snapshot: AwakeHoursSnapshot | null = null;
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private requestCount = 0;
  private appliedRequest = 0;
  private stopped = true;

  constructor(
    private readonly instanceId: Id<"instances">,
    private readonly read: ReadAwakeHours,
    private readonly onError: (error: unknown) => void,
    private readonly now: () => number = Date.now
  ) {}

  getSnapshot = (): AwakeHoursSnapshot | null => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    if (this.stopped) {
      this.start();
    }
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        this.stop();
      }
    };
  };

  /** Shows a power change the caller just made without waiting for the next poll. */
  setPowerState(powerState: MaintenancePowerState): void {
    if (this.snapshot === null) {
      return;
    }
    this.snapshot = { ...this.snapshot, reading: { ...this.snapshot.reading, powerState } };
    this.notify();
  }

  /** Shows an idle-sleep time the caller just set without waiting for the next poll. */
  setIdleSleepAt(idleSleepAt: string): void {
    if (this.snapshot === null) {
      return;
    }
    this.snapshot = { ...this.snapshot, reading: { ...this.snapshot.reading, idleSleepAt } };
    this.notify();
  }

  /** Reads now. A slower, older answer never overwrites a newer one. */
  async refresh(): Promise<void> {
    const request = ++this.requestCount;
    try {
      const reading = await this.read(this.instanceId);
      if (request < this.appliedRequest) {
        return;
      }
      this.appliedRequest = request;
      this.snapshot = reading === null ? null : { reading, fetchedAt: this.now() };
    } catch (error) {
      this.onError(error);
      if (this.snapshot !== null && this.now() - this.snapshot.fetchedAt > AWAKE_HOURS_MAX_AGE_MS) {
        this.snapshot = null;
      }
    }
    this.notify();
  }

  private start(): void {
    this.stopped = false;
    globalThis.document?.addEventListener("visibilitychange", this.onVisible);
    this.poll();
  }

  private stop(): void {
    this.stopped = true;
    // A later visit starts empty rather than from an old reading.
    this.snapshot = null;
    globalThis.document?.removeEventListener("visibilitychange", this.onVisible);
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  // Background tabs throttle timers to about a minute, so catch up the moment the tab is seen again.
  private onVisible = (): void => {
    if (globalThis.document?.visibilityState === "visible" && !this.stopped) {
      this.schedule(0);
    }
  };

  private poll(): void {
    void this.refresh().then(() => {
      if (!this.stopped) {
        this.schedule(this.nextDelay());
      }
    });
  }

  private schedule(delayMs: number): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
    }
    this.timer = setTimeout(() => this.poll(), delayMs);
  }

  private nextDelay(): number {
    return this.snapshot !== null && isPowerChanging(this.snapshot.reading.powerState)
      ? POWER_POLL_MS
      : POWER_IDLE_POLL_MS;
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
