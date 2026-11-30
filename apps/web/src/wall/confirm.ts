// Confirmación de la herramienta de muros al reemplazar un documento con cambios sin guardar (MB-F0A, U-01). Mismo diálogo
// del editor (`useConfirm`, mismo título, botones y tono), con su propio texto: la herramienta todavía no tiene deshacer.

import type { ConfirmOptions } from '../ui/confirmQueue';

export const WALL_DISCARD_CONFIRM: ConfirmOptions = {
  title: 'Descartar los cambios sin guardar',
  message:
    'El documento de muro tiene cambios que no se han guardado en un archivo. Si continúa, se reemplaza por el nuevo. ' +
    'Si quiere conservarlos, cancele y guarde antes con Ctrl+S.',
  confirmLabel: 'Descartar cambios',
  cancelLabel: 'Seguir editando',
  tone: 'danger',
};
