// M1 (07_CONTRATOS_M1.md E18j §4): el aviso al abrir una entrada del catálogo como modelo. Una demostración (clave `example:`) no tiene
// comprobaciones publicadas que descartar, así que su aviso no lo dice.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadBuiltinCases } from '../cases';
import { caseOpenedNotice } from './EditorApp';

describe('aviso al abrir un ejemplo del catálogo', () => {
  const catalog = loadBuiltinCases();

  it('un caso publicado: se descartan sus comprobaciones publicadas (como siempre)', () => {
    const v047a = catalog.find((c) => c.caseData.id === 'V047a')!;
    expect(caseOpenedNotice(v047a)).toBe('Caso V047a abierto como modelo (se descartan sus comprobaciones publicadas).');
  });

  it('la demostración rajo_estratificado: sin la frase de las comprobaciones', () => {
    const demo = catalog.find((c) => c.key === 'example:rajo_estratificado')!;
    expect(caseOpenedNotice(demo)).toBe('Ejemplo rajo_estratificado abierto como modelo.');
    expect(caseOpenedNotice(demo)).not.toMatch(/comprobaciones/);
  });

  it('todo el catálogo: la frase aparece exactamente en las entradas que no son example:', () => {
    for (const c of catalog) expect(/se descartan sus comprobaciones publicadas/.test(caseOpenedNotice(c)), c.key).toBe(!c.key.startsWith('example:'));
  });

  it('EditorApp usa ese texto al abrir un caso, y no deja el aviso fijo', () => {
    const src = readFileSync(new URL('./EditorApp.tsx', import.meta.url), 'utf8');
    const onCase = src.slice(src.indexOf('const onCase = async'), src.indexOf('// ───────── Importar y exportar'));
    expect(onCase).toContain("notify('info', caseOpenedNotice(entry));");
    expect(src.match(/se descartan sus comprobaciones publicadas/g)).toHaveLength(1);
  });
});
