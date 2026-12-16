import { describe, expect, it } from "bun:test";
import {
  getAutoStopDetails,
  getContinuousWorkSeconds,
  getLiveWorkedSeconds,
} from "../src/lib/time-tracking.logic";

const hour = 60 * 60;
const minute = 60;
const atSeconds = (seconds: number) => new Date(seconds * 1000).toISOString();

describe("break-aware continuous work limits", () => {
  it("does not combine work from before the latest break with the current interval", () => {
    const entry = {
      startedAt: atSeconds(0),
      continuousWorkStartedAt: atSeconds(5 * hour),
      breakSeconds: hour,
      pausedAt: null,
    };
    const now = 8.75 * hour * 1000;

    expect(getContinuousWorkSeconds(entry, now)).toBe(3.75 * hour);
    expect(getAutoStopDetails(entry, 4 * hour, 5 * minute, now)).toBeNull();
  });

  it("auto-stops at the current interval's cutoff while preserving work from earlier intervals", () => {
    const entry = {
      startedAt: atSeconds(0),
      continuousWorkStartedAt: atSeconds(5 * hour),
      breakSeconds: hour,
      pausedAt: null,
    };
    const details = getAutoStopDetails(entry, 4 * hour, 5 * minute, 9.1 * hour * 1000);

    expect(details).toEqual({
      endedAt: atSeconds(9 * hour + 5 * minute),
      durationSeconds: 8 * hour + 5 * minute,
    });
  });

  it("does not auto-stop during an ongoing break and excludes that break from work totals", () => {
    const entry = {
      startedAt: atSeconds(0),
      continuousWorkStartedAt: atSeconds(5 * hour),
      breakSeconds: hour,
      pausedAt: atSeconds(8 * hour),
    };
    const now = 14 * hour * 1000;

    expect(getContinuousWorkSeconds(entry, now)).toBe(3 * hour);
    expect(getAutoStopDetails(entry, 4 * hour, 5 * minute, now)).toBeNull();
    expect(getLiveWorkedSeconds(entry, now)).toBe(7 * hour);
  });

  it("uses the session start as the interval start for legacy rows without a saved anchor", () => {
    const entry = { startedAt: atSeconds(0), breakSeconds: 0, pausedAt: null };
    const now = 4 * hour + 5 * minute;

    expect(getAutoStopDetails(entry, 4 * hour, 5 * minute, now * 1000)).toEqual({
      endedAt: atSeconds(now),
      durationSeconds: now,
    });
  });
});