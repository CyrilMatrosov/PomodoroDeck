import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DEFAULT_WORK_ALARM_PATH = resolve(__dirname, "../sounds/default-alarm.wav");
const DEFAULT_RELAX_ALARM_PATH = resolve(
  __dirname,
  "../sounds/default-relax-alarm.wav"
);

export type AlarmSoundKind = "work" | "relax";

export interface PlaySoundOptions {
  kind?: AlarmSoundKind;
  customSoundPath?: string;
  volumePercent?: number;
  onEnded?: () => void;
  onError?: (err: Error) => void;
}

export class SoundPlayer {
  private activeProcess: ChildProcess | null = null;
  private playbackToken = 0;

  getDefaultAlarmPath(kind: AlarmSoundKind = "work"): string {
    if (kind === "relax" && existsSync(DEFAULT_RELAX_ALARM_PATH)) {
      return DEFAULT_RELAX_ALARM_PATH;
    }
    return DEFAULT_WORK_ALARM_PATH;
  }

  resolveSoundPath(
    customSoundPath?: string,
    kind: AlarmSoundKind = "work"
  ): string {
    const trimmed = customSoundPath?.trim();
    if (trimmed && existsSync(trimmed)) {
      return trimmed;
    }
    return this.getDefaultAlarmPath(kind);
  }

  isPlaying(): boolean {
    return this.activeProcess !== null;
  }

  stop(): void {
    this.playbackToken += 1;
    if (this.activeProcess) {
      const proc = this.activeProcess;
      this.activeProcess = null;
      try {
        proc.kill("SIGTERM");
      } catch {
        // Ignore if process already exited
      }
    }
  }

  play(options: PlaySoundOptions = {}): boolean {
    this.stop();

    const kind = options.kind ?? "work";
    const filePath = this.resolveSoundPath(options.customSoundPath, kind);
    if (!existsSync(filePath)) {
      options.onError?.(new Error(`Alarm sound file not found: ${filePath}`));
      options.onEnded?.();
      return false;
    }

    const volume = Math.max(
      0,
      Math.min(1, (options.volumePercent ?? 80) / 100)
    );
    const token = this.playbackToken;

    let child: ChildProcess | null = null;

    if (process.platform === "darwin") {
      child = spawn("/usr/bin/afplay", ["-v", volume.toFixed(2), filePath], {
        stdio: "ignore"
      });
    } else if (process.platform === "win32") {
      const escapedPath = filePath.replace(/'/g, "''");
      const psScript = [
        "Add-Type -AssemblyName PresentationCore;",
        "$p = New-Object System.Windows.Media.MediaPlayer;",
        `$p.Volume = ${volume.toFixed(2)};`,
        `$p.Open([Uri]'${escapedPath}');`,
        "$p.Play();",
        "Start-Sleep -Milliseconds 300;",
        "while (-not $p.NaturalDuration.HasTimeSpan) { Start-Sleep -Milliseconds 100 }",
        "$dur = [int][Math]::Ceiling($p.NaturalDuration.TimeSpan.TotalMilliseconds);",
        "if ($dur -gt 300) { Start-Sleep -Milliseconds ($dur - 300) }",
        "$p.Stop(); $p.Close();"
      ].join(" ");
      child = spawn(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", psScript],
        { stdio: "ignore" }
      );
    } else {
      options.onError?.(new Error(`Unsupported audio platform: ${process.platform}`));
      options.onEnded?.();
      return false;
    }

    this.activeProcess = child;

    const finalize = () => {
      if (this.playbackToken !== token) {
        return;
      }
      this.activeProcess = null;
      options.onEnded?.();
    };

    child.once("error", (err) => {
      if (this.playbackToken !== token) {
        return;
      }
      this.activeProcess = null;
      options.onError?.(err);
      options.onEnded?.();
    });

    child.once("exit", () => {
      finalize();
    });

    return true;
  }
}
