import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatTime, renderKeySvg } from "../src/key-renderer.ts";
import {
  parseMacOsLockState,
  parseWindowsLockState
} from "../src/lock-monitor.ts";
import {
  DEFAULT_SETTINGS,
  normalizeHexColor,
  normalizeSettings,
  PomodoroTimerEngine,
  settingsNeedSync
} from "../src/timer-engine.ts";

describe("normalizeSettings", () => {
  it("applies defaults for empty input", () => {
    const s = normalizeSettings();
    assert.deepEqual(s, DEFAULT_SETTINGS);
  });

  it("parses numeric strings and clamps out-of-range values", () => {
    const s = normalizeSettings({
      workMinutes: "30",
      shortBreakMinutes: "-5",
      longBreakMinutes: "999",
      sessionsBeforeLongBreak: "0",
      soundVolume: "150",
      soundEnabled: false,
      autoStartNext: "true"
    });
    assert.equal(s.workMinutes, 30);
    assert.equal(s.shortBreakMinutes, 0.1);
    assert.equal(s.longBreakMinutes, 120);
    assert.equal(s.sessionsBeforeLongBreak, 1);
    assert.equal(s.soundVolume, 100);
    assert.equal(s.soundEnabled, false);
    assert.equal(s.autoStartNext, true);
  });

  it("normalizes custom section hex colors with fallback", () => {
    assert.equal(normalizeHexColor("#AbC", "#ef4444"), "#aabbcc");
    assert.equal(normalizeHexColor("#1234EF", "#ef4444"), "#1234ef");
    assert.equal(normalizeHexColor("not-a-color", "#ef4444"), "#ef4444");

    const s = normalizeSettings({
      workColor: "#ff8800",
      shortBreakColor: "#0f0",
      longBreakColor: "invalid",
      backgroundColor: "#123456"
    });
    assert.equal(s.workColor, "#ff8800");
    assert.equal(s.shortBreakColor, "#00ff00");
    assert.equal(s.longBreakColor, DEFAULT_SETTINGS.longBreakColor);
    assert.equal(s.backgroundColor, "#123456");
    assert.equal(DEFAULT_SETTINGS.backgroundColor, "#000000");
  });

  it("supports separate work and relax sound paths with legacy migration", () => {
    const separate = normalizeSettings({
      workSoundPath: "/sounds/work.wav",
      relaxSoundPath: "/sounds/relax.mp3"
    });
    assert.equal(separate.workSoundPath, "/sounds/work.wav");
    assert.equal(separate.relaxSoundPath, "/sounds/relax.mp3");

    const migrated = normalizeSettings({
      customSoundPath: "/sounds/legacy.wav"
    });
    assert.equal(migrated.workSoundPath, "/sounds/legacy.wav");
    assert.equal(migrated.relaxSoundPath, "/sounds/legacy.wav");
  });

  it("detects when saved settings need migration or default backfill", () => {
    assert.equal(settingsNeedSync(undefined, DEFAULT_SETTINGS), true);
    assert.equal(settingsNeedSync({}, DEFAULT_SETTINGS), true);
    assert.equal(
      settingsNeedSync({ ...DEFAULT_SETTINGS, customSoundPath: "" }, DEFAULT_SETTINGS),
      true
    );
    assert.equal(settingsNeedSync({ ...DEFAULT_SETTINGS }, DEFAULT_SETTINGS), false);
  });
});

