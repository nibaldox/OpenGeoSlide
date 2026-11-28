// Geometría pura de las juntas (F8.5, F8.10): ángulos, achurado, flecha del rumbo, bases gobernadas y textos. Valores calculados a mano.
import { describe, expect, it } from 'vitest';
import {
  JOINT_FAMILY_MAX,
  JOINT_LAW_LABEL,
  downDipVector,
  governedBaseShape,
  governedBases,
  hatchSegments,
  interiorPoint,
  jointArrow,
  jointArrowLabelPos,
  jointArrowOrigin,
  JOINT_ARROW_GAP_PX,
  jointDashArray,
  jointLegendLabel,
  jointLineAngle,
  jointStroke,
  jointSummary,
  jointsDescription,
  sceneJoints,
} from './joints';
import type { JointSpec } from '../engine/types';

const mc = { model: 'mohr_coulomb' as const, cohesion: 0, friction_angle: 30 };

describe('ángulo de la junta en el marco del modelo (F8.5)', () => {
  it('β = −dip si baja hacia +x (right) y +dip si baja hacia −x (left)', () => {
    expect(jointLineAngle(35, 'right')).toBe(-35);
    expect(jointLineAngle(35, 'left')).toBe(35);
    expect(Math.abs(jointLineAngle(0, 'right'))).toBe(0);
    expect(jointLineAngle(90, 'left')).toBe(90);
  });

  it('el vector que baja por la junta apunta hacia +x con right y hacia −x con left, siempre hacia abajo', () => {
    const [rx, ry] = downDipVector(45, 'right');
    expect(rx).toBeCloseTo(Math.SQRT1_2, 12);
    expect(ry).toBeCloseTo(-Math.SQRT1_2, 12);
    const [lx, ly] = downDipVector(45, 'left');
    expect(lx).toBeCloseTo(-Math.SQRT1_2, 12);
    expect(ly).toBeCloseTo(-Math.SQRT1_2, 12);
    // Con dip 90 la junta es vertical y baja recto; con dip 0 es horizontal y el sentido sigue mandando (dip_direction es obligatorio).
    expect(downDipVector(90, 'right')[1]).toBeCloseTo(-1, 12);
    expect(downDipVector(0, 'left')).toEqual([-1, -0]);
    expect(downDipVector(0, 'right')).toEqual([1, -0]);
  });

  it('el espejo del modelo invierte dip_direction: los vectores quedan reflejados en x', () => {
    const [x1, y1] = downDipVector(35, 'right');
    const [x2, y2] = downDipVector(35, 'left');
    expect(x2).toBeCloseTo(-x1, 12);
    expect(y2).toBeCloseTo(y1, 12);
  });
});

describe('trazo por familia (el color no es la única señal)', () => {
  it('las cuatro familias tienen trazos distintos y la quinta recicla', () => {
    const names = [0, 1, 2, 3].map((k) => jointStroke(k).name);
    expect(new Set(names).size).toBe(JOINT_FAMILY_MAX);
    expect(jointStroke(4).name).toBe(jointStroke(0).name);
    expect(jointDashArray(0)).toEqual([]);
    expect(jointDashArray(1)).toEqual([6, 4]);
    expect(jointDashArray(3)).toEqual([7, 3, 1.5, 3]);
  });

  it('el período del motivo es la suma del arreglo de trazos, para que el <pattern> repita sin saltos', () => {
    for (const k of [1, 2, 3]) expect(jointDashArray(k).reduce((a, b) => a + b, 0)).toBeCloseTo(jointStroke(k).period, 12);
  });
});

describe('achurado: líneas paralelas con la pendiente del buzamiento', () => {
  const box = { minX: 0, minY: 0, maxX: 100, maxY: 60 };

  it('β = 0 da líneas horizontales; β = 90, verticales', () => {
    for (const [x1, y1, x2, y2] of hatchSegments(box, 0)) {
      expect(y1).toBeCloseTo(y2, 9);
      expect(x2).toBeGreaterThan(x1);
    }
    for (const [x1, , x2] of hatchSegments(box, 90)) expect(x1).toBeCloseTo(x2, 9);
  });

  it('con β = 45 (baja hacia la izquierda) las líneas suben hacia la derecha en pantalla (y decrece)', () => {
    for (const [x1, y1, x2, y2] of hatchSegments(box, 45)) {
      expect(x2).toBeGreaterThan(x1);
      expect(y2).toBeLessThan(y1);
      expect((y1 - y2) / (x2 - x1)).toBeCloseTo(1, 9);
    }
  });

  it('con β = −35 (baja hacia la derecha) las líneas bajan hacia la derecha en pantalla', () => {
    const [x1, y1, x2, y2] = hatchSegments(box, -35)[0] as [number, number, number, number];
    expect(Math.atan2(y2 - y1, x2 - x1)).toBeCloseTo((35 * Math.PI) / 180, 9);
  });

  it('la separación perpendicular entre líneas consecutivas es la pedida y la caja queda cubierta', () => {
    const segs = hatchSegments(box, -35, 10);
    const dist = (a: number[], b: number[]): number => {
      const ux = (a[2]! - a[0]!) / Math.hypot(a[2]! - a[0]!, a[3]! - a[1]!);
      const uy = (a[3]! - a[1]!) / Math.hypot(a[2]! - a[0]!, a[3]! - a[1]!);
      return Math.abs((b[0]! - a[0]!) * -uy + (b[1]! - a[1]!) * ux);
    };
    for (let i = 1; i < segs.length; i += 1) expect(dist(segs[i - 1]!, segs[i]!)).toBeCloseTo(10, 9);
    // Cada esquina de la caja queda entre dos líneas (o sobre una): la primera y la última línea están fuera de la caja.
    const half = Math.hypot(100, 60) / 2;
    expect(segs.length).toBeGreaterThanOrEqual(Math.floor(half / 10) * 2);
  });
});

