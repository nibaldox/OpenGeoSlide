// Muro en voladizo a escala declarada (WC, Parte 2): sección con el vástago, la losa, la llave, el relleno, el terreno del
// frente y las fuerzas del caso. Solo pinta: rectángulos, segmentos, rótulos y guías vienen de retainingFigure (retaining.ts,
// puro, con prueba). Colores por clases CSS (figures.css), tokens del tema.
//
// Props: `input` (RetainingFigureInput de retaining.ts, en m, kN/m y kPa), `caseName` (nombre del caso que se dibuja),
// `maxWidthPx` (720) y `maxHeightPx` (640): el dibujo usa la escala mayor que cabe en ese tamaño.

import { plainSub } from '../plainSub';
import { useId } from 'react';
import './figures.css';
import { displayText, formatDecimal } from './draw';
import { retainingFigure, WEIGHT_NUMBER, type Box, type MarkerKind, type RetainingFigureInput, type WeightPart } from './retaining';
import { SymHtml, SymSvg } from './symbols';

export interface RetainingDrawingProps {
  input: RetainingFigureInput;
  /** Nombre del caso de estabilidad que se dibuja (pie). */
  caseName: string;
  /** Ancho máximo de la figura (px CSS). Por omisión, 720. */
  maxWidthPx?: number;
  /** Alto máximo de la figura (px CSS). Por omisión, 640. */
  maxHeightPx?: number;
  /** Cajas (px de la figura) que los rótulos no pueden cubrir: el HUD, si se superpone (MB-P1U2). */
  covered?: readonly Box[];
  /** Lienzo (MB-P1U2): sin la leyenda de pesos, fuerzas y cotas (van en Resultados); solo el caso, la escala y los rótulos sin sitio. */
  compact?: boolean;
}

const WEIGHT_NAME: Record<WeightPart, string> = {
  stem: 'vástago',
  base: 'losa',
  key: 'llave',
  soil_over_heel: 'suelo sobre el talón',
};
const MARKERS: MarkerKind[] = ['dim', 'weight', 'active', 'passive', 'surcharge', 'normal'];

