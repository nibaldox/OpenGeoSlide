// Muro en voladizo a escala declarada (WC, Parte 2): vástago, losa, puntera, talón, llave, relleno, terreno del frente
// con su recubrimiento, plano del talón (H), punto O y las fuerzas de un caso como flechas rotuladas (kN/m). Solo
// pinta: la geometría y los brazos están en retaining.ts (puros, con prueba). Colores por clases CSS (figures.css).
//
// Props: `input` (RetainingFigureInput de retaining.ts, en m, kN/m y kPa) y `caseName` (el nombre del caso que se dibuja,
// p. ej. «Coulomb, estados correspondientes»). `maxWidthPx` y `maxHeightPx` son el área disponible: la escala es la mayor
// normalizada que cabe, y el dibujo se hace a ese tamaño en px CSS (96 px por pulgada).

import { useId } from 'react';
import './figures.css';
import { formatDecimal } from './draw';
import { retainingGeometry, type Rect, type RetainingFigureInput, type WeightPart } from './retaining';

export interface RetainingDrawingProps {
  input: RetainingFigureInput;
  /** Nombre del caso de estabilidad que se dibuja (rótulo y pie). */
  caseName: string;
  /** Ancho disponible para la figura (px CSS). Por omisión, 720. */
  maxWidthPx?: number;
  /** Alto disponible para la figura (px CSS). Por omisión, 560. */
  maxHeightPx?: number;
}

const WEIGHT_LEN = 34; // px: longitud de las flechas de los pesos
const FORCE_LEN = 60; // px: longitud de las flechas de empuje
const LOAD_LEN = 56; // px: longitud de las flechas de carga horizontal
const WEIGHT_NUMBER: Record<WeightPart, string> = { stem: '1', base: '2', key: '3', soil_over_heel: '4' };
const WEIGHT_NAME: Record<WeightPart, string> = {
  stem: 'vástago',
  base: 'losa',
  key: 'llave',
  soil_over_heel: 'suelo sobre el talón',
};

/** Símbolo con subíndice: lo que va después del primer «_» en subíndice (P_Ah → P con Ah en sub). */
function Sym({ text }: { text: string }) {
  const at = text.indexOf('_');
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <tspan baselineShift="sub" fontSize="80%">
        {text.slice(at + 1)}
      </tspan>
    </>
  );
}

function rectAttrs(r: Rect, px: (x: number) => number, py: (y: number) => number) {
  const x = Math.min(px(r.x0), px(r.x1));
  const y = Math.min(py(r.y0), py(r.y1));
  return { x, y, width: Math.abs(px(r.x1) - px(r.x0)), height: Math.abs(py(r.y0) - py(r.y1)) };
}

