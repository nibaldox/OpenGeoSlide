// Registro de borradores de las listas del formulario 0.3. La página (`WallApp`) lleva un registro por ruta (`withDraft`): un campo con texto que no es número
// anuncia su ruta con `onDraft(ruta, rótulo, texto)` y la retira al cambiar de ruta o al salir. Cuando una lista se re-indexa (se quita o se mueve un estrato o una fila),
// los campos que siguen a su elemento cambian de ruta; según el orden de las limpiezas y las altas, la limpieza de la ruta vieja de un elemento podría retirar la ruta
// recién anunciada por otro que ahora la ocupa. Aquí cada anuncio lleva su dueño (la identidad estable del elemento): una limpieza solo retira lo que su dueño anunció, y
// quitar un elemento retira todo lo suyo sin esperar a que corran sus limpiezas. Puro.

export interface DraftRegistry03 {
  /** Anuncia (`text` distinto de null) o retira (`text` null) el borrador de `key` del dueño `owner`. */
  report(owner: string, key: string, label: string, text: string | null): void;
  /** Retira todo lo que anunció `owner` (el elemento se quitó). */
  drop(owner: string): void;
}

export function createDraftRegistry03(forward: (key: string, label: string, text: string | null) => void): DraftRegistry03 {
  const owners = new Map<string, { owner: string; label: string }>();
  return {
    report(owner, key, label, text) {
      if (text !== null) {
        owners.set(key, { owner, label });
        forward(key, label, text);
      } else if (!owners.has(key) || owners.get(key)?.owner === owner) {
        owners.delete(key);
        forward(key, label, null);
      }
    },
    drop(owner) {
      for (const [key, entry] of [...owners]) {
        if (entry.owner !== owner) continue;
        owners.delete(key);
        forward(key, entry.label, null);
      }
    },
  };
}
