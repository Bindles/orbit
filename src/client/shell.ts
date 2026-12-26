// Lazy shell data: icon sprite, prompt decks and empty-state art. The build
// replaces this module with the generated data, so startup HTML stays small.
export type ShellData = {
  icons: string
  decks: { sparks: Array<{ c: string; e: string; p: string }>; dares: string[] }
  art: string
}

export const SHELL: ShellData = { icons: '', decks: { sparks: [], dares: [] }, art: '' }
