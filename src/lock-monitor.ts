import { execFile } from "node:child_process";

const POLL_INTERVAL_MS = 1000;

/**
 * Parses `ioreg -n Root -d1` output on macOS to determine if the screen is locked.
 */
export function parseMacOsLockState(output: string): boolean {
  const consoleLine = output
    .split(/\r?\n/)
    .find((line) => line.includes('"IOConsoleUsers"'));
  if (!consoleLine) {
    return false;
  }
  if (/"CGSSessionScreenIsLocked"\s*=\s*Yes/i.test(consoleLine)) {
    return true;
  }
  if (!/"kCGSSessionOnConsoleKey"\s*=\s*Yes/i.test(consoleLine)) {
    return true;
  }
  return false;
}

/**
 * Parses `tasklist /FI "IMAGENAME eq LogonUI.exe" /NH` output on Windows.
 */
export function parseWindowsLockState(output: string): boolean {
  return /LogonUI\.exe/i.test(output);
}

export function queryScreenLocked(): Promise<boolean> {
  return new Promise((resolve) => {
    if (process.platform === "darwin") {
      execFile(
        "/usr/sbin/ioreg",
        ["-n", "Root", "-d1"],
        { maxBuffer: 2 * 1024 * 1024 },
        (err, stdout) => {
          if (err) {
            resolve(false);
            return;
          }
          resolve(parseMacOsLockState(stdout));
        }
      );
      return;
    }

    if (process.platform === "win32") {
      execFile(
        "tasklist.exe",
        ["/FI", "IMAGENAME eq LogonUI.exe", "/NH"],
        { windowsHide: true },
        (err, stdout) => {
          if (err) {
            resolve(false);
            return;
          }
          resolve(parseWindowsLockState(stdout));
        }
      );
      return;
    }

    resolve(false);
  });
}

export interface ScreenLockMonitorOptions {
  onLock: () => void;
  onUnlock: () => void;
  pollIntervalMs?: number;
}

export class ScreenLockMonitor {
  private readonly onLock: () => void;
  private readonly onUnlock: () => void;
  private readonly pollIntervalMs: number;
  private interval: ReturnType<typeof setInterval> | null = null;
  private checking = false;
  private locked = false;

  constructor(options: ScreenLockMonitorOptions) {
    this.onLock = options.onLock;
    this.onUnlock = options.onUnlock;
    this.pollIntervalMs = options.pollIntervalMs ?? POLL_INTERVAL_MS;
  }

  isLocked(): boolean {
    return this.locked;
  }

  isRunning(): boolean {
    return this.interval !== null;
  }

  start(): void {
    if (this.interval !== null) {
      return;
    }
    void this.checkNow();
    this.interval = setInterval(() => {
      void this.checkNow();
    }, this.pollIntervalMs);
  }

  stop(): void {
    if (this.interval !== null) {
      clearInterval(this.interval);
      this.interval = null;
    }
    this.locked = false;
  }

  async checkNow(): Promise<void> {
    if (this.checking) {
      return;
    }
    this.checking = true;
    try {
      const nextLocked = await queryScreenLocked();
      if (this.interval === null && !this.locked) {
        return;
      }
      if (nextLocked !== this.locked) {
        this.locked = nextLocked;
        if (nextLocked) {
          this.onLock();
        } else {
          this.onUnlock();
        }
      }
    } finally {
      this.checking = false;
    }
  }
}
