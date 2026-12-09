// T2 · tablas de «Resultados» de la 0.3 (E9 E-5), en el orden del contrato: presiones por estrato y resultantes, cargas (tributarias, que son las de diseño, y el contraste de
// rótula), filas con sus razones en texto, viga (reacciones, levantamiento y momentos), sección, `basal`, avisos e hipótesis. Con los informes reales de las fixtures.
// Todo número sale del informe con coma decimal y su unidad; ninguna cifra se recalcula.

import { describe, expect, it } from 'vitest';
import { REASON_TEXT } from '../../format';
import type { AnchoredReport, RowReason } from '../types03';
import { BASAL_CASES_03, CASES_03, caseNamed } from './fixtures.testutil';
import { docOf } from './profile03';
import { ASSUMPTION_KIND_TEXT, CONTENTS_03, NUMERIC_CELL, ROW_REASONS, SECTION_ORDER, SECTION_TITLES, dec, reasonText, regionName, resultsModel, upliftText, type SectionModel, type TableModel } from './results03';

const model = (name: string, tweak?: (r: AnchoredReport) => AnchoredReport): SectionModel[] => {
  const c = [...CASES_03, ...BASAL_CASES_03].find((x) => x.name === name)!;
  return resultsModel(tweak ? tweak(c.report) : c.report, docOf(c.text));
};
const section = (sections: SectionModel[], id: string): SectionModel => sections.find((s) => s.id === id)!;
const table = (s: SectionModel, id: string): TableModel => s.tables.find((t) => t.id === id)!;
const allTables = (sections: SectionModel[]): TableModel[] => sections.flatMap((s) => s.tables);

describe('dec: cifras con coma decimal', () => {
  it('coma, signo menos tipográfico y raya para lo que no hay', () => {
    expect(dec(1.5, 1)).toBe('1,5');
    expect(dec(293.334, 1)).toBe('293,3');
    expect(dec(-1.6, 1)).toBe('\u22121,6');
    expect(dec(0.333333, 3)).toBe('0,333');
    expect(dec(4, 0)).toBe('4');
    expect(dec(null, 2)).toBe('—');
    expect(dec(undefined, 2)).toBe('—');
    expect(dec(Number.NaN, 2)).toBe('—');
  });
  it('un valor que redondea a cero no lleva signo', () => {
    expect(dec(-0.0000001, 2)).toBe('0,00');
    expect(dec(-0, 1)).toBe('0,0');
  });
});

describe('el orden de las secciones y el contenido del informe', () => {
  it('el orden es el del contrato', () => {
    expect(SECTION_ORDER).toEqual(['pressures', 'loads', 'rows', 'beam', 'basal', 'warnings', 'assumptions']);
  });
  it('cada elemento de `contents` es el título de una sección (con «, si la hay» en las opcionales), en el mismo orden', () => {
    const titles = SECTION_ORDER.filter((id) => id !== 'warnings').map((id) => SECTION_TITLES[id]);
    expect(CONTENTS_03.length).toBe(titles.length);
    CONTENTS_03.forEach((item, i) => expect(item.startsWith(titles[i]!), `${item} / ${titles[i]}`).toBe(true));
    expect(CONTENTS_03.filter((c) => c.includes('si la hay'))).toEqual(['Estabilidad de fondo, si la hay']);
  });
  it('las secciones del modelo siguen ese orden, sin `warnings` (que pinta el componente) y sin `basal` si el documento no lo trae', () => {
    expect(model('tres_filas_napa_basal').map((s) => s.id)).toEqual(['pressures', 'loads', 'rows', 'beam', 'basal', 'assumptions']);
    expect(model('fhwa_ejemplo_1').map((s) => s.id)).toEqual(['pressures', 'loads', 'rows', 'beam', 'assumptions']);
  });
  it('cada sección lleva su título del contrato', () => {
    for (const s of model('tres_filas_napa_basal')) expect(s.title).toBe(SECTION_TITLES[s.id]);
  });
});