describe('punto interior para la flecha', () => {
  it('en un rectángulo es el centro', () => {
    expect(interiorPoint([[0, 0], [10, 0], [10, 4], [0, 4]])).toEqual([5, 2]);
  });

  it('en una L cuyo centroide cae fuera del polígono, devuelve un punto dentro', () => {
    // L cóncava: brazo horizontal largo y brazo vertical corto.
    const poly: [number, number][] = [[0, 0], [10, 0], [10, 1], [1, 1], [1, 10], [0, 10]];
    const [x, y] = interiorPoint(poly);
    const inside = (px: number, py: number): boolean => (px >= 0 && px <= 10 && py >= 0 && py <= 1) || (px >= 0 && px <= 1 && py >= 0 && py <= 10);
    expect(inside(x, y)).toBe(true);
  });

  it('con un polígono vacío o degenerado no falla', () => {
    expect(interiorPoint([])).toEqual([0, 0]);
    expect(interiorPoint([[0, 0], [1, 1], [2, 2]])).toEqual([1, 1]);
  });
});

describe('flecha del rumbo', () => {
  it('right con dip 0 apunta hacia +x en pantalla, sin bajar', () => {
    const a = jointArrow([100, 100], 0, 'right', 20);
    expect(a.tip[0]).toBeCloseTo(110, 12);
    expect(a.tail[0]).toBeCloseTo(90, 12);
    expect(a.tip[1]).toBeCloseTo(100, 12);
  });

  it('con dip 90 apunta hacia abajo en pantalla (y crece), en los dos sentidos', () => {
    for (const dir of ['right', 'left'] as const) {
      const a = jointArrow([100, 100], 90, dir, 20);
      expect(a.tip[1]).toBeCloseTo(110, 9);
      expect(a.tip[0]).toBeCloseTo(100, 9);
    }
  });

  it('left con dip 45 apunta hacia la izquierda y hacia abajo', () => {
    const a = jointArrow([100, 100], 45, 'left', 20);
    expect(a.tip[0]).toBeLessThan(a.tail[0]);
    expect(a.tip[1]).toBeGreaterThan(a.tail[1]);
  });

  it('la cabeza queda detrás de la punta, a ambos lados del eje', () => {
    const a = jointArrow([0, 0], 0, 'right', 20, 8);
    expect(a.head[0][0]).toBeCloseTo(a.tip[0] - 8, 12);
    expect(a.head[1][0]).toBeCloseTo(a.tip[0] - 8, 12);
    expect(a.head[0][1]).toBeCloseTo(-a.head[1][1], 12);
  });
});

describe('colocación de las flechas de varias familias', () => {
  it('se reparten en horizontal, centradas en el punto interior, sin cruzarse', () => {
    expect(jointArrowOrigin([100, 50], 0, 1)).toEqual([100, 50]);
    expect(jointArrowOrigin([100, 50], 0, 3)).toEqual([100 - JOINT_ARROW_GAP_PX, 50]);
    expect(jointArrowOrigin([100, 50], 1, 3)).toEqual([100, 50]);
    expect(jointArrowOrigin([100, 50], 2, 3)).toEqual([100 + JOINT_ARROW_GAP_PX, 50]);
    // La flecha mide 26 px: dos vecinas separadas 44 px no se tocan, ni siquiera horizontales.
    expect(JOINT_ARROW_GAP_PX).toBeGreaterThan(26);
  });
  it('el número de la familia va sobre la flecha', () => {
    expect(jointArrowLabelPos([100, 50])).toEqual([100, 34]);
  });
});

