// T2 · perfil del Lienzo (E9 E-5): muro de 0 a H, estratos, napa, filas con su tramo libre y el bulbo por estrato. Las invariantes salen del propio
// informe (`x_tip`, `bulb.segments`, `crossing_length`), no de valores copiados: si el motor las cambia, esto lo dice.

import { describe, expect, it } from 'vitest';
import { CASES_03, caseNamed } from './fixtures.testutil';
import { bandAt, docOf, profileGeometry, type ProfileGeometry } from './profile03';

const DEG = Math.PI / 180;
const TOL = 1e-9;

describe('docOf: el documento con que se calculó', () => {
  it('lee el texto del cálculo y devuelve null si no es un documento de la 0.3', () => {
    expect(docOf(caseNamed('tres_filas_napa_basal').text)?.ground.strata.length).toBe(2);
    expect(docOf('no es json')).toBeNull();
    expect(docOf('{}')).toBeNull();
    expect(docOf('[]')).toBeNull();
    expect(docOf('{"wall":{"type":"anchored_wall"},"ground":{"strata":[]},"anchors":{"rows":[]}}')).not.toBeNull();
  });
});

describe.each(CASES_03.map((c) => [c.name, c] as const))('perfil de %s', (_name, c) => {
  const g: ProfileGeometry = profileGeometry(c.report, docOf(c.text));
  const H = c.doc.wall.height;

  it('el muro llega de 0 a H y H es el último apoyo del informe', () => {
    expect(g.height).toBeCloseTo(H, 12);
    expect(g.height).toBeCloseTo(c.report.loads.supports.at(-1)!, 12);
  });

  it('los estratos son bandas contiguas desde 0, una por estrato del documento y con su nombre (o «estrato n»)', () => {
    expect(g.bands.length).toBe(c.doc.ground.strata.length);
    expect(g.bands[0]!.z0).toBe(0);
    g.bands.forEach((b, i) => {
      expect(b.index).toBe(i);
      expect(b.name).toBe(c.doc.ground.strata[i]!.name ?? `estrato ${i + 1}`);
      if (i > 0) expect(b.z0).toBe(g.bands[i - 1]!.z1);
      expect(b.z1).toBeGreaterThan(b.z0);
    });
    expect(g.bands.at(-1)!.z1).toBeCloseTo(g.box.z1, 12);
  });

  it('la napa: z_w y z_e del documento, o ninguna', () => {
    const w = c.doc.ground.water;
    if (w === 'none') expect(g.water).toBeNull();
    else {
      expect(g.water!.table).toBe(w.table_depth);
      expect(g.water!.excavation).toBe(w.excavation_depth ?? H);
    }
  });

  it('cada fila nace en la cara del muro (x = 0) a su profundidad, con el θ del informe', () => {
    expect(g.rows.length).toBe(c.report.rows.length);
    g.rows.forEach((row, i) => {
      const r = c.report.rows[i]!;
      expect(row.index).toBe(i);
      expect(row.origin).toEqual({ x: 0, z: r.depth });
      expect(row.inclination).toBe(r.inclination);
      expect(row.feasible).toBe(r.feasible);
      expect(row.reasons).toEqual(r.reasons);
    });
  });

  it('la punta del anclaje cae en x_tip y a anchor_length · sen θ de profundidad (tramo libre + bulbo)', () => {
    g.rows.forEach((row, i) => {
      const r = c.report.rows[i]!;
      expect(Math.abs(row.tip.x - r.x_tip)).toBeLessThan(TOL);
      expect(Math.abs(row.tip.z - (r.depth + r.anchor_length * Math.sin(r.inclination * DEG)))).toBeLessThan(TOL);
      expect(Math.abs(Math.hypot(row.tip.x, row.tip.z - r.depth) - r.anchor_length)).toBeLessThan(TOL);
      expect(Math.abs(Math.hypot(row.freeEnd.x, row.freeEnd.z - r.depth) - r.unbonded_length)).toBeLessThan(TOL);
      expect(Math.abs(r.anchor_length - r.unbonded_length - r.bond_length)).toBeLessThan(TOL);
    });
  });

  it('el plano crítico sale del pie (0, H) y cada cruce cae sobre él, a crossing_length del muro (a 1e-6)', () => {
    expect(g.plane).not.toBeNull();
    const plane = g.plane!;
    expect(plane.from).toEqual({ x: 0, z: H });
    expect(plane.to.z).toBe(0);
    g.rows.forEach((row, i) => {
      const r = c.report.rows[i]!;
      expect(Math.abs(Math.hypot(row.crossing.x, row.crossing.z - r.depth) - r.crossing_length)).toBeLessThan(TOL);
      // Sobre el plano: z = H − x·tan α.
      expect(Math.abs(row.crossing.z - (H - row.crossing.x * Math.tan(plane.angle * DEG)))).toBeLessThan(1e-6);
    });
  });

  it('los segmentos del bulbo cubren el bulbo: contiguos, de la punta del tramo libre a la punta, y su largo suma bond_length', () => {
    g.rows.forEach((row, i) => {
      const r = c.report.rows[i]!;
      expect(row.segments.length).toBe(r.bulb.segments.length);
      expect(row.segments.length).toBeGreaterThan(0);
      expect(row.segments[0]!.from.x).toBeCloseTo(row.freeEnd.x, 9);
      expect(row.segments[0]!.from.z).toBeCloseTo(row.freeEnd.z, 9);
      expect(row.segments.at(-1)!.to.x).toBeCloseTo(row.tip.x, 9);
      expect(row.segments.at(-1)!.to.z).toBeCloseTo(row.tip.z, 9);
      let sum = 0;
      row.segments.forEach((s, k) => {
        const seg = r.bulb.segments[k]!;
        sum += s.length;
        expect(s.stratum).toBe(seg.stratum);
        expect(s.index).toBe(seg.index);
        expect(s.allowed).toBe(seg.bond_allowed);
        expect(s.qU).toBe(seg.q_u);
        // Los extremos de cada pieza están a la profundidad del informe.
        expect(Math.abs(s.from.z - seg.z0)).toBeLessThan(1e-9);
        expect(Math.abs(s.to.z - seg.z1)).toBeLessThan(1e-9);
        expect(Math.abs(Math.hypot(s.to.x - s.from.x, s.to.z - s.from.z) - seg.length)).toBeLessThan(1e-9);
        if (k > 0) {
          expect(s.from.x).toBe(row.segments[k - 1]!.to.x);
          expect(s.from.z).toBe(row.segments[k - 1]!.to.z);
        }
      });
      expect(Math.abs(sum - r.bond_length)).toBeLessThan(1e-9);
    });
  });

  it('cada pieza del bulbo está en la banda de su estrato', () => {
    for (const row of g.rows) {
      for (const s of row.segments) {
        const mid = (s.from.z + s.to.z) / 2;
        const band = bandAt(g.bands, mid);
        // En un contacto horizontal la pieza puede quedar en el límite: se acepta la banda vecina solo si la pieza es de largo cero en z.
        expect(band.index === s.index || Math.abs(s.to.z - s.from.z) < 1e-9, `${s.stratum} en z=${mid}`).toBe(true);
      }
    }
  });

  it('la caja contiene todo lo que se dibuja: muro, bandas, napa, plano, filas y bulbos (la escala no recorta nada)', () => {
    const { x0, x1, z0, z1 } = g.box;
    expect(x0).toBeLessThan(0);
    expect(z0).toBe(0);
    const pts = [
      { x: 0, z: 0 },
      { x: 0, z: H },
      g.plane!.from,
      g.plane!.to,
      ...g.rows.flatMap((r) => [r.origin, r.freeEnd, r.tip, r.crossing, ...r.segments.flatMap((s) => [s.from, s.to])]),
    ];
    for (const p of pts) {
      expect(p.x, 'x').toBeGreaterThanOrEqual(x0);
      expect(p.x, 'x').toBeLessThanOrEqual(x1);
      expect(p.z, 'z').toBeGreaterThanOrEqual(z0);
      expect(p.z, 'z').toBeLessThanOrEqual(z1);
    }
    if (g.water) for (const z of [g.water.table, g.water.excavation]) expect(z).toBeLessThanOrEqual(z1);
  });
});

