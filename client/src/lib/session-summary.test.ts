import { describe, expect, it } from "bun:test";
import type { StreamRecap, StreamRecapTotals } from "@/engine/types";
import {
  formatLiveDuration,
  formatSubsBreakdown,
  formatViewerFigure,
  liveDurationMs,
  streamStatsTotals,
  summarySegments,
} from "./session-summary";

describe("liveDurationMs", () => {
  it("adds up segments and skips the gaps between them", () => {
    const ms = liveDurationMs([
      { startedAt: "2026-09-20T00:00:00.000Z", endedAt: "2026-09-20T01:00:00.000Z" },
      { startedAt: "2026-09-20T02:00:00.000Z", endedAt: "2026-09-20T02:30:00.000Z" },
    ]);
    expect(ms).toBe(90 * 60_000);
  });

  it("is zero for a session that was never live", () => {
    expect(liveDurationMs([])).toBe(0);
  });

  it("ignores a segment with no end", () => {
    expect(liveDurationMs([{ startedAt: "2026-09-20T00:00:00.000Z", endedAt: null }])).toBe(0);
  });
});

describe("formatLiveDuration", () => {
  it("formats minutes and hours", () => {
    expect(formatLiveDuration(30_000)).toBe("<1m");
    expect(formatLiveDuration(42 * 60_000)).toBe("42m");
    expect(formatLiveDuration(185 * 60_000)).toBe("3h 05m");
  });
});

describe("formatViewerFigure", () => {
  it("shows a dash when nothing was sampled", () => {
    expect(formatViewerFigure(null)).toBe("—");
    expect(formatViewerFigure(0)).toBe("0");
    expect(formatViewerFigure(61.5)).toBe("62");
  });
});

describe("formatSubsBreakdown", () => {
  it("shows taken and gifted subs side by side", () => {
    expect(formatSubsBreakdown(12, 5)).toBe("12 subs · 5 gifted");
  });

  it("leaves out gifted subs when there were none", () => {
    expect(formatSubsBreakdown(1, 0)).toBe("1 sub");
  });

  it("keeps a zero taken count when only gifts came in", () => {
    expect(formatSubsBreakdown(0, 2)).toBe("0 subs · 2 gifted");
  });

  it("groups thousands", () => {
    expect(formatSubsBreakdown(1200, 3400)).toBe(`${(1200).toLocaleString()} subs · ${(3400).toLocaleString()} gifted`);
  });
});

describe("summarySegments", () => {
  const segments = [
    { id: "a", startedAt: "2026-09-20T00:00:00.000Z", endedAt: "2026-09-20T01:00:00.000Z" },
    { id: "b", startedAt: "2026-09-20T02:00:00.000Z", endedAt: null },
  ];
  const totals: StreamRecapTotals = {
    bits: 0,
    cheers: 0,
    subs: 0,
    giftedSubs: 0,
    follows: 0,
    raids: 0,
    raiders: 0,
    peakViewers: null,
    averageViewers: null,
    viewerSampleMinutes: 0,
  };
  const row = (status: "open" | "closed", inProgress: boolean) => ({
    generatedAt: "2026-09-20T02:30:00.000Z",
    inProgress,
    summary: {
      kind: "read" as const,
      session: { status, startedAt: "2026-09-20T00:00:00.000Z", endedAt: null, segments },
      totals,
    },
  });

  it("ends a still-live segment when the summary was taken", () => {
    const result = summarySegments(row("open", true));
    expect(result[1]).toEqual({ ...segments[1], endedAt: "2026-09-20T02:30:00.000Z", ongoing: true });
    expect(liveDurationMs(result)).toBe(90 * 60_000);
  });

  it("does not call a segment ongoing once the stream has gone offline", () => {
    const result = summarySegments(row("open", false));
    expect(result[1]).toStrictEqual({ ...segments[1], endedAt: "2026-09-20T02:30:00.000Z" });
    expect(liveDurationMs(result)).toBe(90 * 60_000);
  });

  it("leaves a closed session's segments as stored", () => {
    expect(summarySegments(row("closed", false))).toBe(segments);
  });

  it("has no segments for an unreadable summary", () => {
    const unreadable = { kind: "unreadable" as const, schemaVersion: 2 };
    expect(
      summarySegments({ generatedAt: "2026-09-20T02:30:00.000Z", inProgress: false, summary: unreadable })
    ).toEqual([]);
  });
});

describe("streamStatsTotals", () => {
  const totals = { subs: 3 } as StreamRecapTotals;
  const session = { status: "open" as const, startedAt: "2026-09-20T00:00:00.000Z", endedAt: null, segments: [] };
  const recap = (inProgress: boolean): Pick<StreamRecap, "summary" | "inProgress"> => ({
    inProgress,
    summary: { kind: "read", session, totals },
  });

  it("gives the stream in progress while live and the last one once offline", () => {
    expect(streamStatsTotals(recap(true), true)).toBe(totals);
    expect(streamStatsTotals(recap(false), false)).toBe(totals);
  });

  it("never passes the last stream's totals off as the live one's", () => {
    expect(streamStatsTotals(recap(false), true)).toBeUndefined();
  });

  it("has nothing for a missing or unreadable recap", () => {
    expect(streamStatsTotals(undefined, false)).toBeUndefined();
    expect(
      streamStatsTotals({ inProgress: false, summary: { kind: "unreadable", schemaVersion: 2 } }, false)
    ).toBeUndefined();
  });
});