describe('bases gobernadas por una junta (F8.10)', () => {
  it('toma solo las entradas `joint` con t < 1, en orden de índice', () => {
    expect(
      governedBases({
        slices: [
          { index: 4, law: 'joint', joint: 1, rock_fraction: 0.5 },
          { index: 1, law: 'joint', joint: 0, rock_fraction: 0, normal_stress: 40 },
          { index: 2, law: 'barton_bandis', normal_stress: 1 },
          { index: 3, law: 'joint', joint: 0, rock_fraction: 1 },
          { index: 5, law: 'anisotropy', factor: 0.5 },
        ],
      }),
    ).toEqual([
      { index: 1, family: 0, rockFraction: 0 },
      { index: 4, family: 1, rockFraction: 0.5 },
    ]);
  });

  it('sin strength o sin entradas joint no hay bases gobernadas', () => {
    expect(governedBases(undefined)).toEqual([]);
    expect(governedBases(null)).toEqual([]);
    expect(governedBases({ slices: [{ index: 0, law: 'hoek_brown', normal_stress: 3 }] })).toEqual([]);
  });

  it('la marca va hacia abajo de la base, desde su punto medio', () => {
    const shape = governedBaseShape({ x_left: 0, x_right: 10, y_base_left: 0, y_base_right: 0 }, (x, y) => [x * 10, 100 - y * 10]);
    expect(shape.from).toEqual([0, 100]);
    expect(shape.to).toEqual([100, 100]);
    expect(shape.tickFrom).toEqual([50, 100]);
    expect(shape.tickTo[0]).toBeCloseTo(50, 9);
    expect(shape.tickTo[1]).toBeCloseTo(107, 9);
    // Con la base inclinada la marca sigue yendo hacia abajo y es perpendicular a ella.
    const s2 = governedBaseShape({ x_left: 0, x_right: 10, y_base_left: 0, y_base_right: 5 }, (x, y) => [x * 10, 100 - y * 10]);
    expect(s2.tickTo[1]).toBeGreaterThan(s2.tickFrom[1]);
    const bx = s2.to[0] - s2.from[0];
    const by = s2.to[1] - s2.from[1];
    expect((s2.tickTo[0] - s2.tickFrom[0]) * bx + (s2.tickTo[1] - s2.tickFrom[1]) * by).toBeCloseTo(0, 9);
  });
});

describe('textos', () => {
  const joint: JointSpec = { dip: 35, dip_direction: 'right', a: 10, b: 20, strength: { model: 'barton_bandis', phi_r: 26, jrc: 6, jcs: 40000 } };
  const step: JointSpec = { dip: 70.5, dip_direction: 'left', a: 5, b: 5, strength: mc };

  it('resumen de una familia: buzamiento, sentido, ventana y ley', () => {
    expect(jointSummary(joint, 0)).toBe(
      'Familia 1: buzamiento 35° hacia la derecha; la junta gobierna con δ ≤ 10°, la roca desde δ ≥ 20° y entre ambos hay una mezcla lineal; ley Barton-Bandis',
    );
    expect(jointSummary(step, 2)).toBe('Familia 3: buzamiento 70,5° hacia la izquierda; la junta gobierna con δ ≤ 5° y la roca con δ > 5° (escalón); ley Mohr-Coulomb');
  });

  it('rótulo de la leyenda: material, familia, buzamiento y ventana', () => {
    const [j0] = sceneJoints({ joints: [joint] });
    expect(jointLegendLabel('Roca', j0!)).toBe('Juntas de Roca, familia 1: 35° hacia la derecha (A 10°, B 20°)');
    const [j1] = sceneJoints({ joints: [step] });
    expect(jointLegendLabel('Roca', j1!)).toBe('Juntas de Roca, familia 1: 70,5° hacia la izquierda (escalón en 5°)');
  });

  it('las leyes tienen su rótulo', () => {
    expect(JOINT_LAW_LABEL).toEqual({ mohr_coulomb: 'Mohr-Coulomb', barton_bandis: 'Barton-Bandis', shear_normal: 'Curva τ–σ′n' });
  });

  it('la descripción del lienzo nombra cada material con juntas y calla si no hay', () => {
    expect(jointsDescription([{ id: 'a', name: 'A' }])).toBe('');
    const text = jointsDescription([{ id: 'a', name: 'A' }, { id: 'r', name: 'Roca', joints: [joint, step] }]);
    expect(text).toContain('El material Roca tiene 2 familias de juntas');
    expect(text).toContain('Familia 2: buzamiento 70,5° hacia la izquierda');
    expect(text).not.toContain('El material A ');
    expect(jointsDescription([{ id: 'r', name: '', joints: [joint] }])).toContain('El material r tiene 1 familia de juntas');
  });

  it('sceneJoints calcula β y el índice de cada familia', () => {
    const list = sceneJoints({ joints: [joint, step] });
    expect(list.map((j) => [j.family, j.angle, j.model])).toEqual([[0, -35, 'barton_bandis'], [1, 70.5, 'mohr_coulomb']]);
    expect(sceneJoints({})).toEqual([]);
  });
});