describe('presiones por estrato y resultantes', () => {
  const c = caseNamed('tres_filas_napa_basal');
  const s = section(model(c.name), 'pressures');
  it('una fila por estrato, con su nombre, su tramo de profundidad (el último llega a H) y sus K', () => {
    const t = table(s, 'pressure-strata');
    expect(t.rows).toEqual([
      ['1 · relleno', '0,00 a 4,00', '0,333', '0,333', '48,0'],
      ['2 · arena', '4,00 a 10,00', '0,283', '0,283', '191,2'],
    ]);
    expect(t.head.join('|')).toBe('Estrato|Profundidad (m)|Ka (Rankine)|K de la sobrecarga|Resultante de Rankine (kN/m)');
  });
  it('las resultantes de la tierra, la sobrecarga, el agua y el total, y los valores del diagrama, con unidades', () => {
    const t = table(s, 'pressure-values');
    const byName = Object.fromEntries(t.rows.map((r) => [r[0], r.slice(1)]));
    expect(byName['Resultante de la tierra (envolvente aparente)']).toEqual([dec(c.report.pressure.resultants.earth, 1), 'kN/m']);
    expect(byName['Resultante de la sobrecarga']).toEqual([dec(c.report.pressure.resultants.surcharge, 1), 'kN/m']);
    expect(byName['Resultante del agua']).toEqual([dec(c.report.pressure.resultants.water, 1), 'kN/m']);
    expect(byName['Resultante total']).toEqual([dec(c.report.pressure.resultants.total, 1), 'kN/m']);
    expect(byName['Presión del agua bajo el sello']).toEqual(['29,4', 'kPa']);
    expect(byName['Quiebre superior']).toEqual(['1,33', 'm']);
  });
  it('sin el documento, los estratos salen con «Estrato n» y sin tramo', () => {
    const t = table(section(resultsModel(c.report, null), 'pressures'), 'pressure-strata');
    expect(t.rows.map((r) => r.slice(0, 2))).toEqual([['Estrato 1', '—'], ['Estrato 2', '—']]);
  });
});

describe('cargas', () => {
  const c = caseNamed('tres_filas_napa_basal');
  const t = table(section(model(c.name), 'loads'), 'loads');
  it('una fila por anclaje y el sello: la tributaria (de diseño) y la de rótula (contraste) rotuladas como tales', () => {
    expect(t.head).toEqual(['Apoyo', 'z (m)', 'Tributaria, de diseño (kN/m)', 'Rótula, contraste (kN/m)', 'Zona tributaria (m)']);
    expect(t.rows.length).toBe(c.report.loads.supports.length + 1);
    expect(t.rows[0]).toEqual(['Fila 1', '2,00', '113,3', '127,0', '0,00 a 3,50']);
    expect(t.rows[3]).toEqual(['Sello', '10,00', '45,7', '49,5', '9,00 a 10,00']);
    expect(t.rows[4]).toEqual(['Resultante total', '—', dec(c.report.loads.total_resultant, 1), '—', '—']);
  });
  it('aclara que la de diseño es la tributaria', () => {
    expect(section(model(c.name), 'loads').notes.join(' ')).toContain('La carga de diseño es la tributaria');
    expect(section(model(c.name), 'loads').notes.join(' ')).toContain('contraste');
  });
});