export function RetainingDrawing({ input, caseName, maxWidthPx = 720, maxHeightPx = 560 }: RetainingDrawingProps) {
  const id = useId().replace(/:/g, '');
  const g = retainingGeometry(input, maxWidthPx, maxHeightPx);
  const { px, py, scale } = g;
  const f = input.forces;
  const scaleLabel = `Escala 1:${scale.denominator}`;
  const withPassive = g.hasPassive && g.passive !== null;

  const label =
    `Muro en voladizo a ${scaleLabel.toLowerCase()}: B ${formatDecimal(g.b, 2)} m, H ${formatDecimal(g.h, 2)} m, ` +
    `profundidad del pasivo D_p ${formatDecimal(g.passiveDepth, 2)} m. Caso ${caseName}: P_Ah ${formatDecimal(f.activeH, 1)} kN/m` +
    (f.activeV !== 0 ? `, P_Av ${formatDecimal(f.activeV, 1)} kN/m` : '') +
    (input.surcharge > 0 ? `, sobrecarga q ${formatDecimal(input.surcharge, 1)} kPa, P_qh ${formatDecimal(f.surchargeH, 1)} kN/m` : '') +
    (withPassive ? `, P_Ph ${formatDecimal(f.passiveH, 1)} kN/m` : '') +
    `, N ${formatDecimal(f.normal, 1)} kN/m. Pesos: ` +
    g.weights.map((w) => `W${WEIGHT_NUMBER[w.part]} ${formatDecimal(w.weight, 1)} kN/m en ${formatDecimal(w.arm, 2)} m`).join('; ') +
    '.';

  const markers = ['weight', 'active', 'passive', 'surcharge', 'normal'] as const;

  // Valores del caso para la leyenda (las flechas llevan los principales; el resto va aquí).
  const forceText = [
    `P_Ah ${formatDecimal(f.activeH, 1)}`,
    f.activeV !== 0 ? `P_Av ${formatDecimal(f.activeV, 1)}` : null,
    input.surcharge > 0 ? `P_qh ${formatDecimal(f.surchargeH, 1)}` : null,
    input.surcharge > 0 && f.surchargeV !== 0 ? `P_qv ${formatDecimal(f.surchargeV, 1)}` : null,
    g.hasPassive ? `P_Ph ${formatDecimal(f.passiveH, 1)}` : null,
    g.hasPassive && f.passiveV !== 0 ? `P_Pv ${formatDecimal(f.passiveV, 1)}` : null,
    `N ${formatDecimal(f.normal, 1)}`,
  ]
    .filter((s): s is string => s !== null)
    .join(' · ');

  // Puntos en px para las flechas.
  const O = { x: px(0), y: py(0) };
  const activeTip = { x: px(g.activeAt.x), y: py(g.activeAt.y) };
  const activeTail = {
    x: activeTip.x + FORCE_LEN * Math.cos(g.activeAngle),
    y: activeTip.y - FORCE_LEN * Math.sin(g.activeAngle),
  };
  const surTip = { x: px(g.surchargeAt.x), y: py(g.surchargeAt.y) };
  const surTail = {
    x: surTip.x + LOAD_LEN * Math.cos(g.surchargeAngle),
    y: surTip.y - LOAD_LEN * Math.sin(g.surchargeAngle),
  };
  const normalX = px(g.normalAt.x);
  const normalY = py(g.normalAt.y);
  const yTop = py(g.h);
  const hDimX = px(g.b) + 186;

  return (
    <figure className="fig fig-retaining">
      <svg
        className="fig-svg"
        width={g.widthPx}
        height={g.heightPx}
        viewBox={`0 0 ${g.widthPx} ${g.heightPx}`}
        role="img"
        aria-label={label}
      >
        <defs>
          {markers.map((m) => (
            <marker
              key={m}
              id={`${id}-${m}`}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path className={`fig-arrowhead fig-arrowhead-${m}`} d="M0 0L10 5L0 10z" />
            </marker>
          ))}
          <pattern id={`${id}-soil`} width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(-30)">
            <line className="fig-hatch" x1="0" y1="0" x2="0" y2="10" />
          </pattern>
        </defs>

        {/* Terreno: fundación bajo todo, relleno a la derecha del plano, terreno del frente y cubierta sobre la puntera. */}
        {g.soils.map((r, i) => (
          <g key={i}>
            <rect className="fig-soil" {...rectAttrs(r, px, py)} />
            <rect className="fig-soil-hatch" {...rectAttrs(r, px, py)} fill={`url(#${id}-soil)`} />
          </g>
        ))}

        {/* Terreno del frente y superficie del relleno. */}
        {g.frontGround.map((s, i) => (
          <line key={i} className="fig-ground" x1={px(s.from.x)} y1={py(s.from.y)} x2={px(s.to.x)} y2={py(s.to.y)} />
        ))}
        <line
          className="fig-ground"
          x1={px(g.backfillTop.from.x)}
          y1={py(g.backfillTop.from.y)}
          x2={px(g.backfillTop.to.x)}
          y2={py(g.backfillTop.to.y)}
        />
        <text className="fig-text fig-halo" x={px(0) - 18} y={py(input.frontCover) - 4} textAnchor="end">
          terreno del frente
        </text>

        {/* Hormigón: losa, vástago y llave. */}
        <rect className="fig-concrete" {...rectAttrs(g.slab, px, py)} />
        <rect className="fig-concrete" {...rectAttrs(g.stem, px, py)} />
        {g.key && <rect className="fig-concrete" {...rectAttrs(g.key, px, py)} />}

        {/* Plano vertical por el extremo del talón (altura H): líneas de referencia y cota a la derecha de las fuerzas. */}
        <line className="fig-heel-plane" x1={px(g.plane.from.x)} y1={py(g.plane.from.y)} x2={px(g.plane.to.x)} y2={py(g.plane.to.y)} />
        <line className="fig-dim-tick" x1={px(g.b)} x2={hDimX + 4} y1={py(0)} y2={py(0)} />
        <line className="fig-dim-tick" x1={px(g.b)} x2={hDimX + 4} y1={yTop} y2={yTop} />
        <line className="fig-dim" x1={hDimX} x2={hDimX} y1={py(0)} y2={yTop} markerStart={`url(#${id}-weight)`} markerEnd={`url(#${id}-weight)`} />
        <text className="fig-text fig-num fig-halo" x={hDimX + 6} y={(py(0) + yTop) / 2 + 4}>
          H = {formatDecimal(g.h, 2)} m
        </text>

        {/* Cota de B bajo la base. */}
        <line className="fig-dim" x1={px(0)} x2={px(g.b)} y1={py(g.box.y0 + 0.2)} y2={py(g.box.y0 + 0.2)} markerStart={`url(#${id}-weight)`} markerEnd={`url(#${id}-weight)`} />
        <text className="fig-text fig-num fig-halo" x={(px(0) + px(g.b)) / 2} y={py(g.box.y0 + 0.2) + 15} textAnchor="middle">
          B = {formatDecimal(g.b, 2)} m
        </text>

        {/* Recubrimiento del frente: de O a la superficie del terreno (su valor, en la leyenda y en el rótulo del terreno). */}
        {input.frontCover > 0 && <line className="fig-dim" x1={px(0) - 12} x2={px(0) - 12} y1={py(0)} y2={py(input.frontCover)} />}

        {/* Pasivo: profundidad D_p, la resultante y su componente vertical (P_Pv, en la cara de la llave). */}
        {g.passive && (
          <g>
            <line className="fig-dim" x1={px(0) - 34} x2={px(0) - 34} y1={py(g.passive.top)} y2={py(g.passive.bottom)} />
            <text className="fig-text fig-num fig-halo" x={px(0) - 40} y={(py(g.passive.top) + py(g.passive.bottom)) / 2 + 4} textAnchor="end">
              D<tspan baselineShift="sub" fontSize="80%">p</tspan>
            </text>
            <line
              className="fig-force-passive"
              x1={px(g.passive.x) - LOAD_LEN}
              x2={px(g.passive.x)}
              y1={py(g.passive.y)}
              y2={py(g.passive.y)}
              markerEnd={`url(#${id}-passive)`}
            />
            <text className="fig-text fig-num fig-halo" x={px(g.passive.x) - LOAD_LEN} y={py(g.passive.y) - 6}>
              <Sym text="P_Ph" /> = {formatDecimal(f.passiveH, 1)} kN/m
            </text>
            {f.passiveV !== 0 && (
              <g>
                <line
                  className="fig-force-passive"
                  x1={px(g.passive.x)}
                  x2={px(g.passive.x)}
                  y1={py(g.passive.y) + 36}
                  y2={py(g.passive.y)}
                  markerEnd={`url(#${id}-passive)`}
                />
                <text className="fig-text fig-num fig-halo" x={px(g.passive.x) + 6} y={py(g.passive.y) + 30}>
                  <Sym text="P_Pv" />
                </text>
              </g>
            )}
          </g>
        )}

        {/* Empuje activo en el plano del talón, a H/3; P_Av (si lo hay) se aplica en x = B. */}
        <line
          className="fig-force-active"
          x1={activeTail.x}
          y1={activeTail.y}
          x2={activeTip.x}
          y2={activeTip.y}
          markerEnd={`url(#${id}-active)`}
        />
        <text className="fig-text fig-num fig-halo" x={activeTail.x + 6} y={activeTail.y + 14}>
          <Sym text="P_Ah" /> = {formatDecimal(f.activeH, 1)} kN/m
          {f.activeV !== 0 && (
            <tspan x={activeTail.x + 6} dy="14">
              <Sym text="P_Av" /> = {formatDecimal(f.activeV, 1)} kN/m (x = B)
            </tspan>
          )}
        </text>

        {/* Sobrecarga: flechas sobre el relleno y su resultante a H/2. */}
        {g.surchargeArrows.length > 0 && (
          <g>
            {g.surchargeArrows.map((x, i) => (
              <line
                key={i}
                className="fig-force-surcharge"
                x1={px(x)}
                x2={px(x)}
                y1={yTop - 20}
                y2={yTop}
                markerEnd={`url(#${id}-surcharge)`}
              />
            ))}
            <text className="fig-text fig-num fig-halo" x={px(g.surchargeArrows[0])} y={yTop - 26}>
              q = {formatDecimal(input.surcharge, 1)} kPa
            </text>
            <line
              className="fig-force-surcharge"
              x1={surTail.x}
              y1={surTail.y}
              x2={surTip.x}
              y2={surTip.y}
              markerEnd={`url(#${id}-surcharge)`}
            />
            <text className="fig-text fig-num fig-halo" x={surTail.x + 6} y={surTail.y - 6}>
              <Sym text="P_qh" /> = {formatDecimal(f.surchargeH, 1)} kN/m
            </text>
          </g>
        )}

        {/* Pesos: flechas hacia abajo en el centro de cada parte, a su brazo. El rótulo W_n va a la izquierda en el
            vástago (su flecha está junto al terreno del frente) y a la derecha en el resto. */}
        {g.weights.map((w) => {
          const X = px(w.cx);
          const Y = py(w.cy);
          const left = w.part === 'stem';
          return (
            <g key={w.part}>
              <line className="fig-force-weight" x1={X} x2={X} y1={Y - WEIGHT_LEN / 2} y2={Y + WEIGHT_LEN / 2} markerEnd={`url(#${id}-weight)`} />
              <text className="fig-text fig-num fig-halo" x={left ? X - 6 : X + 6} y={Y + 4} textAnchor={left ? 'end' : 'start'}>
                W{WEIGHT_NUMBER[w.part]}
              </text>
            </g>
          );
        })}

        {/* Reacción N en la base (su posición exacta no la informa el informe: se dibuja en el centro). */}
        <line className="fig-force-normal" x1={normalX} x2={normalX} y1={normalY + 24} y2={normalY} markerEnd={`url(#${id}-normal)`} />
        <text className="fig-text fig-num fig-halo" x={normalX + 6} y={normalY + 30}>
          N = {formatDecimal(f.normal, 1)} kN/m
        </text>

        {/* Punto O: arista inferior de la puntera. */}
        <circle className="fig-origin" cx={O.x} cy={O.y} r={3} />
        <text className="fig-text fig-num fig-halo" x={O.x - 6} y={O.y + 14} textAnchor="end">
          O
        </text>

        {/* Rótulo de zona: relleno, sobre la superficie del talón y el plano. */}
        <text className="fig-text fig-halo" x={px(g.b) + 10} y={py(g.h * 0.8)}>
          relleno
        </text>
      </svg>
      <figcaption className="fig-caption">
        <span className="fig-scale-tag">{scaleLabel}</span>, escala declarada a 100 % sobre el papel (96 px por pulgada). Caso:{' '}
        {caseName}. Flechas de fuerzas no a escala; valores en kN/m. La reacción N se dibuja centrada en la base: el informe no
        sitúa su resultante.
      </figcaption>
      <ul className="fig-legend" aria-label="Pesos del muro y sus brazos desde O">
        <li>Fuerzas del caso, kN/m: {forceText}</li>
        {g.weights.map((w) => (
          <li key={w.part}>
            <span className="fig-key fig-key-weight" aria-hidden="true" /> W{WEIGHT_NUMBER[w.part]} {WEIGHT_NAME[w.part]} ={' '}
            {formatDecimal(w.weight, 2)} kN/m, brazo {formatDecimal(w.arm, 2)} m
          </li>
        ))}
        <li>
          <span className="fig-key fig-key-wall" aria-hidden="true" /> Muro de hormigón (puntera, vástago, talón y llave)
        </li>
        <li>
          <span className="fig-key fig-key-heel" aria-hidden="true" /> Dimensiones: B = {formatDecimal(g.b, 2)} m, H = {formatDecimal(g.h, 2)} m
          {input.frontCover > 0 ? `, recubrimiento ${formatDecimal(input.frontCover, 2)} m` : ''}, D<sub>p</sub> = {formatDecimal(g.passiveDepth, 2)} m
        </li>
        {withPassive && (
          <li>
            <span className="fig-key fig-key-passive" aria-hidden="true" /> Pasivo en el frente, a D<sub>p</sub> desde la superficie
          </li>
        )}
      </ul>
    </figure>
  );
}
