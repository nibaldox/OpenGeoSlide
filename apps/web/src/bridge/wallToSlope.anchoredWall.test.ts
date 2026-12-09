// El puente 0.9 no cambia (MB3-D2, paso 4): para un muro `anchored_wall` 0.3, `wallToSlope` no deriva al puente nuevo ni lo trata como un tipo
// desconocido: lo rechaza con un mensaje claro que dice qué puente usar. Precedente: `earth_thrust` (`EARTH_THRUST_BLOCKED`). Derivar importaría
// `wallToSlope03.ts` desde un módulo que carga la interfaz; hasta que MB3-E conecte la 0.3 ese módulo no debe quedar importado.

import { describe, expect, it } from 'vitest';
import { ANCHORED_WALL_BLOCKED, wallToSlope } from './wallToSlope';

describe('wallToSlope (puente 0.9) con un muro continuo anclado 0.3', () => {
  const doc = { format: 'opengeoslide-wall', version: '0.3', units: 'SI', wall: { type: 'anchored_wall', construction: 'diaphragm', height: 8 } };

  it('bloquea con una sola fila «Tipo de muro» que dice que la 0.3 pasa por otro puente, y no arma talud', () => {
    const result = wallToSlope(doc, { rows: [] });
    expect(result.kind).toBeNull();
    expect(result.blockers).toBe(1);
    expect(result.seed).toBeNull();
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ id: 'kind', datum: 'Tipo de muro', wall: 'muro continuo anclado (0.3)', status: 'block', note: ANCHORED_WALL_BLOCKED, goTo: null });
  });

  it('el mensaje nombra el puente que corresponde (bridgeAnchoredWall, talud 0.10) y no dice «tipo desconocido»', () => {
    expect(ANCHORED_WALL_BLOCKED).toContain('bridgeAnchoredWall');
    expect(ANCHORED_WALL_BLOCKED).toContain('0.10');
    expect(ANCHORED_WALL_BLOCKED).not.toContain('no tiene un tipo de muro');
  });

  it('un tipo que de verdad no existe sigue dando el mensaje de siempre', () => {
    const result = wallToSlope({ wall: { type: 'otro' } }, {});
    expect(result.rows[0]!.note).toBe('el documento no tiene un tipo de muro que la herramienta conozca');
  });
});