describe('filas de anclajes', () => {
  it('una fila de la tabla por fila del informe, con T de diseño, tramo libre y lo que lo fija', () => {
    for (const c of CASES_03) {
      const t = table(section(model(c.name), 'rows'), 'rows');
      expect(t.rows.length, c.name).toBe(c.report.rows.length);
      t.rows.forEach((row, i) => {
        const r = c.report.rows[i]!;
        expect(row[0]).toBe(`Fila ${i + 1}`);
        expect(row[1]).toBe(dec(r.depth, 2));
        expect(row[2]).toBe(dec(r.inclination, 1));
        expect(row[4]).toBe(dec(r.design_load, 1));
        expect(row[7]).toBe(dec(r.unbonded_length, 2));
        expect(row[12]).toBe(dec(r.anchor_length, 2));
        expect(row[15]).toBe(r.feasible ? 'Factible' : `No factible: ${r.reasons.map(reasonText).join('; ')}`);
      });
    }
  });
  it('el tramo libre dice qué lo fija, y el recubrimiento solo sale en la fila que lo trae', () => {
    const t = table(section(model('tres_filas_napa_basal'), 'rows'), 'rows');
    expect(t.rows.map((r) => r[8])).toEqual(['recubrimiento', 'geometría', 'mínimo']);
    expect(t.rows.map((r) => r[13])).toEqual(['4,50', '—', '—']);
    expect(t.rows.map((r) => r[14])).toEqual(caseNamed('tres_filas_napa_basal').report.rows.map((r) => String(r.strands)));
  });
  it('una fila no factible muestra su razón en texto, no el código', () => {
    const t = table(section(model('fila_no_factible'), 'rows'), 'rows');
    expect(t.rows[0]![15]).toBe('No factible: el bulbo supera la longitud máxima');
    expect(t.rows[1]![15]).toBe('Factible');
    for (const row of t.rows) expect(row[15]).not.toMatch(/_/);
  });
  it('cada fila no factible es un aviso visible de la sección, con su razón en texto; sin filas no factibles no hay avisos', () => {
    expect(section(model('fila_no_factible'), 'rows').alerts).toEqual([
      'La fila 1 no es factible: el bulbo supera la longitud máxima.',
      'La fila 3 no es factible: el bulbo supera la longitud máxima.',
    ]);
    expect(section(model('fhwa_ejemplo_1'), 'rows').alerts).toEqual([]);
  });
  it('el bulbo por estrato: una fila por segmento, con su estrato numerado y la adherencia', () => {
    const c = caseNamed('tres_filas_napa_basal');
    const t = table(section(model(c.name), 'rows'), 'bulb');
    expect(t.rows.length).toBe(c.report.rows.reduce((n, r) => n + r.bulb.segments.length, 0));
    expect(t.rows[0]).toEqual(['1', '1 · relleno', '3,72', '4,00', '1,07', '—', 'Sí']);
    expect(t.rows[1]![1]).toBe('2 · arena');
    expect(t.rows[1]![5]).toBe('120,0');
  });
  it('los nueve estratos aparecen con su número hasta el 9', () => {
    const t = table(section(model('nueve_estratos_por_estrato'), 'rows'), 'bulb');
    expect(t.rows.map((r) => r[1]).at(-1)).toBe('9 · capa 9');
  });
  it('un bulbo con tramo en un estrato sin adherencia lo avisa como nota', () => {
    const tweaked = model('tres_filas_napa_basal', (r) => ({ ...r, rows: r.rows.map((row, i) => (i === 1 ? { ...row, bulb: { ...row.bulb, weak_length: 1.25 } } : row)) }));
    expect(section(tweaked, 'rows').notes.join(' ')).toContain('Fila 2: 1,25 m de bulbo en estratos sin adherencia');
  });
});

describe('las razones de las filas', () => {
  it('la 0.3 tiene cinco razones y cada una tiene su texto', () => {
    expect([...ROW_REASONS].sort()).toEqual(['bond_capacity_insufficient', 'bond_exceeds_max', 'bond_start_no_allowed_stratum', 'bulb_without_allowed_stratum', 'cover_below_min']);
    for (const code of ROW_REASONS) {
      expect(reasonText(code).length).toBeGreaterThan(10);
      expect(reasonText(code)).not.toMatch(/_/);
    }
  });
  it('REASON_TEXT de la 0.1 solo cubre dos de las cinco: coinciden con las del núcleo y las otras tres son de la 0.3', () => {
    const covered = ROW_REASONS.filter((code) => code in REASON_TEXT);
    expect(covered).toEqual(['bond_exceeds_max', 'cover_below_min']);
    for (const code of covered) expect(reasonText(code)).toBe(REASON_TEXT[code]);
  });
  it('un código desconocido se muestra tal cual', () => {
    expect(reasonText('algo_nuevo' as RowReason)).toBe('algo_nuevo');
  });
});

