// Geometría del lienzo (MB-P1U2): el HUD flota arriba a la izquierda de la tarjeta y la figura se dibuja en el hueco que deja
// libre, como el editor encuadra el modelo fuera del HUD (`chooseHudFit`). Puro, sin DOM.

import type { Box } from '../figures/retaining';

/** Separación entre el HUD y la figura (px CSS). */
export const STAGE_GAP_PX = 12;

/** Caja de un elemento relativa a la tarjeta del lienzo (px). */
export interface HudBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Hueco donde se dibuja la figura (px, relativo a la tarjeta). */
export interface StageRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const fits = (r: StageRect): boolean => r.width > 0 && r.height > 0;

/**
 * Hueco de la figura con el HUD (`hud`) superpuesto en la tarjeta de `card`. Dos candidatos: a la derecha del HUD, a
 * toda la altura; o debajo, a todo el ancho. Gana el de mayor área. Sin HUD o si no cabe ninguno, la tarjeta entera.
 */
export function stageFor(card: { width: number; height: number }, hud: HudBox | null, gap: number = STAGE_GAP_PX): StageRect {
  const whole: StageRect = { left: 0, top: 0, width: card.width, height: card.height };
  if (hud === null || !(hud.right > hud.left) || !(hud.bottom > hud.top)) return whole;
  const beside: StageRect = { left: hud.right + gap, top: 0, width: card.width - (hud.right + gap), height: card.height };
  const below: StageRect = { left: 0, top: hud.bottom + gap, width: card.width, height: card.height - (hud.bottom + gap) };
  if (!fits(beside) && !fits(below)) return whole;
  if (!fits(beside)) return below;
  if (!fits(below)) return beside;
  return below.width * below.height > beside.width * beside.height ? below : beside;
}

/** El HUD en coordenadas del hueco (px de la figura), o `null` si no lo toca. Es la caja que los rótulos no pueden cubrir. */
export function hudInStage(hud: HudBox, stage: StageRect): Box | null {
  const x0 = Math.max(0, hud.left - stage.left);
  const y0 = Math.max(0, hud.top - stage.top);
  const x1 = Math.min(stage.width, hud.right - stage.left);
  const y1 = Math.min(stage.height, hud.bottom - stage.top);
  return x1 > x0 && y1 > y0 ? { x0, y0, x1, y1 } : null;
}