describe('casos concretos', () => {
  it('tres_filas_napa_basal: la fila 3 baja del sello (H = 10) y la caja la incluye', () => {
    const g = profileGeometry(caseNamed('tres_filas_napa_basal').report, docOf(caseNamed('tres_filas_napa_basal').text));
    expect(g.rows[2]!.tip.z).toBeGreaterThan(10);
    expect(g.box.z1).toBeGreaterThanOrEqual(g.rows[2]!.tip.z);
    expect(g.plane!.angle).toBeCloseTo(60, 9);
    expect(g.rows.map((r) => r.segments.map((s) => s.stratum))).toEqual([['relleno', 'arena'], ['arena'], ['arena']]);
  });
  it('nueve_estratos_por_estrato: nueve bandas y bulbos en los estratos 4 a 8 (desde 0), hasta el noveno', () => {
    const c = caseNamed('nueve_estratos_por_estrato');
    const g = profileGeometry(c.report, docOf(c.text));
    expect(g.bands.length).toBe(9);
    expect(new Set(g.rows.flatMap((r) => r.segments.map((s) => s.index)))).toEqual(new Set([4, 5, 6, 7, 8]));
  });
  it('fila_no_factible: marca las filas 1 y 3 con su razón', () => {
    const c = caseNamed('fila_no_factible');
    const g = profileGeometry(c.report, docOf(c.text));
    expect(g.rows.map((r) => r.feasible)).toEqual([false, true, false]);
    expect(g.rows[0]!.reasons).toEqual(['bond_exceeds_max']);
  });
  it('sin el documento (null), el perfil se dibuja con lo del informe: sin bandas ni napa, y el sello en el último apoyo', () => {
    const c = caseNamed('fhwa_ejemplo_1');
    const g = profileGeometry(c.report, null);
    expect(g.bands).toEqual([]);
    expect(g.water).toBeNull();
    expect(g.height).toBeCloseTo(c.report.loads.supports.at(-1)!, 12);
    expect(g.rows.length).toBe(2);
  });
});