describe('viga', () => {
  it('las reacciones de cada apoyo con su momento, y los momentos y el de diseño', () => {
    const c = caseNamed('tres_filas_napa_basal');
    const s = section(model(c.name), 'beam');
    const t = table(s, 'beam-supports');
    expect(t.rows.map((r) => r[0])).toEqual(['Fila 1', 'Fila 2', 'Fila 3', 'Sello']);
    expect(t.rows[0]!.slice(1)).toEqual(['2,00', dec(c.report.wall.beam.reactions[0]!, 1), dec(c.report.wall.beam.m_support[0]!, 1)]);
    const moments = Object.fromEntries(table(s, 'beam-moments').rows.map((r) => [r[0], r.slice(1)]));
    expect(moments['Momento máximo de la viga']).toEqual([dec(c.report.wall.beam.m_max, 1), 'kN·m/m']);
    expect(moments['Profundidad del momento máximo']).toEqual([dec(c.report.wall.beam.z_m_max, 2), 'm']);
    expect(moments['Momento de diseño']).toEqual([dec(c.report.wall.m_design, 1), 'kN·m/m']);
    expect(moments['Momento de diseño por perfil']).toEqual([dec(c.report.wall.m_design_profile!, 1), 'kN·m']);
    expect(moments['Momento del voladizo']).toEqual([dec(c.report.wall.moments.m1_cantilever, 1), 'kN·m/m']);
    expect(moments['Cortante máximo']).toEqual([dec(c.report.wall.shear_max, 1), 'kN/m']);
  });
  it('sin `secant_pile` no hay momento por perfil', () => {
    const rows = table(section(model('fhwa_ejemplo_1'), 'beam'), 'beam-moments').rows.map((r) => r[0]);
    expect(rows).not.toContain('Momento de diseño por perfil');
  });
  it('el levantamiento sale como aviso visible de la sección, con la reacción más negativa y su apoyo; sin levantamiento no hay aviso', () => {
    const lev = caseNamed('levantamiento');
    const s = section(model(lev.name), 'beam');
    expect(s.alerts.length).toBe(1);
    expect(s.alerts[0]).toContain('Hay levantamiento');
    const min = Math.min(...lev.report.wall.beam.reactions);
    expect(s.alerts[0]).toContain(dec(min, 1));
    expect(upliftText(lev.report)).toBe(s.alerts[0]);
    expect(section(model('tres_filas_napa_basal'), 'beam').alerts).toEqual([]);
    expect(upliftText(caseNamed('tres_filas_napa_basal').report)).toBeNull();
  });
});

