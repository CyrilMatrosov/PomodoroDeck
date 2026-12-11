export type PomodoroPhase = "work" | "shortBreak" | "longBreak";

export type TimerStatus = "idle" | "running" | "paused" | "ringing";

export interface PhaseColors {
  work: string;
  shortBreak: string;
  longBreak: string;
  background: string;
}

export interface PomodoroSettings {
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  sessionsBeforeLongBreak: number;
  autoStartNext: boolean;
  pauseOnLock: boolean;
  soundEnabled: boolean;
  soundVolume: number;
  workSoundPath: string;
  relaxSoundPath: string;
  workColor: string;
  shortBreakColor: string;
  longBreakColor: string;
  backgroundColor: string;
  [key: string]: string | number | boolean;
}

export const DEFAULT_SETTINGS: PomodoroSettings = {
  workMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  sessionsBeforeLongBreak: 4,
  autoStartNext: false,
  pauseOnLock: false,
  soundEnabled: true,
  soundVolume: 80,
  workSoundPath: "",
  relaxSoundPath: "",
  workColor: "#ef4444",
  shortBreakColor: "#22c55e",
  longBreakColor: "#3b82f6",
  backgroundColor: "#000000"
};

export interface TimerSnapshot {
  phase: PomodoroPhase;
  status: TimerStatus;
  remainingSeconds: number;
  totalSeconds: number;
  completedWorkSessions: number;
  sessionsBeforeLongBreak: number;
  colors: PhaseColors;
}

export type ClickOutcome = "started" | "reset" | "silenced";

function parseFiniteNumber(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value !== "string") {
    return fallback;
  }
  const trimmed = value.trim();
  const fullMatch = /^#([0-9a-fA-F]{6})$/.exec(trimmed);
  if (fullMatch) {
    return `#${fullMatch[1].toLowerCase()}`;
  }
  const shortMatch = /^#([0-9a-fA-F]{3})$/.exec(trimmed);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].toLowerCase().split("");
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

export function normalizeSettings(
  raw?: Partial<Record<string, unknown>>
): PomodoroSettings {
  const input = raw ?? {};
  const workMinutes = clamp(
    parseFiniteNumber(input.workMinutes, DEFAULT_SETTINGS.workMinutes),
    0.1,
    180
  );
  const shortBreakMinutes = clamp(
    parseFiniteNumber(
      input.shortBreakMinutes,
      DEFAULT_SETTINGS.shortBreakMinutes
    ),
    0.1,
    60
  );
  const longBreakMinutes = clamp(
    parseFiniteNumber(
      input.longBreakMinutes,
      DEFAULT_SETTINGS.longBreakMinutes
    ),
    0.1,
    120
  );
  const sessionsBeforeLongBreak = Math.round(
    clamp(
      parseFiniteNumber(
        input.sessionsBeforeLongBreak,
        DEFAULT_SETTINGS.sessionsBeforeLongBreak
      ),
      1,
      12
    )
  );
  const soundVolume = Math.round(
    clamp(parseFiniteNumber(input.soundVolume, DEFAULT_SETTINGS.soundVolume), 0, 100)
  );
  const autoStartNext =
    typeof input.autoStartNext === "boolean"
      ? input.autoStartNext
      : input.autoStartNext === "true";
  const pauseOnLock =
    typeof input.pauseOnLock === "boolean"
      ? input.pauseOnLock
      : input.pauseOnLock === "true";
  const soundEnabled =
    typeof input.soundEnabled === "boolean"
      ? input.soundEnabled
      : input.soundEnabled === undefined
        ? DEFAULT_SETTINGS.soundEnabled
        : input.soundEnabled !== "false";
  const legacyCustomSoundPath =
    typeof input.customSoundPath === "string"
      ? input.customSoundPath.trim()
      : "";
  const workSoundPath =
    typeof input.workSoundPath === "string"
      ? input.workSoundPath.trim()
      : legacyCustomSoundPath;
  const relaxSoundPath =
    typeof input.relaxSoundPath === "string"
      ? input.relaxSoundPath.trim()
      : legacyCustomSoundPath;
  const workColor = normalizeHexColor(
    input.workColor,
    DEFAULT_SETTINGS.workColor
  );
  const shortBreakColor = normalizeHexColor(
    input.shortBreakColor,
    DEFAULT_SETTINGS.shortBreakColor
  );
  const longBreakColor = normalizeHexColor(
    input.longBreakColor,
    DEFAULT_SETTINGS.longBreakColor
  );
  const backgroundColor = normalizeHexColor(
    input.backgroundColor,
    DEFAULT_SETTINGS.backgroundColor
  );

  return {
    workMinutes,
    shortBreakMinutes,
    longBreakMinutes,
    sessionsBeforeLongBreak,
    autoStartNext,
    pauseOnLock,
    soundEnabled,
    soundVolume,
    workSoundPath,
    relaxSoundPath,
    workColor,
    shortBreakColor,
    longBreakColor,
    backgroundColor
  };
}

