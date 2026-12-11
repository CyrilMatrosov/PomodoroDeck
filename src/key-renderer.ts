import type { PomodoroPhase, TimerSnapshot } from "./timer-engine.js";

interface PhaseTheme {
  label: string;
  accent: string;
  accentDim: string;
  labelColor: string;
}

const PHASE_LABELS: Record<PomodoroPhase, string> = {
  work: "WORK",
  shortBreak: "SHORT",
  longBreak: "LONG"
};

const DEFAULT_PHASE_COLORS: Record<PomodoroPhase, string> = {
  work: "#ef4444",
  shortBreak: "#22c55e",
  longBreak: "#3b82f6"
};

const DEFAULT_BG = "#000000";

function sanitizeHexColor(value: string | undefined, fallback: string): string {
  if (!value) {
    return fallback;
  }
  const trimmed = value.trim();
  const full = /^#([0-9a-fA-F]{6})$/.exec(trimmed);
  if (full) {
    return `#${full[1].toLowerCase()}`;
  }
  const short = /^#([0-9a-fA-F]{3})$/.exec(trimmed);
  if (short) {
    const [r, g, b] = short[1].toLowerCase().split("");
    return `#${r}${r}${g}${g}${b}${b}`;
  }
  return fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = sanitizeHexColor(hex, "#ef4444").slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (n: number) =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${clampByte(r)}${clampByte(g)}${clampByte(b)}`;
}

function blendHex(hexA: string, hexB: string, ratioB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const t = Math.max(0, Math.min(1, ratioB));
  return rgbToHex(
    r1 + (r2 - r1) * t,
    g1 + (g2 - g1) * t,
    b1 + (b2 - b1) * t
  );
}

function isLightColor(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62;
}

function buildPhaseTheme(
  phase: PomodoroPhase,
  accentHex: string | undefined,
  bgHex: string,
  lightBg: boolean
): PhaseTheme {
  const accent = sanitizeHexColor(accentHex, DEFAULT_PHASE_COLORS[phase]);
  return {
    label: PHASE_LABELS[phase],
    accent,
    accentDim: blendHex(accent, bgHex, 0.45),
    labelColor: lightBg
      ? blendHex(accent, "#000000", 0.35)
      : blendHex(accent, "#ffffff", 0.55)
  };
}

export function formatTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function renderSessionIndicator(
  completedWorkSessions: number,
  sessionsBeforeLongBreak: number,
  accent: string,
  inactiveColor: string
): string {
  if (sessionsBeforeLongBreak <= 6) {
    const spacing = 12;
    const totalWidth = (sessionsBeforeLongBreak - 1) * spacing;
    const startX = 72 - totalWidth / 2;
    const dots: string[] = [];
    for (let i = 0; i < sessionsBeforeLongBreak; i++) {
      const filled = i < completedWorkSessions;
      const cx = (startX + i * spacing).toFixed(1);
      dots.push(
        `<circle cx="${cx}" cy="106" r="3.6" fill="${filled ? accent : inactiveColor}"/>`
      );
    }
    return dots.join("");
  }

  return `<text x="72" y="110" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="13" font-weight="700" fill="${inactiveColor}">${completedWorkSessions}/${sessionsBeforeLongBreak}</text>`;
}

export function renderKeySvg(snapshot: TimerSnapshot): string {
  const bgColor = sanitizeHexColor(snapshot.colors?.background, DEFAULT_BG);
  const lightBg = isLightColor(bgColor);
  const phaseColor = snapshot.colors?.[snapshot.phase];
  const theme = buildPhaseTheme(snapshot.phase, phaseColor, bgColor, lightBg);
  const isRinging = snapshot.status === "ringing";
  const isRunning = snapshot.status === "running";
  const isPaused = snapshot.status === "paused";

  const radius = 57;
  const circumference = 2 * Math.PI * radius;
  const progress =
    snapshot.totalSeconds > 0
      ? Math.max(0, Math.min(1, snapshot.remainingSeconds / snapshot.totalSeconds))
      : 0;

  const ringColor = isRinging
    ? "#f59e0b"
    : isRunning
      ? theme.accent
      : theme.accentDim;
  const trackColor = lightBg
    ? blendHex(bgColor, "#000000", 0.16)
    : blendHex(bgColor, "#ffffff", 0.14);
  const inactiveDotColor = lightBg
    ? blendHex(bgColor, "#000000", 0.28)
    : blendHex(bgColor, "#ffffff", 0.24);
  const timeColor = lightBg ? "#111111" : "#ffffff";

  const labelText = isRinging ? "DONE!" : isPaused ? "PAUSED" : theme.label;
  const labelColor = isRinging
    ? lightBg
      ? "#b45309"
      : "#fde68a"
    : theme.labelColor;

  const timeText = formatTime(snapshot.remainingSeconds);
  const timeFontSize = timeText.length > 5 ? 27 : 33;

  const dashOffset = isRinging ? 0 : circumference * (1 - progress);
  const strokeDashArray = circumference.toFixed(2);
  const strokeDashOffset = dashOffset.toFixed(2);

  const indicator = renderSessionIndicator(
    snapshot.completedWorkSessions,
    snapshot.sessionsBeforeLongBreak,
    isRinging ? "#f59e0b" : theme.accent,
    inactiveDotColor
  );

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144" fill="none">`,
    `<rect width="144" height="144" fill="${bgColor}"/>`,
    `<circle cx="72" cy="72" r="${radius}" stroke="${trackColor}" stroke-width="8"/>`,
    `<circle cx="72" cy="72" r="${radius}" stroke="${ringColor}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${strokeDashArray}" stroke-dashoffset="${strokeDashOffset}" transform="rotate(-90 72 72)"/>`,
    `<text x="72" y="46" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="14" font-weight="700" letter-spacing="1.4" fill="${labelColor}">${labelText}</text>`,
    `<text x="72" y="83" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="${timeFontSize}" font-weight="700" fill="${timeColor}">${timeText}</text>`,
    indicator,
    `</svg>`
  ].join("");
}

export function renderKeyDataUri(snapshot: TimerSnapshot): string {
  return `data:image/svg+xml,${encodeURIComponent(renderKeySvg(snapshot))}`;
}