describe('sección', () => {
  const tweak = (section: AnchoredReport['wall']['section']) => (r: AnchoredReport): AnchoredReport => ({ ...r, wall: { ...r.wall, section } });
  it('secant_pile con perfil: el módulo requerido y el perfil elegido', () => {
    const t = table(section(model('tres_filas_napa_basal'), 'beam'), 'section');
    const byName = Object.fromEntries(t.rows.map((r) => [r[0], r.slice(1)]));
    expect(byName['Perfil elegido']).toEqual(['W16x26', '']);
    expect(byName['Módulo resistente requerido']).toEqual(['543,1', 'cm³']);
    expect(byName['Módulo resistente del perfil']).toEqual(['629,3', 'cm³']);
  });
  it('secant_pile sin perfil que alcance lo dice', () => {
    const t = table(section(model('tres_filas_napa_basal', tweak({ m_design_profile: 900, section_modulus_required: 4000, profile: null })), 'beam'), 'section');
    expect(t.rows.map((r) => r.join(' '))).toContain('Perfil elegido Ningún perfil del catálogo alcanza ');
  });
  it('tablestaca: solo el módulo por metro; diafragma: el momento y el cortante', () => {
    const sheet = table(section(model('tres_filas_napa_basal', tweak({ section_modulus_required: 1234.5 })), 'beam'), 'section');
    expect(sheet.rows).toEqual([['Módulo resistente requerido', '1234,5', 'cm³/m']]);
    const dia = table(section(model('tres_filas_napa_basal', tweak({ m_design: 80.25, shear_max: 90.5 })), 'beam'), 'section');
    expect(dia.rows).toEqual([['Momento de diseño', '80,3', 'kN·m/m'], ['Cortante máximo', '90,5', 'kN/m']]);
  });
  it('sin sección en el informe, no hay tabla', () => {
    expect(section(model('fhwa_ejemplo_1'), 'beam').tables.find((t) => t.id === 'section')).toBeUndefined();
  });
});

describe('fondo (basal)', () => {
  it('das_chang: FS, mínimo y método; por debajo del mínimo es un aviso, no un error', () => {
    const c = caseNamed('tres_filas_napa_basal');
    const s = section(model(c.name), 'basal');
    const byName = Object.fromEntries(table(s, 'basal-summary').rows.map((r) => [r[0], r.slice(1)]));
    expect(byName['Método']).toEqual(['Das y Chang', '']);
    expect(byName['Condición']).toEqual(['Temporal', '']);
    expect(byName['FS de fondo']).toEqual(['1,44', '']);
    expect(byName['FS mínimo']).toEqual(['1,5', '']);
    expect(byName['Resultado']![0]).toBe('Por debajo del mínimo (aviso, no es un error del documento)');
    expect(byName['Ns = σv/cu']).toEqual([dec(c.report.basal!.ns, 2), '']);
    expect(byName['Profundidad del mecanismo']).toEqual([dec(c.report.basal!.mechanism_depth, 2), 'm']);
    const terms = Object.fromEntries(table(s, 'basal-terms').rows.map((r) => [r[0], r.slice(1)]));
    expect(terms['B′']).toEqual(['8,49', 'm']);
    expect(terms['Factor de forma']).toEqual(['1,08', '']);
    expect(terms['Término de capacidad']).toEqual(['222,0', 'kPa']);
  });
  it('terzaghi y bjerrum_eide traen sus propios términos, con sus unidades', () => {
    const [terz, bj] = BASAL_CASES_03;
    const t = Object.fromEntries(table(section(model(terz!.name), 'basal'), 'basal-terms').rows.map((r) => [r[0], r.slice(1)]));
    expect(t['Ancho del bloque']).toEqual(['4,00', 'm']);
    expect(t['Peso del bloque']).toEqual(['705,5', 'kN/m']);
    expect(t['Resistencia']).toEqual(['960,0', 'kN/m']);
    expect(t['Nc']).toEqual(['6,00', '']);
    const b = Object.fromEntries(table(section(model(bj!.name), 'basal'), 'basal-terms').rows.map((r) => [r[0], r.slice(1)]));
    expect(b['Resistencia']).toEqual(['240,0', 'kPa']);
    expect(b['Denominador']).toEqual(['186,4', 'kPa']);
  });
  it('terzaghi cumple el mínimo: «Cumple»; sin levantamiento neto no hay FS y lo dice', () => {
    const [terz] = BASAL_CASES_03;
    expect(table(section(model(terz!.name), 'basal'), 'basal-summary').rows.find((r) => r[0] === 'Resultado')![1]).toBe('Cumple el mínimo');
    const none = model(terz!.name, (r) => ({ ...r, basal: { ...r.basal!, fs: null, ok: true } }));
    const rows = table(section(none, 'basal'), 'basal-summary').rows;
    expect(rows.find((r) => r[0] === 'FS de fondo')![1]).toBe('—');
    expect(rows.find((r) => r[0] === 'Resultado')![1]).toBe('Sin levantamiento neto: no hay FS');
  });
  it('el estrato firme: T y si manda', () => {
    const [terz] = BASAL_CASES_03;
    const rows = table(section(model(terz!.name), 'basal'), 'basal-summary').rows;
    expect(rows.find((r) => r[0] === 'Estrato firme (T = profundidad firme − H)')!.slice(1)).toEqual(['4,00', 'm, limita el mecanismo']);
  });
});

