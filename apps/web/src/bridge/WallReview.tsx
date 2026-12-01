// Bloque «Revisión del muro» de la vista Resultados del talud creado desde un muro (MB-E27.4). Con el origen que el editor conserva en
// memoria y el informe del último cálculo (`reviewWall`) dice, en rojo y con «Bloquea», si la superficie crítica cruza el muro, o a qué
// distancia pasa bajo su pie; avisa si los anclajes no intervienen; y siempre recuerda lo que la revisión no es y lo validado.

import { useMemo } from 'react';
import type { AnalysisReport, Region } from '../engine/types';
import './bridge.css';
import {
  APART_TEXT,
  BLOCKED_TEXT,
  CHANGED_TEXT,
  NOT_A_DESIGN_TEXT,
  OUTSIDE_MASS_TEXT,
  reviewWall,
  underFootText,
  VALIDATION_TEXT,
} from './wallReview';
import type { WallOrigin } from './wallToSlope';

export function WallReviewBlock({ origin, regions, report }: { origin: WallOrigin; regions: readonly Region[]; report: AnalysisReport | null }) {
  const review = useMemo(() => reviewWall(origin, regions, report), [origin, regions, report]);
  if (review === null) return null;
  return (
    <section className="gs-card ua-card br-review" aria-labelledby="ea-wall-review-title" data-testid="wall-review" data-status={review.status}>
      <h2 id="ea-wall-review-title">Revisión del muro</h2>
      {review.status === 'changed' ? (
        <p className="br-review-line">{CHANGED_TEXT}</p>
      ) : (
        <>
          {review.status === 'blocked' ? (
            <p className="br-review-line br-review-block" data-testid="wall-review-status">
              <span className="gs-chip" data-tone="nok">
                Bloquea
              </span>{' '}
              {BLOCKED_TEXT}
            </p>
          ) : (
            <p className="br-review-line" data-testid="wall-review-status">
              {review.status === 'under' && review.depth !== null ? underFootText(review.depth) : APART_TEXT}
            </p>
          )}
          {review.outsideMass ? <p className="br-review-line">{OUTSIDE_MASS_TEXT}</p> : null}
          <p className="small muted br-review-line">{NOT_A_DESIGN_TEXT}</p>
          <p className="small muted br-review-line" data-testid="wall-review-validation">
            {VALIDATION_TEXT}
          </p>
        </>
      )}
    </section>
  );
}
