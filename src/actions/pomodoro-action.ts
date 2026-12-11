import streamDeck, {
  action,
  type Action,
  type DidReceiveSettingsEvent,
  type KeyDownEvent,
  type KeyUpEvent,
  type SendToPluginEvent,
  SingletonAction,
  type WillAppearEvent,
  type WillDisappearEvent
} from "@elgato/streamdeck";
import type { JsonValue } from "@elgato/utils";
import { renderKeyDataUri } from "../key-renderer.js";
import { ScreenLockMonitor } from "../lock-monitor.js";
import { SoundPlayer } from "../sound-player.js";
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  type PomodoroPhase,
  type PomodoroSettings,
  PomodoroTimerEngine,
  settingsNeedSync
} from "../timer-engine.js";

const LONG_PRESS_MS = 700;
const TICK_INTERVAL_MS = 250;
const SILENT_DONE_FLASH_MS = 2000;

interface TimerInstance {
  id: string;
  engine: PomodoroTimerEngine;
  soundPlayer: SoundPlayer;
  actionRef: Action<PomodoroSettings> | null;
  tickInterval: ReturnType<typeof setInterval> | null;
  holdTimer: ReturnType<typeof setTimeout> | null;
  ringTimer: ReturnType<typeof setTimeout> | null;
  holdTriggered: boolean;
}

function isPlainObject(value: JsonValue): value is Record<string, JsonValue> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

@action({ UUID: "com.pomodorodesk.timer" })
export class PomodoroAction extends SingletonAction<PomodoroSettings> {
  private readonly instances = new Map<string, TimerInstance>();
  private readonly lockMonitor: ScreenLockMonitor;

  constructor() {
    super();
    this.lockMonitor = new ScreenLockMonitor({
      onLock: () => this.handleDeviceLocked(),
      onUnlock: () => this.handleDeviceUnlocked()
    });
    streamDeck.system.onSystemDidWakeUp(() => {
      if (this.lockMonitor.isRunning()) {
        void this.lockMonitor.checkNow();
      }
    });
  }

  override async onWillAppear(
    ev: WillAppearEvent<PomodoroSettings>
  ): Promise<void> {
    const normalized = normalizeSettings(ev.payload.settings);
    let instance = this.instances.get(ev.action.id);

    if (!instance) {
      instance = {
        id: ev.action.id,
        engine: new PomodoroTimerEngine(normalized),
        soundPlayer: new SoundPlayer(),
        actionRef: ev.action,
        tickInterval: null,
        holdTimer: null,
        ringTimer: null,
        holdTriggered: false
      };
      this.instances.set(ev.action.id, instance);
    } else {
      instance.actionRef = ev.action;
      instance.engine.updateSettings(normalized);
    }

    // Persist defaults and migrate older saved profiles so the Property Inspector stays in sync
    if (settingsNeedSync(ev.payload.settings, normalized)) {
      await ev.action.setSettings(normalized);
    }

    await this.render(instance);
  }

  override onWillDisappear(ev: WillDisappearEvent<PomodoroSettings>): void {
    const instance = this.instances.get(ev.action.id);
    if (!instance) {
      return;
    }

    if (instance.holdTimer) {
      clearTimeout(instance.holdTimer);
      instance.holdTimer = null;
    }
    instance.holdTriggered = false;
    instance.actionRef = null;
  }

  override async onDidReceiveSettings(
    ev: DidReceiveSettingsEvent<PomodoroSettings>
  ): Promise<void> {
    const instance = this.getOrCreateInstance(ev.action, ev.payload.settings);
    const prevStatus = instance.engine.getSnapshot().status;
    instance.engine.updateSettings(ev.payload.settings, Date.now());
    const nextStatus = instance.engine.getSnapshot().status;
    if (prevStatus === "paused" && nextStatus === "running") {
      this.startTicking(instance);
    }
    this.syncLockMonitor();
    await this.render(instance);
  }

  override onKeyDown(ev: KeyDownEvent<PomodoroSettings>): void {
    const instance = this.getOrCreateInstance(ev.action, ev.payload.settings);
    instance.holdTriggered = false;

    if (instance.holdTimer) {
      clearTimeout(instance.holdTimer);
    }

    instance.holdTimer = setTimeout(() => {
      instance.holdTimer = null;
      instance.holdTriggered = true;
      this.stopTicking(instance);
      this.clearRingTimer(instance);
      instance.soundPlayer.stop();
      instance.engine.skipToNextSection();
      this.syncLockMonitor();
      void this.render(instance);
    }, LONG_PRESS_MS);
  }

