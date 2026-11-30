// Subíndices en texto plano (MB-P2E, punto 2). Para lo que no admite HTML (`<option>`, `title`, `aria-label`, los resúmenes
// de los pasos): un «_» seguido de letras o cifras (`p_e`, `γ_sat`, `k_h,lím`) pasa a subíndices Unicode si todos sus
// caracteres los tienen (pₑ, γₛₐₜ, kₕ,lím, kᵥ). Si alguno no lo tiene, forma legible sin guion bajo:
//   - subíndice solo de mayúsculas o cifras: pegado a la base (`P_AE` → «PAE», `K_A,c` → «KA,c»);
//   - si no: separado por un espacio (`D_mín` → «D mín», `M_máx` → «M máx»).
// Sin «_», el texto no cambia. En HTML se usa `Sub` (labels.tsx), que da subíndices reales.

/** Subíndices Unicode de los caracteres que los tienen (U+2080…U+209C, ᵢ ⱼ ᵣ ᵤ ᵥ y los griegos ᵦ ᵧ ᵨ ᵩ ᵪ). */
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
  i: 'ᵢ',
  j: 'ⱼ',
  k: 'ₖ',
  l: 'ₗ',
  m: 'ₘ',
  n: 'ₙ',
  o: 'ₒ',
  p: 'ₚ',
  r: 'ᵣ',
  s: 'ₛ',
  t: 'ₜ',
  u: 'ᵤ',
  v: 'ᵥ',
  x: 'ₓ',
  β: 'ᵦ',
  γ: 'ᵧ',
  ρ: 'ᵨ',
  φ: 'ᵩ',
  χ: 'ᵪ',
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

/** `text` con sus subíndices en texto plano: Unicode si se puede; si no, pegado (solo mayúsculas o cifras) o tras un espacio. */
export function plainSub(text: string): string {
  return text.replace(/_([\p{L}\p{N}]+)/gu, (_match, sub: string) => {
    const unicode = unicodeSub(sub);
    if (unicode !== null) return unicode;
    return /^[\p{Lu}\p{N}]+$/u.test(sub) ? sub : ` ${sub}`;
  });
}