export function settingsNeedSync(
  raw: Partial<Record<string, unknown>> | undefined,
  normalized: PomodoroSettings
): boolean {
  if (!raw || typeof raw !== "object") {
    return true;
  }
  if ("customSoundPath" in raw) {
    return true;
  }
  for (const key of Object.keys(normalized)) {
    if (raw[key] !== normalized[key]) {
      return true;
    }
  }
  return false;
}

export class PomodoroTimerEngine {
  private settings: PomodoroSettings;
  private phase: PomodoroPhase = "work";
  private status: TimerStatus = "idle";
  private completedWorkSessions = 0;
  private totalSeconds: number;
  private remainingSeconds: number;
  private endTimeMs: number | null = null;
  private pausedRemainingMs: number | null = null;
  private lastTickAtMs: number | null = null;
  private pendingNextPhase: PomodoroPhase | null = null;

  constructor(initialSettings?: Partial<Record<string, unknown>>) {
    this.settings = normalizeSettings(initialSettings);
    this.totalSeconds = this.getPhaseDurationSeconds(this.phase);
    this.remainingSeconds = this.totalSeconds;
  }

  getSettings(): PomodoroSettings {
    return { ...this.settings };
  }

  getSnapshot(): TimerSnapshot {
    return {
      phase: this.phase,
      status: this.status,
      remainingSeconds: this.remainingSeconds,
      totalSeconds: this.totalSeconds,
      completedWorkSessions: this.completedWorkSessions,
      sessionsBeforeLongBreak: this.settings.sessionsBeforeLongBreak,
      colors: {
        work: this.settings.workColor,
        shortBreak: this.settings.shortBreakColor,
        longBreak: this.settings.longBreakColor,
        background: this.settings.backgroundColor
      }
    };
  }

  getPhaseDurationSeconds(phase: PomodoroPhase): number {
    const minutes =
      phase === "work"
        ? this.settings.workMinutes
        : phase === "shortBreak"
          ? this.settings.shortBreakMinutes
          : this.settings.longBreakMinutes;
    return Math.max(1, Math.round(minutes * 60));
  }

  /**
   * Updates timer settings. When idle, immediately reflects the new duration for the active section.
   */
  updateSettings(
    raw: Partial<Record<string, unknown>>,
    nowMs: number = Date.now()
  ): TimerSnapshot {
    this.settings = normalizeSettings(raw);
    if (this.completedWorkSessions >= this.settings.sessionsBeforeLongBreak) {
      this.completedWorkSessions =
        this.completedWorkSessions % this.settings.sessionsBeforeLongBreak;
    }

    if (this.status === "idle") {
      this.totalSeconds = this.getPhaseDurationSeconds(this.phase);
      this.remainingSeconds = this.totalSeconds;
    } else if (this.status === "paused" && !this.settings.pauseOnLock) {
      this.resumeFromLock(nowMs);
    }

    return this.getSnapshot();
  }