export function RetainingDrawing({ input, caseName, maxWidthPx = 720, maxHeightPx = 640, covered = [], compact = false }: RetainingDrawingProps) {
  const id = useId().replace(/:/g, '');
  const fig = retainingFigure(input, maxWidthPx, maxHeightPx, covered);
  const { geometry: g } = fig;
  const f = input.forces;
  const scaleLabel = `1:${fig.scale.denominator}`;
  const passive = g.passive;

  const forceItems: { label: string; value: number }[] = [
    { label: 'P_Ah', value: f.activeH },
    ...(f.activeV !== 0 ? [{ label: 'P_Av', value: f.activeV }] : []),
    ...(input.surcharge > 0 ? [{ label: 'P_qh', value: f.surchargeH }] : []),
    ...(input.surcharge > 0 && f.surchargeV !== 0 ? [{ label: 'P_qv', value: f.surchargeV }] : []),
    ...(passive ? [{ label: 'P_Ph', value: f.passiveH }] : []),
    ...(passive && f.passiveV !== 0 ? [{ label: 'P_Pv', value: f.passiveV }] : []),
    { label: 'N', value: f.normal },
  ];

  const ariaLabel =
    `Muro en voladizo a escala ${scaleLabel}: B ${formatDecimal(g.b, 2)} m, H ${formatDecimal(g.h, 2)} m, ` +
    `profundidad del pasivo D_p ${formatDecimal(g.passiveDepth, 2)} m. Caso ${caseName}. Fuerzas en kN/m: ` +
    forceItems.map((it) => (it.label === 'N' && it.value <= 0 ? 'N sin contacto' : `${displayText(it.label)} ${formatDecimal(it.value, 1)}`)).join('; ') +
    '. Pesos: ' +
    g.weights.map((w) => `W${WEIGHT_NUMBER[w.part]} ${formatDecimal(w.weight, 1)} kN/m en ${formatDecimal(w.arm, 2)} m`).join('; ') +
    '.';

  return (
    <figure className="fig fig-retaining">
      <svg
        className="fig-svg"
        width={fig.widthPx}
        height={fig.heightPx}
        viewBox={`0 0 ${fig.widthPx} ${fig.heightPx}`}
        role="img"
        aria-label={plainSub(ariaLabel)}
      >
        <defs>
          {MARKERS.map((m) => (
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

        {fig.rects.map((r, i) => (
          <g key={`r${i}`}>
            <rect className={r.cls} x={r.x} y={r.y} width={r.width} height={r.height} />
            {r.hatch && <rect className="fig-soil-hatch" x={r.x} y={r.y} width={r.width} height={r.height} fill={`url(#${id}-soil)`} />}
          </g>
        ))}

        {fig.segments.map((s, i) => (
          <line
            key={`s${i}`}
            className={s.cls}
            x1={s.x1}
            y1={s.y1}
            x2={s.x2}
            y2={s.y2}
            markerStart={s.marker === 'dim' ? `url(#${id}-dim)` : undefined}
            markerEnd={s.marker ? `url(#${id}-${s.marker})` : undefined}
          />
        ))}

        {fig.labels.map(
          (l) =>
            l.guide && (
              <line key={`g-${l.id}`} data-label={l.id} className="fig-guide-label" x1={l.guide.x1} y1={l.guide.y1} x2={l.guide.x2} y2={l.guide.y2} />
            ),
        )}

        <circle className="fig-origin" cx={fig.origin.x} cy={fig.origin.y} r={3} />
        {fig.points.map((p, i) => (
          <circle key={`wp${i}`} className="fig-weight-point" cx={p.x} cy={p.y} r={2.5} />
        ))}

        {fig.labels.map((l) => (
          <text key={l.id} data-label={l.id} className="fig-text fig-num fig-halo" x={l.x} y={l.y} textAnchor={l.textAnchor}>
            <SymSvg text={l.text} />
          </text>
        ))}
      </svg>
      <figcaption className="fig-caption">
        {compact ? (
          <>
            <span className="fig-scale-tag">{scaleLabel}</span>, caso {caseName}. Flechas no a escala; los valores completos están en Resultados.
          </>
        ) : (
          <>
            <span className="fig-scale-tag">{scaleLabel}</span>, escala declarada a 100 % sobre el papel (96 px por pulgada). Caso:{' '}
            {caseName}. Flechas de fuerzas no a escala; valores en kN/m. La reacción N se dibuja centrada en la base: el informe no
            sitúa su resultante.
          </>
        )}
      </figcaption>
      {compact ? (
        fig.legend.length > 0 || fig.forcesOutside.length > 0 ? (
          // Una sola línea, bajo «Fuerzas del caso»: cada rótulo sin sitio se dice una vez (MB-P1U2).
          <ul className="fig-legend" aria-label="Fuerzas del caso y rótulos sin sitio">
            <li className="fig-legend-overflow">
              Fuerzas del caso, valores en Resultados.
              {fig.legend.length > 0 ? (
                <>
                  {' '}Rótulo sin sitio en el dibujo: {fig.legend.map((text, i) => (
                    <span key={`overflow-${text}`}>
                      {i > 0 ? ', ' : ''}
                      <SymHtml text={text} />
                    </span>
                  ))}.
                </>
              ) : null}
              {fig.forcesOutside.length > 0 ? <> {' '}Fuerzas sin símbolo en el dibujo: {fig.forcesOutside.join(', ')}.</> : null}
            </li>
          </ul>
        ) : null
      ) : null}
      {!compact ? (
      <ul className="fig-legend" aria-label="Fuerzas, pesos y dimensiones del muro">
        {fig.legend.map((text) => (
          <li key={`overflow-${text}`} className="fig-legend-overflow">
            Rótulo sin sitio en el dibujo: <SymHtml text={text} />
          </li>
        ))}
        <li>
          Fuerzas del caso, kN/m:{' '}
          {forceItems.map((it, i) => (
            <span key={it.label}>
              {i > 0 ? ' · ' : ''}
              <SymHtml text={it.label} /> {it.label === 'N' && it.value <= 0 ? 'sin contacto' : formatDecimal(it.value, 1)}
              {fig.forcesOutside.includes(it.label) ? ' (sin símbolo en el dibujo)' : ''}
            </span>
          ))}
        </li>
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
          {input.frontCover > 0 ? `, recubrimiento ${formatDecimal(input.frontCover, 2)} m` : ''}, <SymHtml text="D_p" /> ={' '}
          {formatDecimal(g.passiveDepth, 2)} m
        </li>
        {passive && (
          <li>
            <span className="fig-key fig-key-passive" aria-hidden="true" /> Pasivo en el frente, a <SymHtml text="D_p" /> desde la superficie
          </li>
        )}
      </ul>
      ) : null}
    </figure>
  );
}
