export type PotetoMode = 'on' | 'off'

declare module 'claude-code' {
  interface PluginState {
    'poteto-mode-pin': { isOn: boolean; skillPath: string | null }
  }
}