  override async onKeyUp(ev: KeyUpEvent<PomodoroSettings>): Promise<void> {
    const instance = this.getOrCreateInstance(ev.action, ev.payload.settings);

    if (instance.holdTimer) {
      clearTimeout(instance.holdTimer);
      instance.holdTimer = null;
    }

    if (instance.holdTriggered) {
      instance.holdTriggered = false;
      return;
    }

    const { outcome } = instance.engine.handleClick(Date.now());

    if (outcome === "started") {
      this.clearRingTimer(instance);
      instance.soundPlayer.stop();
      this.startTicking(instance);
    } else if (outcome === "reset") {
      this.stopTicking(instance);
      this.clearRingTimer(instance);
      instance.soundPlayer.stop();
    } else if (outcome === "silenced") {
      this.clearRingTimer(instance);
      instance.soundPlayer.stop();
    }

    this.syncLockMonitor();
    await this.render(instance);
  }

  override async onSendToPlugin(
    ev: SendToPluginEvent<JsonValue, PomodoroSettings>
  ): Promise<void> {
    if (!isPlainObject(ev.payload)) {
      return;
    }

    const eventName = ev.payload.event;
    if (typeof eventName !== "string") {
      return;
    }

    const settings = await ev.action.getSettings();
    const instance = this.getOrCreateInstance(ev.action, settings);
    const currentSettings = instance.engine.getSettings();

    switch (eventName) {
      case "testWorkSound":
      case "testSound": {
        instance.soundPlayer.play({
          kind: "work",
          customSoundPath: currentSettings.workSoundPath,
          volumePercent: currentSettings.soundVolume,
          onError: (err) => {
            streamDeck.logger.error(`Failed to play work test sound: ${err.message}`);
          }
        });
        break;
      }
      case "testRelaxSound": {
        instance.soundPlayer.play({
          kind: "relax",
          customSoundPath: currentSettings.relaxSoundPath,
          volumePercent: currentSettings.soundVolume,
          onError: (err) => {
            streamDeck.logger.error(`Failed to play relax test sound: ${err.message}`);
          }
        });
        break;
      }
      case "stopSound": {
        instance.soundPlayer.stop();
        break;
      }
      case "clearWorkSound": {
        const updated: PomodoroSettings = {
          ...currentSettings,
          workSoundPath: ""
        };
        instance.engine.updateSettings(updated);
        await ev.action.setSettings(updated);
        await this.render(instance);
        break;
      }
      case "clearRelaxSound": {
        const updated: PomodoroSettings = {
          ...currentSettings,
          relaxSoundPath: ""
        };
        instance.engine.updateSettings(updated);
        await ev.action.setSettings(updated);
        await this.render(instance);
        break;
      }
      case "clearCustomSound": {
        const updated: PomodoroSettings = {
          ...currentSettings,
          workSoundPath: "",
          relaxSoundPath: ""
        };
        instance.engine.updateSettings(updated);
        await ev.action.setSettings(updated);
        await this.render(instance);
        break;
      }
      case "resetBackgroundColor": {
        const updated: PomodoroSettings = {
          ...currentSettings,
          backgroundColor: DEFAULT_SETTINGS.backgroundColor
        };
        instance.engine.updateSettings(updated);
        await ev.action.setSettings(updated);
        await this.render(instance);
        break;
      }
      case "resetColors": {
        const updated: PomodoroSettings = {
          ...currentSettings,
          workColor: DEFAULT_SETTINGS.workColor,
          shortBreakColor: DEFAULT_SETTINGS.shortBreakColor,
          longBreakColor: DEFAULT_SETTINGS.longBreakColor,
          backgroundColor: DEFAULT_SETTINGS.backgroundColor
        };
        instance.engine.updateSettings(updated);
        await ev.action.setSettings(updated);
        await this.render(instance);
        break;
      }
      case "skipSection": {
        this.stopTicking(instance);
        this.clearRingTimer(instance);
        instance.soundPlayer.stop();
        instance.engine.skipToNextSection();
        this.syncLockMonitor();
        await this.render(instance);
        break;
      }
      case "resetCycle": {
        this.stopTicking(instance);
        this.clearRingTimer(instance);
        instance.soundPlayer.stop();
        instance.engine.resetCycle();
        this.syncLockMonitor();
        await this.render(instance);
        break;
      }
      default:
        break;
    }
  }

