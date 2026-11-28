// Ayuda de M1 (F8.2 a F8.6, F8.12): el glosario y las limitaciones de Barton-Bandis, la curva τ–σ′n, la moduladora (con su signo), las juntas (con sus dos
// convenciones de ángulo) y la residual.
import { describe, expect, it } from 'vitest';
import { GLOSSARY, LIMITATIONS } from './helpContent';

const entry = (id: string) => GLOSSARY.find((g) => g.id === id)!;

describe('glosario de M1', () => {
  it('trae las cinco entradas, con id único y un término visible', () => {
    for (const id of ['barton-bandis', 'shear-normal-curve', 'anisotropy-modulator', 'joints', 'residual-strength']) {
      expect(entry(id), id).toBeDefined();
      expect(entry(id).term.length).toBeGreaterThan(5);
    }
    expect(new Set(GLOSSARY.map((g) => g.id)).size).toBe(GLOSSARY.length);
  });

  it('Barton-Bandis: la fórmula, los tres datos, el tope de 70° y el estado residual', () => {
    const d = entry('barton-bandis').definition;
    for (const needle of ['φr', 'JRC', 'JCS', 'log10(JCS/σ′n)', '70°', 'tracción', 'nonlinear_not_converged', 'nonlinear_tension', 'JRC = 0']) expect(d, needle).toContain(needle);
  });

  it('curva τ–σ′n: interpolación, extrapolación y los dos avisos', () => {
    const d = entry('shear-normal-curve').definition;
    for (const needle of ['2 a 100', 'estrictamente creciente', 'último tramo', 'secante', 'shear_normal_extrapolated', 'nonlinear_tension', 'cSlope']) expect(d, needle).toContain(needle);
  });

  it('moduladora: el signo de α en el marco del deslizamiento, que no se refleja con el espejo y que multiplica el ángulo en grados', () => {
    const d = entry('anisotropy-modulator').definition;
    expect(d).toContain('marco del deslizamiento');
    expect(d).toMatch(/α es positivo donde la base baja en el sentido del deslizamiento/);
    expect(d).toContain('no se refleja');
    expect(d).toContain('en grados (no tan φ');
    expect(d).toContain('SLOPE/W');
  });

  it('juntas: las dos convenciones de ángulo, la regla de gobierno y los límites', () => {
    const d = entry('joints').definition;
    expect(d).toContain('marco del modelo');
    expect(d).toContain('marco del deslizamiento');
    expect(d).toContain('«derecha» baja hacia +x');
    expect(d).toContain('β = −buzamiento');
    expect(d).toContain('menor δ');
    expect(d).toContain('A = B hay un escalón');
    expect(d).toContain('trazo discontinuo');
    expect(d).toContain('ley de la roca');
    expect(d).toContain('Janbu');
  });

  it('residual: pico frente a residual, el requisito y que el estado es parcial', () => {
    const d = entry('residual-strength').definition;
    for (const needle of ['«Pico»', '«Residual»', 'c_r', 'φ_r', 'JRC = 0', 'parcial', 'SHANSEP']) expect(d, needle).toContain(needle);
  });

  it('sin voseo ni colores literales', () => {
    const text = ['barton-bandis', 'shear-normal-curve', 'anisotropy-modulator', 'joints', 'residual-strength'].map((id) => entry(id).definition).join(' ');
    expect(text).not.toMatch(/\b(pod[eé]s|ten[eé]s|hac[eé]s|elegí|pulsá)\b/i);
  });
});

describe('limitaciones de M1 (F8.12)', () => {
  const text = LIMITATIONS.join('\n');
  it('dicen la ley de la roca en caras, grieta, búsqueda global y pilotes, lo pospuesto y la tracción de la curva frente a cSlope', () => {
    expect(text).toContain('las caras entre dovelas, la profundidad automática de la grieta de tracción, el orden de la búsqueda global y los pilotes usan la ley de la roca');
    expect(text).toContain('Power Curve');
    expect(text).toContain('SMALM');
    expect(text).toContain('regla del peor caso');
    expect(text).toContain('cSlope en tracción deja cohesión positiva');
    expect(text).toContain('conservan su resistencia de pico');
  });
});
