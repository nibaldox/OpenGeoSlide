// Bloque «Revisión del muro» de la vista Resultados del talud creado desde un muro (MB-E27.4, MB-E31). Con el estado que `reviewWall` calculó
// dice, en rojo y con «Bloquea», si la superficie crítica cruza el muro, o a qué distancia pasa bajo su pie; el sismo y la representación
// que usó el puente; avisa si los anclajes no intervienen; ofrece buscar también superficies no circulares; y siempre recuerda lo que la
// revisión no es y lo validado. Con el resultado desactualizado solo dice que hay que calcular; con el origen descartado, que el talud cambió.

import './bridge.css';
import { symbolNodes } from './symbols';
import { NON_CIRCULAR_BUTTON, REVIEW_TITLE, type ReviewText, type WallReviewResult } from './wallReview';

export function WallReviewBlock({
  review,
  text,
  onSearchNonCircular,
}: {
  review: WallReviewResult;
  text: ReviewText;
  /** Activa la búsqueda no circular en el mismo modelo y recalcula (MB-E31.5); sin ella, el botón no se ofrece. */
  onSearchNonCircular?: (() => void) | undefined;
}) {
  const line = (s: string, key: string, className = 'br-review-line') => (
    <p key={key} className={className}>
      {symbolNodes(s)}
    </p>
  );
  return (
    <section className="gs-card ua-card br-review" aria-labelledby="ea-wall-review-title" data-testid="wall-review" data-status={review.status}>
      <h2 id="ea-wall-review-title">{REVIEW_TITLE}</h2>
      {review.status === 'changed' || review.status === 'stale' ? (
        <p className="br-review-line" data-testid="wall-review-status">
          {text.status}
        </p>
      ) : (
        <>
          {text.blocked ? (
            <p className="br-review-line br-review-block" data-testid="wall-review-status">
              <span className="gs-chip" data-tone="nok">
                Bloquea
              </span>{' '}
              {text.status}
            </p>
          ) : (
            <p className="br-review-line" data-testid="wall-review-status">
              {text.status}
            </p>
          )}
          {text.details.map((d, i) => line(d, `d${i}`))}
          {text.search ? line(text.search, 'search', 'br-review-line') : null}
          {text.searchNote ? line(text.searchNote, 'search-note', 'br-review-line') : null}
          {onSearchNonCircular ? (
            <p className="br-review-line">
              <button type="button" className="gs-btn" data-testid="wall-review-noncircular" onClick={onSearchNonCircular}>
                {NON_CIRCULAR_BUTTON}
              </button>
            </p>
          ) : null}
          {text.notes.map((n, i) => line(n, `n${i}`, 'small muted br-review-line'))}
          <div data-testid="wall-review-validation">
            {text.validation.map((v, i) => line(v, `v${i}`, 'small muted br-review-line'))}
          </div>
        </>
      )}
    </section>
  );
}