  /**
   * One-button click behavior:
   * - If idle: starts the current section.
   * - If running or paused: resets the current section back to its full duration and stops.
   * - If ringing: silences the alarm and prepares the next section.
   */
  handleClick(nowMs: number = Date.now()): {
    outcome: ClickOutcome;
    snapshot: TimerSnapshot;
  } {
    if (this.status === "ringing") {
      this.finishRinging(nowMs, false);
      return { outcome: "silenced", snapshot: this.getSnapshot() };
    }

    if (this.status === "running" || this.status === "paused") {
      this.resetCurrentSection();
      return { outcome: "reset", snapshot: this.getSnapshot() };
    }

    this.totalSeconds = this.getPhaseDurationSeconds(this.phase);
    this.remainingSeconds = this.totalSeconds;
    this.status = "running";
    this.endTimeMs = nowMs + this.remainingSeconds * 1000;
    this.pausedRemainingMs = null;
    this.lastTickAtMs = nowMs;
    return { outcome: "started", snapshot: this.getSnapshot() };
  }

  /**
   * Pauses an active countdown when the device is locked (if pauseOnLock is enabled).
   */
  pauseForLock(nowMs: number = Date.now()): {
    changed: boolean;
    snapshot: TimerSnapshot;
  } {
    if (
      !this.settings.pauseOnLock ||
      this.status !== "running" ||
      this.endTimeMs === null
    ) {
      return { changed: false, snapshot: this.getSnapshot() };
    }

    let effectiveEndTimeMs = this.endTimeMs;
    if (this.lastTickAtMs !== null) {
      const gapMs = nowMs - this.lastTickAtMs;
      if (gapMs > 5000) {
        effectiveEndTimeMs += gapMs;
      }
    }

    const remainingMs = Math.max(1000, effectiveEndTimeMs - nowMs);
    this.pausedRemainingMs = remainingMs;
    this.remainingSeconds = Math.min(
      this.totalSeconds,
      Math.ceil(remainingMs / 1000)
    );
    this.status = "paused";
    this.endTimeMs = null;
    this.lastTickAtMs = null;
    return { changed: true, snapshot: this.getSnapshot() };
  }

  /**
   * Resumes a countdown that was paused due to device lock.
   */
  resumeFromLock(nowMs: number = Date.now()): {
    changed: boolean;
    snapshot: TimerSnapshot;
  } {
    if (this.status !== "paused" || this.pausedRemainingMs === null) {
      return { changed: false, snapshot: this.getSnapshot() };
    }

    this.status = "running";
    this.endTimeMs = nowMs + this.pausedRemainingMs;
    this.lastTickAtMs = nowMs;
    this.pausedRemainingMs = null;
    return { changed: true, snapshot: this.getSnapshot() };
  }

  /**
   * Resets only the current section to full duration and stops counting.
   */
  resetCurrentSection(): TimerSnapshot {
    this.status = "idle";
    this.endTimeMs = null;
    this.pausedRemainingMs = null;
    this.lastTickAtMs = null;
    this.pendingNextPhase = null;
    this.totalSeconds = this.getPhaseDurationSeconds(this.phase);
    this.remainingSeconds = this.totalSeconds;
    return this.getSnapshot();
  }

  /**
   * Advances to the next Pomodoro section (used on long press or PI action).
   */
  skipToNextSection(): TimerSnapshot {
    const nextPhase = this.computeNextPhase(true);
    this.phase = nextPhase;
    this.status = "idle";
    this.endTimeMs = null;
    this.pausedRemainingMs = null;
    this.lastTickAtMs = null;
    this.pendingNextPhase = null;
    this.totalSeconds = this.getPhaseDurationSeconds(this.phase);
    this.remainingSeconds = this.totalSeconds;
    return this.getSnapshot();
  }

  /**
   * Resets the full Pomodoro cycle back to Work #1.
   */
  resetCycle(): TimerSnapshot {
    this.phase = "work";
    this.completedWorkSessions = 0;
    this.status = "idle";
    this.endTimeMs = null;
    this.pausedRemainingMs = null;
    this.lastTickAtMs = null;
    this.pendingNextPhase = null;
    this.totalSeconds = this.getPhaseDurationSeconds("work");
    this.remainingSeconds = this.totalSeconds;
    return this.getSnapshot();
  }