describe("PomodoroTimerEngine", () => {
  it("starts on first click and resets current section when clicked while running", () => {
    const engine = new PomodoroTimerEngine({ workMinutes: 25 });
    const t0 = 1_000_000;

    assert.equal(engine.getSnapshot().status, "idle");
    assert.equal(engine.getSnapshot().remainingSeconds, 1500);

    // Click to start
    const started = engine.handleClick(t0);
    assert.equal(started.outcome, "started");
    assert.equal(started.snapshot.status, "running");

    // Advance 90 seconds
    const ticked = engine.tick(t0 + 90_000);
    assert.equal(ticked.changed, true);
    assert.equal(ticked.completed, false);
    assert.equal(ticked.snapshot.remainingSeconds, 1410);

    // Click while running -> resets current section back to 25:00 and stops
    const reset = engine.handleClick(t0 + 95_000);
    assert.equal(reset.outcome, "reset");
    assert.equal(reset.snapshot.phase, "work");
    assert.equal(reset.snapshot.status, "idle");
    assert.equal(reset.snapshot.remainingSeconds, 1500);
    assert.equal(reset.snapshot.completedWorkSessions, 0);
  });

  it("cycles through work, short breaks, and long break", () => {
    const engine = new PomodoroTimerEngine({
      workMinutes: 1,
      shortBreakMinutes: 0.5,
      longBreakMinutes: 2,
      sessionsBeforeLongBreak: 2
    });

    let now = 10_000;

    // Work #1 -> Short Break
    engine.handleClick(now);
    let res = engine.tick(now + 60_000);
    assert.equal(res.completed, true);
    assert.equal(res.completedPhase, "work");
    assert.equal(res.snapshot.status, "ringing");
    engine.finishRinging(now + 63_000);
    assert.equal(engine.getSnapshot().phase, "shortBreak");
    assert.equal(engine.getSnapshot().remainingSeconds, 30);
    assert.equal(engine.getSnapshot().completedWorkSessions, 1);

    // Clicking during short break resets only short break (does not go back to work)
    now += 70_000;
    engine.handleClick(now);
    engine.tick(now + 10_000);
    const resetBreak = engine.handleClick(now + 10_500);
    assert.equal(resetBreak.outcome, "reset");
    assert.equal(resetBreak.snapshot.phase, "shortBreak");
    assert.equal(resetBreak.snapshot.remainingSeconds, 30);

    // Complete Short Break -> Work #2
    engine.handleClick(now + 11_000);
    res = engine.tick(now + 41_000);
    assert.equal(res.completed, true);
    assert.equal(res.completedPhase, "shortBreak");
    engine.finishRinging(now + 44_000);
    assert.equal(engine.getSnapshot().phase, "work");
    assert.equal(engine.getSnapshot().completedWorkSessions, 1);

    // Complete Work #2 -> Long Break
    now += 50_000;
    engine.handleClick(now);
    res = engine.tick(now + 60_000);
    assert.equal(res.completed, true);
    // Click while ringing silences alarm and lands on idle Long Break
    const silenced = engine.handleClick(now + 61_000);
    assert.equal(silenced.outcome, "silenced");
    assert.equal(silenced.snapshot.phase, "longBreak");
    assert.equal(silenced.snapshot.status, "idle");
    assert.equal(silenced.snapshot.remainingSeconds, 120);

    // Complete Long Break -> Work #1 with completedWorkSessions reset to 0
    now += 70_000;
    engine.handleClick(now);
    engine.tick(now + 120_000);
    engine.finishRinging(now + 123_000);
    assert.equal(engine.getSnapshot().phase, "work");
    assert.equal(engine.getSnapshot().completedWorkSessions, 0);
  });

  it("updates idle duration immediately when settings change", () => {
    const engine = new PomodoroTimerEngine({ workMinutes: 25 });
    const updated = engine.updateSettings({ workMinutes: 40 });
    assert.equal(updated.remainingSeconds, 2400);
    assert.equal(updated.totalSeconds, 2400);
  });

  it("supports auto-starting the next section", () => {
    const engine = new PomodoroTimerEngine({
      workMinutes: 1,
      shortBreakMinutes: 2,
      autoStartNext: true
    });
    const t0 = 5_000;
    engine.handleClick(t0);
    const res = engine.tick(t0 + 60_000);
    assert.equal(res.completed, true);
    assert.equal(res.snapshot.phase, "shortBreak");
    assert.equal(res.snapshot.status, "running");
    assert.equal(res.snapshot.remainingSeconds, 120);
  });

  it("pauses on lock and resumes on unlock when pauseOnLock is enabled", () => {
    const engine = new PomodoroTimerEngine({
      workMinutes: 10,
      pauseOnLock: true
    });
    const t0 = 1_000_000;
    engine.handleClick(t0);
    for (let s = 1; s <= 60; s++) {
      engine.tick(t0 + s * 1000);
    }
    assert.equal(engine.getSnapshot().remainingSeconds, 540);

    // Lock device 2s later -> freezes at 538s
    const paused = engine.pauseForLock(t0 + 62_000);
    assert.equal(paused.changed, true);
    assert.equal(paused.snapshot.status, "paused");
    assert.equal(paused.snapshot.remainingSeconds, 538);

    // Ticks while paused do not advance countdown
    const duringPause = engine.tick(t0 + 300_000);
    assert.equal(duringPause.changed, false);
    assert.equal(duringPause.snapshot.remainingSeconds, 538);

    // Unlock 10 minutes later -> resumes with exact 538s left
    const resumed = engine.resumeFromLock(t0 + 662_000);
    assert.equal(resumed.changed, true);
    assert.equal(resumed.snapshot.status, "running");
    assert.equal(resumed.snapshot.remainingSeconds, 538);

    for (let s = 1; s <= 10; s++) {
      engine.tick(t0 + 662_000 + s * 1000);
    }
    assert.equal(engine.getSnapshot().remainingSeconds, 528);
  });

  it("continues countdown on lock when pauseOnLock is disabled", () => {
    const engine = new PomodoroTimerEngine({
      workMinutes: 10,
      pauseOnLock: false
    });
    const t0 = 1_000_000;
    engine.handleClick(t0);

    const attempt = engine.pauseForLock(t0 + 60_000);
    assert.equal(attempt.changed, false);
    assert.equal(attempt.snapshot.status, "running");

    const afterWait = engine.tick(t0 + 180_000);
    assert.equal(afterWait.snapshot.remainingSeconds, 420);
  });

  it("excludes OS sleep gaps when pauseOnLock is enabled and resumes if toggled off while paused", () => {
    const engine = new PomodoroTimerEngine({
      workMinutes: 10,
      pauseOnLock: true
    });
    const t0 = 1_000_000;
    engine.handleClick(t0);
    engine.tick(t0 + 2_000);
    assert.equal(engine.getSnapshot().remainingSeconds, 598);

    // Simulate a 5-minute OS sleep gap directly followed by wake-on-lock pause
    const pausedAfterSleep = engine.pauseForLock(t0 + 302_000);
    assert.equal(pausedAfterSleep.changed, true);
    assert.equal(pausedAfterSleep.snapshot.status, "paused");
    assert.equal(pausedAfterSleep.snapshot.remainingSeconds, 598);

    // Toggle pauseOnLock off while paused -> automatically resumes
    const updated = engine.updateSettings(
      { workMinutes: 10, pauseOnLock: false },
      t0 + 310_000
    );
    assert.equal(updated.status, "running");
    assert.equal(updated.remainingSeconds, 598);
  });
});