  private getOrCreateInstance(
    actionRef: Action<PomodoroSettings>,
    rawSettings?: Partial<Record<string, unknown>>
  ): TimerInstance {
    let instance = this.instances.get(actionRef.id);
    if (!instance) {
      instance = {
        id: actionRef.id,
        engine: new PomodoroTimerEngine(rawSettings),
        soundPlayer: new SoundPlayer(),
        actionRef,
        tickInterval: null,
        holdTimer: null,
        ringTimer: null,
        holdTriggered: false
      };
      this.instances.set(actionRef.id, instance);
    } else {
      instance.actionRef = actionRef;
    }
    return instance;
  }

  private startTicking(instance: TimerInstance): void {
    this.stopTicking(instance);
    instance.tickInterval = setInterval(() => {
      const result = instance.engine.tick(Date.now());
      if (!result.changed) {
        return;
      }

      if (result.completed) {
        this.handleSessionComplete(instance, result.completedPhase);
      }

      void this.render(instance);
    }, TICK_INTERVAL_MS);
  }

  private stopTicking(instance: TimerInstance): void {
    if (instance.tickInterval) {
      clearInterval(instance.tickInterval);
      instance.tickInterval = null;
    }
  }

  private clearRingTimer(instance: TimerInstance): void {
    if (instance.ringTimer) {
      clearTimeout(instance.ringTimer);
      instance.ringTimer = null;
    }
  }

  private handleSessionComplete(
    instance: TimerInstance,
    completedPhase: PomodoroPhase | null
  ): void {
    const settings = instance.engine.getSettings();
    const snapshot = instance.engine.getSnapshot();
    const soundKind = completedPhase === "work" ? "work" : "relax";
    const customSoundPath =
      soundKind === "work" ? settings.workSoundPath : settings.relaxSoundPath;

    // If auto-start is off, pause the countdown loop while ringing/idle
    if (snapshot.status !== "running") {
      this.stopTicking(instance);
    }
    this.syncLockMonitor();

    const completeRinging = () => {
      this.clearRingTimer(instance);
      if (instance.engine.getSnapshot().status === "ringing") {
        instance.engine.finishRinging(Date.now(), false);
        void this.render(instance);
      }
    };

    if (settings.soundEnabled) {
      instance.soundPlayer.play({
        kind: soundKind,
        customSoundPath,
        volumePercent: settings.soundVolume,
        onEnded: () => {
          completeRinging();
        },
        onError: (err) => {
          streamDeck.logger.error(`Failed to play alarm sound: ${err.message}`);
        }
      });
    } else if (snapshot.status === "ringing") {
      this.clearRingTimer(instance);
      instance.ringTimer = setTimeout(completeRinging, SILENT_DONE_FLASH_MS);
    }
  }

  private handleDeviceLocked(): void {
    const now = Date.now();
    for (const instance of this.instances.values()) {
      const { changed } = instance.engine.pauseForLock(now);
      if (changed) {
        this.stopTicking(instance);
        void this.render(instance);
      }
    }
    this.syncLockMonitor();
  }

  private handleDeviceUnlocked(): void {
    const now = Date.now();
    for (const instance of this.instances.values()) {
      const { changed } = instance.engine.resumeFromLock(now);
      if (changed) {
        this.startTicking(instance);
        void this.render(instance);
      }
    }
    this.syncLockMonitor();
  }

  private syncLockMonitor(): void {
    let needsMonitor = false;
    for (const instance of this.instances.values()) {
      const status = instance.engine.getSnapshot().status;
      const pauseOnLock = instance.engine.getSettings().pauseOnLock;
      if (pauseOnLock && (status === "running" || status === "paused")) {
        needsMonitor = true;
        break;
      }
    }

    if (needsMonitor) {
      this.lockMonitor.start();
    } else {
      this.lockMonitor.stop();
    }
  }

  private async render(instance: TimerInstance): Promise<void> {
    if (!instance.actionRef) {
      return;
    }

    const snapshot = instance.engine.getSnapshot();
    const image = renderKeyDataUri(snapshot);

    try {
      if (instance.actionRef.isKey()) {
        await instance.actionRef.setImage(image);
        await instance.actionRef.setTitle("");
      }
    } catch (err) {
      streamDeck.logger.warn(
        `Could not update key display: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }
}