  /**
   * Advances the countdown based on current timestamp.
   * Returns completed=true on the exact tick when a section reaches 00:00.
   */
  tick(nowMs: number = Date.now()): {
    changed: boolean;
    completed: boolean;
    completedPhase: PomodoroPhase | null;
    snapshot: TimerSnapshot;
  } {
    if (this.status !== "running" || this.endTimeMs === null) {
      return {
        changed: false,
        completed: false,
        completedPhase: null,
        snapshot: this.getSnapshot()
      };
    }

    // If pauseOnLock is enabled and the OS suspended execution (e.g. lid close/sleep),
    // exclude the suspended gap from the countdown.
    if (this.settings.pauseOnLock && this.lastTickAtMs !== null) {
      const gapMs = nowMs - this.lastTickAtMs;
      if (gapMs > 5000) {
        this.endTimeMs += gapMs;
      }
    }
    this.lastTickAtMs = nowMs;

    const msLeft = this.endTimeMs - nowMs;
    if (msLeft <= 0) {
      const completedPhase = this.phase;
      this.remainingSeconds = 0;
      this.endTimeMs = null;
      this.lastTickAtMs = null;
      const nextPhase = this.computeNextPhase(false);

      if (this.settings.autoStartNext) {
        this.phase = nextPhase;
        this.totalSeconds = this.getPhaseDurationSeconds(this.phase);
        this.remainingSeconds = this.totalSeconds;
        this.status = "running";
        this.endTimeMs = nowMs + this.remainingSeconds * 1000;
        this.lastTickAtMs = nowMs;
        this.pendingNextPhase = null;
      } else {
        this.status = "ringing";
        this.pendingNextPhase = nextPhase;
      }

      return {
        changed: true,
        completed: true,
        completedPhase,
        snapshot: this.getSnapshot()
      };
    }

    const nextRemaining = Math.ceil(msLeft / 1000);
    if (nextRemaining !== this.remainingSeconds) {
      this.remainingSeconds = Math.min(this.totalSeconds, nextRemaining);
      return {
        changed: true,
        completed: false,
        completedPhase: null,
        snapshot: this.getSnapshot()
      };
    }

    return {
      changed: false,
      completed: false,
      completedPhase: null,
      snapshot: this.getSnapshot()
    };
  }

  /**
   * Called after the alarm sound finishes playing (or is silenced) to land cleanly on the next section.
   */
  finishRinging(nowMs: number = Date.now(), autoStartAllowed: boolean = true): TimerSnapshot {
    if (this.status !== "ringing") {
      return this.getSnapshot();
    }

    const nextPhase = this.pendingNextPhase ?? this.computeNextPhase(false);
    this.phase = nextPhase;
    this.pendingNextPhase = null;
    this.totalSeconds = this.getPhaseDurationSeconds(this.phase);
    this.remainingSeconds = this.totalSeconds;

    if (autoStartAllowed && this.settings.autoStartNext) {
      this.status = "running";
      this.endTimeMs = nowMs + this.remainingSeconds * 1000;
      this.lastTickAtMs = nowMs;
    } else {
      this.status = "idle";
      this.endTimeMs = null;
      this.lastTickAtMs = null;
    }

    return this.getSnapshot();
  }

  private computeNextPhase(isManualSkip: boolean): PomodoroPhase {
    if (this.phase === "work") {
      if (!isManualSkip) {
        this.completedWorkSessions += 1;
        if (this.completedWorkSessions >= this.settings.sessionsBeforeLongBreak) {
          return "longBreak";
        }
        return "shortBreak";
      }

      // Manual skip from work advances to the break that follows the current work slot
      const projectedCount = this.completedWorkSessions + 1;
      if (projectedCount >= this.settings.sessionsBeforeLongBreak) {
        this.completedWorkSessions = this.settings.sessionsBeforeLongBreak;
        return "longBreak";
      }
      this.completedWorkSessions = projectedCount;
      return "shortBreak";
    }

    if (this.phase === "longBreak") {
      this.completedWorkSessions = 0;
      return "work";
    }

    return "work";
  }
}
