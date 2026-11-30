import type { ReactElement } from 'react';
import type { IconProps } from './icons';

/**
 * Muro de contención: ícono lineal del enlace «Muros» de la cabecera. Mismo trazo que los de `icons.tsx` (24 × 24,
 * 1,8 en `currentColor`, decorativo). Va aquí y no en `icons.tsx` porque ese módulo fija los 28 nombres del contrato UA §4.4.
 */
export function IconWall({ size = 16 }: IconProps): ReactElement {
  return (
    <svg
      className="gs-icon"
      data-icon="wall"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M3 20.5h18" />
      <path d="M7 20.5V6.5h4v14" />
      <path d="M11 9.5l9 4v7" />
      <path d="M14 17l-1.5 1.5M17.5 17l-1.5 1.5" />
    </svg>
  );
}