describe("lock-monitor parsers", () => {
  it("parses macOS ioreg IOConsoleUsers lock state", () => {
    const unlocked =
      '  "IOConsoleUsers" = ({"kCGSSessionOnConsoleKey"=Yes,"kCGSSessionUserNameKey"="user"})';
    const locked =
      '  "IOConsoleUsers" = ({"kCGSSessionOnConsoleKey"=Yes,"CGSSessionScreenIsLocked"=Yes})';
    const switchedOut =
      '  "IOConsoleUsers" = ({"kCGSSessionOnConsoleKey"=No})';

    assert.equal(parseMacOsLockState(unlocked), false);
    assert.equal(parseMacOsLockState(locked), true);
    assert.equal(parseMacOsLockState(switchedOut), true);
    assert.equal(parseMacOsLockState(""), false);
  });

  it("parses Windows tasklist LogonUI output", () => {
    assert.equal(parseWindowsLockState("LogonUI.exe   1234 Console  1  45,000 K"), true);
    assert.equal(parseWindowsLockState("INFO: No tasks are running"), false);
  });
});

describe("key-renderer", () => {
  it("formats durations cleanly", () => {
    assert.equal(formatTime(1500), "25:00");
    assert.equal(formatTime(65), "01:05");
    assert.equal(formatTime(0), "00:00");
  });

  it("renders valid SVG for idle, running, and ringing states", () => {
    const svg = renderKeySvg({
      phase: "work",
      status: "running",
      remainingSeconds: 750,
      totalSeconds: 1500,
      completedWorkSessions: 2,
      sessionsBeforeLongBreak: 4,
      colors: {
        work: "#ff8800",
        shortBreak: "#22c55e",
        longBreak: "#3b82f6",
        background: "#000000"
      }
    });
    assert.ok(svg.startsWith("<svg "));
    assert.ok(svg.includes("WORK"));
    assert.ok(svg.includes("12:30"));
    assert.ok(svg.includes("#ff8800"));
    assert.ok(svg.includes('fill="#000000"'));
    assert.ok(svg.includes('fill="#ffffff"'));
    assert.ok(!svg.includes("<polygon"));
    assert.ok(!svg.includes('cy="27"'));

    const lightBgSvg = renderKeySvg({
      phase: "work",
      status: "idle",
      remainingSeconds: 1500,
      totalSeconds: 1500,
      completedWorkSessions: 0,
      sessionsBeforeLongBreak: 4,
      colors: {
        work: "#ef4444",
        shortBreak: "#22c55e",
        longBreak: "#3b82f6",
        background: "#f8fafc"
      }
    });
    assert.ok(lightBgSvg.includes('fill="#f8fafc"'));
    assert.ok(lightBgSvg.includes('fill="#111111"'));

    const ringingSvg = renderKeySvg({
      phase: "shortBreak",
      status: "ringing",
      remainingSeconds: 0,
      totalSeconds: 300,
      completedWorkSessions: 1,
      sessionsBeforeLongBreak: 4,
      colors: {
        work: "#ef4444",
        shortBreak: "#22c55e",
        longBreak: "#3b82f6",
        background: "#000000"
      }
    });
    assert.ok(ringingSvg.includes("DONE!"));
    assert.ok(ringingSvg.includes("00:00"));

    const pausedSvg = renderKeySvg({
      phase: "work",
      status: "paused",
      remainingSeconds: 900,
      totalSeconds: 1500,
      completedWorkSessions: 1,
      sessionsBeforeLongBreak: 4,
      colors: {
        work: "#ef4444",
        shortBreak: "#22c55e",
        longBreak: "#3b82f6",
        background: "#000000"
      }
    });
    assert.ok(pausedSvg.includes("PAUSED"));
    assert.ok(pausedSvg.includes("15:00"));
  });
});
