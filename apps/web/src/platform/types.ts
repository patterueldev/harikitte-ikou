export type PlatformId = "web" | "tauri" | "capacitor";

export interface PlatformCapabilities {
  /** True if playback can keep running while the app/tab is backgrounded
   * purely by staying resident (a Tauri window hidden to tray, a desktop
   * process). False on web (a closed/killed tab stops) and on bare mobile
   * web (no background execution at all). */
  backgroundAudio: boolean;
  /** True if the platform can pre-schedule notifications that fire even
   * after the app process is killed (mobile only). */
  scheduledNotifications: boolean;
  /** True if the platform supports "launch at login/boot". */
  autostart: boolean;
  /** True if the platform has a persistent tray/menu-bar presence. */
  tray: boolean;
}

/**
 * One interface, one implementation per shell. The UI reads `capabilities`
 * and hides controls the current platform can't honor, rather than
 * offering switches that silently do nothing.
 */
export interface PlatformAdapter {
  readonly id: PlatformId;
  readonly capabilities: PlatformCapabilities;

  /** Requests whatever OS permission is needed (notifications, etc). */
  requestPermissions(): Promise<boolean>;

  /**
   * Replaces any previously scheduled queue with these absolute fire times
   * (epoch ms). No-op on platforms without `scheduledNotifications`.
   */
  scheduleQueue(fireTimes: number[]): Promise<void>;

  /** Cancels any pending scheduled queue. */
  cancelQueue(): Promise<void>;

  autostart?: {
    enable(): Promise<void>;
    disable(): Promise<void>;
    isEnabled(): Promise<boolean>;
  };
}
