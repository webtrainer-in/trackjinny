export interface TimeEntryTiming {
  startedAt: string;
  continuousWorkStartedAt?: string | null;
  breakSeconds?: number | null;
  pausedAt?: string | null;
}

export interface AutoStopDetails {
  endedAt: string;
  durationSeconds: number;
}

export function getContinuousWorkSeconds(entry: TimeEntryTiming, nowMs = Date.now()) {
  const intervalStart = Date.parse(entry.continuousWorkStartedAt ?? entry.startedAt);
  if (!Number.isFinite(intervalStart)) return 0;

  const pauseStart = entry.pausedAt ? Date.parse(entry.pausedAt) : Number.NaN;
  const pausedSeconds = Number.isFinite(pauseStart)
    ? Math.max(0, Math.round((nowMs - pauseStart) / 1000))
    : 0;

  return Math.max(0, Math.round((nowMs - intervalStart) / 1000) - pausedSeconds);
}

export function getLiveWorkedSeconds(entry: TimeEntryTiming, nowMs = Date.now()) {
  const startedAt = Date.parse(entry.startedAt);
  if (!Number.isFinite(startedAt)) return 0;

  const pauseStart = entry.pausedAt ? Date.parse(entry.pausedAt) : Number.NaN;
  const ongoingPauseSeconds = Number.isFinite(pauseStart)
    ? Math.max(0, Math.round((nowMs - pauseStart) / 1000))
    : 0;
  const allBreakSeconds = Math.max(0, entry.breakSeconds ?? 0) + ongoingPauseSeconds;

  return Math.max(0, Math.round((nowMs - startedAt) / 1000) - allBreakSeconds);
}

export function getAutoStopDetails(
  entry: TimeEntryTiming,
  maxSessionSeconds: number,
  graceSeconds: number,
  nowMs = Date.now(),
): AutoStopDetails | null {
  if (entry.pausedAt) return null;

  const startedAt = Date.parse(entry.startedAt);
  const intervalStart = Date.parse(entry.continuousWorkStartedAt ?? entry.startedAt);
  if (!Number.isFinite(startedAt) || !Number.isFinite(intervalStart)) return null;

  const cutoffMs = intervalStart + (maxSessionSeconds + graceSeconds) * 1000;
  if (nowMs < cutoffMs) return null;

  const durationSeconds = Math.max(
    0,
    Math.round((cutoffMs - startedAt) / 1000) - Math.max(0, entry.breakSeconds ?? 0),
  );

  return {
    endedAt: new Date(cutoffMs).toISOString(),
    durationSeconds,
  };
}