// Subíndices en texto plano (MB-P2E, punto 2). Para lo que no admite HTML (`<option>`, `title`, `aria-label`, los resúmenes
// de los pasos): un «_» seguido de letras o cifras (`p_e`, `γ_sat`, `k_h,lím`) pasa a subíndices Unicode si todos sus
// caracteres los tienen (pₑ, γₛₐₜ, kₕ,lím); si no, a una forma legible sin guion bajo (`D_mín` → «D mín»). Sin «_», el texto
// no cambia. En HTML se usa `Sub` (labels.tsx), que da subíndices reales.

/** Subíndices Unicode de los caracteres que los tienen (U+2080…U+209C). */
const UNICODE_SUB: Readonly<Record<string, string>> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  a: 'ₐ',
  e: 'ₑ',
  h: 'ₕ',
  k: 'ₖ',
  l: 'ₗ',
  m: 'ₘ',
  n: 'ₙ',
  o: 'ₒ',
  p: 'ₚ',
  s: 'ₛ',
  t: 'ₜ',
  x: 'ₓ',
};

/** El subíndice `sub` en Unicode, o `null` si algún carácter no tiene subíndice Unicode. */
function unicodeSub(sub: string): string | null {
  let out = '';
  for (const c of sub) {
    const u = UNICODE_SUB[c];
    if (u === undefined) return null;
    out += u;
  }
  return out;
}

/** `text` con sus subíndices en texto plano: Unicode si se puede, y si no, la base y el subíndice separados por un espacio. */
export function plainSub(text: string): string {
  return text.replace(/_([\p{L}\p{N}]+)/gu, (_match, sub: string) => unicodeSub(sub) ?? ` ${sub}`);
}