describe('hipótesis', () => {
  it('una fila por hipótesis del informe, con su rótulo, valor, tipo y fuente; sin guiones bajos en lo que el modelo escribe', () => {
    for (const c of CASES_03) {
      const t = table(section(model(c.name), 'assumptions'), 'assumptions');
      expect(t.rows.length).toBe(c.report.assumptions.length);
      t.rows.forEach((row, i) => {
        const a = c.report.assumptions[i]!;
        expect(row[0]).not.toMatch(/_/);
        expect(row[2]).toBe(ASSUMPTION_KIND_TEXT[a.kind]);
        expect(row[3]).toBe(a.source);
      });
    }
  });
  it('rótulos y valores conocidos', () => {
    const rows = Object.fromEntries(table(section(model('tres_filas_napa_basal'), 'assumptions'), 'assumptions').rows.map((r) => [r[0], r.slice(1, 3)]));
    expect(rows['Envolvente aparente de presiones']![1]).toBe('Método');
    expect(rows['Método de fondo']).toEqual(['Das y Chang', 'Método']);
    expect(rows['Cohesión c′']).toEqual(['0', 'Hipótesis']);
    expect(rows['FS mínimo de fondo']).toEqual(['1,5', 'Referencia']);
    expect(rows['K de la sobrecarga']).toEqual(['Ka (Rankine)', 'Dato del documento']);
  });
  // MB3-E12: `bond_transfer` (el quinto) y `bond_transfer_row_{i}` con el rótulo de la 0.1 («Transferencia del bulbo (kN/m)»), sin el identificador crudo.
  it('`bond_transfer` y `bond_transfer_row_{i}` tienen rótulo: el q_u del documento, «por estrato» y la fila de la tabla 6', () => {
    const labels = (c: { report: AnchoredReport; text: string }, report: AnchoredReport = c.report) =>
      Object.fromEntries(table(section(resultsModel(report, docOf(c.text)), 'assumptions'), 'assumptions').rows.map((r) => [r[0], r.slice(1, 4)]));
    const tres = caseNamed('tres_filas_napa_basal');
    expect(tres.report.assumptions[4]!.id).toBe('bond_transfer');
    expect(labels(tres)['Transferencia del bulbo (kN/m)']).toEqual(['100', 'Dato del documento', 'dato del documento']);
    const porEstrato = caseNamed('nueve_estratos_por_estrato');
    expect(labels(porEstrato)['Transferencia del bulbo (kN/m)']!.slice(0, 2)).toEqual(['por estrato', 'Dato del documento']);
    // La tabla 6 con su fila y la fila con q_u propio (el informe real de un documento así sale del motor: aquí se arma con el texto del contrato).
    const withRows: AnchoredReport = {
      ...tres.report,
      assumptions: [
        ...tres.report.assumptions.slice(0, 4),
        { id: 'bond_transfer', value: 145, kind: 'reference', source: 'FHWA-IF-99-015 (GEC 4), §5.3.6, tabla 6, suelo "sand", densidad "medium_dense"' },
        { id: 'bond_transfer_row_2', value: 'por estrato', kind: 'given', source: 'fila 2: dato del documento por estrato (ground.strata[].bond_ultimate_transfer)' },
        { id: 'bond_transfer_row_10', value: 'sin fila en la tabla 6', kind: 'reference', source: 'fila 10: x' },
        ...tres.report.assumptions.slice(5),
      ],
    };
    const l = labels(tres, withRows);
    expect(l['Transferencia del bulbo (kN/m)']).toEqual(['145', 'Referencia', withRows.assumptions[4]!.source]);
    expect(l['Transferencia del bulbo (kN/m), fila 2']!.slice(0, 2)).toEqual(['por estrato', 'Dato del documento']);
    expect(l['Transferencia del bulbo (kN/m), fila 10']!.slice(0, 2)).toEqual(['sin fila en la tabla 6', 'Referencia']);
    for (const label of Object.keys(l)) expect(label, label).not.toMatch(/bond|_/i);
  });
});

