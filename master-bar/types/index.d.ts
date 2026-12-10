/** Claude Code's own figures, as the last measurement reported them. */
export type Snapshot = {
  contextPct: number | null
  fiveHourPct: number | null
  sevenDayPct: number | null
  /** When the prompt cache goes cold, in $.clock.now() milliseconds; null when nothing is cached. */
  cacheExpiresAt: number | null
}

declare module 'claude-code' {
  interface PluginState {
    'master-bar': { usage: Snapshot | null; now: number; isBusy: boolean }
  }
}
