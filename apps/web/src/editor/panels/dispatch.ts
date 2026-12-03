import type { EditorCommand, EditorStore } from '../types';

/**
 * Aplica una lista de comandos como una sola entrada de historial: uno solo se despacha tal cual; varios van dentro
 * de un gesto (`beginGesture`/`endGesture`), de modo que un solo Ctrl+Z los deshace todos.
 */
export function applyCommands(store: EditorStore, label: string, commands: readonly EditorCommand[]): void {
  if (commands.length === 0) return;
  if (commands.length === 1) {
    store.dispatch(commands[0]);
    return;
  }
  store.beginGesture(label);
  try {
    for (const command of commands) store.dispatch(command);
  } finally {
    store.endGesture();
  }
}

/**
 * Despacha un comando y dice si el reductor lo rechazó por una regla que el usuario debe conocer (la protección del material del muro, MB-E33.9 y
 * MB-E33.10): el texto del aviso, o `null` si entró o si no pasó por otra causa. Los formularios lo usan para no cerrarse ni dar por aplicado un valor
 * que el modelo no tiene.
 */
export function applyPanelCommand(store: EditorStore, command: EditorCommand): string | null {
  const before = store.getState().refusal?.n ?? 0;
  store.dispatch(command);
  const refusal = store.getState().refusal;
  return refusal !== undefined && refusal.n > before ? refusal.text : null;
}