describe('todas las tablas', () => {
  const sections = [...CASES_03, ...BASAL_CASES_03].flatMap((c) => model(c.name));
  it('las columnas numéricas llevan coma decimal, raya o un entero, nunca punto decimal', () => {
    for (const t of allTables(sections)) {
      for (const row of t.rows) {
        t.numeric.forEach((isNum, col) => {
          if (isNum) expect(row[col], `${t.id}: ${t.head[col]}`).toMatch(NUMERIC_CELL);
        });
        // «Magnitud · Valor · Unidad»: con unidad, el valor es una cifra (o «—» si no hay).
        if (t.head[2] === 'Unidad' && row[2] !== '' && !row[2]!.startsWith('m, ')) expect(row[1], `${t.id}: ${row[0]}`).toMatch(NUMERIC_CELL);
        expect(row.length).toBe(t.head.length);
      }
      expect(t.numeric.length).toBe(t.head.length);
    }
  });
  it('los identificadores de las tablas son únicos dentro de cada informe', () => {
    for (const c of [...CASES_03, ...BASAL_CASES_03]) {
      const ids = allTables(model(c.name)).map((t) => t.id);
      expect(new Set(ids).size, c.name).toBe(ids.length);
    }
  });
  it('lo que el modelo escribe (menos el valor y la fuente de las hipótesis, que son texto del motor) no tiene «_» ni cifras con punto', () => {
    for (const t of allTables(sections)) {
      t.rows.forEach((row) => {
        row.forEach((cell, col) => {
          if (t.id === 'assumptions' && col >= 1) return; // valor y fuente: texto del motor, con símbolos «z_w» que la vista pinta con subíndices
          expect(cell, `${t.id}`).not.toMatch(/_|\d\.\d/);
        });
      });
    }
  });
});

// MB3-E14 C1-9 · `landmark-unique`: la región con desplazamiento de una tabla ancha (`ScrollRegion`) y la sección que la contiene son hitos, y no pueden llamarse igual.
describe('los nombres de los hitos de Resultados no se repiten', () => {
  it('ninguna región de tabla se llama como una sección ni como otra región, en todos los informes', () => {
    for (const c of [...CASES_03, ...BASAL_CASES_03]) {
      const sections = resultsModel(c.report, docOf(c.text));
      const titles = [...sections.map((s) => s.title), SECTION_TITLES.warnings, 'Avisos del motor'];
      const regions = sections.flatMap((s) => s.tables.map((t) => regionName(t.caption)));
      expect(new Set(regions).size, `${c.name}: regiones repetidas`).toBe(regions.length);
      for (const r of regions) expect(titles, `${c.name}: «${r}» como una sección`).not.toContain(r);
    }
  });

  it('la tabla principal de filas se llama igual que su sección (la causa del choque), pero su región no', () => {
    const rows = section(model('fhwa_ejemplo_1'), 'rows');
    expect(rows.tables[0]!.caption).toBe(rows.title);
    expect(regionName(rows.tables[0]!.caption)).not.toBe(rows.title);
  });
});
