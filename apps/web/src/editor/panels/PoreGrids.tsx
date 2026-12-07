import { useEffect, useState, type ChangeEvent } from 'react';
import type { PoreGrid, PoreGridInterpolation, PoreGridOutside, PoreGridPoint, PoreGridQuantity } from '../../engine/types';
import { isImperialUnits } from '../state/units';
import {
  checkPoreGridPoints,
  freshId,
  gridFromParts,
  parsePoreGridCsvBytes,
  poreGridIdError,
  poreGridRemoveBlock,
  PORE_GRID_INTERPOLATIONS,
  PORE_GRID_OUTSIDES,
  PORE_GRID_QUANTITIES,
  QUANTITY_LABEL,
  TIN_NO_EXTRAPOLATE_TEXT,
  type CsvParse,
} from '../state/waterNamed';
import type { EditorStore, ModelDoc } from '../types';
import { LabeledField, TextInput } from './Fields';
import { DEFAULT_WATER_UNIT_WEIGHT_IMPERIAL, formatNumber, parseNumber, setPendingDraft, unitLabels, waterUnitWeightCommand } from './forms';
import { useDraft, useStoreSelector } from './useStoreSelector';

const NO_GRIDS: readonly PoreGrid[] = [];
/** Hasta cuántos puntos de una grilla se editan uno a uno en el panel; con más, se reemplazan desde un CSV. */
export const MAX_EDITABLE_ROWS = 50;

const OUTSIDE_LABEL: Record<PoreGridOutside, string> = { error: 'error (la superficie es inválida)', extrapolate: 'extrapolate (solo con tps)' };
const upperFirst = (t: string): string => `${t.charAt(0).toUpperCase()}${t.slice(1)}.`;
/** Lee y analiza el CSV de una grilla desde los bytes del archivo (UTF-8 estricto, como la CLI y el wheel); un fallo del navegador es un error del archivo. */
async function parseCsvFile(f: File): Promise<CsvParse> {
  try {
    return parsePoreGridCsvBytes(new Uint8Array(await f.arrayBuffer()));
  } catch (err) {
    return { ok: false, errors: [`No se pudo leer «${f.name}»: ${err instanceof Error ? err.message : String(err)}`] };
  }
}
const pointsWord = (n: number): string => `${n} ${n === 1 ? 'punto' : 'puntos'}`;

/** Los errores de un CSV ya leído para una grilla `id` con esa configuración: los del archivo y, si se leyó bien, los de F10.4. */
export function csvProblems(id: string, parsed: CsvParse, interpolation: PoreGridInterpolation, outside: PoreGridOutside): string[] {
  if (!parsed.ok) return parsed.errors;
  return checkPoreGridPoints(id, parsed.points, interpolation, outside).errors.map(upperFirst);
}

/** γw para un modelo imperial sin γw cuando la grilla lo necesita (alturas): se fija en el mismo paso, como la línea por defecto. */
function needsGammaW(doc: ModelDoc, quantity: PoreGridQuantity): boolean {
  return quantity !== 'pore_pressure' && isImperialUnits(doc.units) && (doc.water?.unit_weight === undefined || doc.water?.unit_weight === null);
}

function QuantitySelect({ label, value, onChange, path }: { label: string; value: PoreGridQuantity; onChange: (v: PoreGridQuantity) => void; path?: string }) {
  return (
    <label className="field ep-field">
      <span>Cantidad</span>
      <select aria-label={label} data-path={path} value={value} onChange={(e) => onChange(e.target.value as PoreGridQuantity)}>
        {PORE_GRID_QUANTITIES.map((q) => (
          <option key={q} value={q}>
            {q} · {QUANTITY_LABEL[q]}
          </option>
        ))}
      </select>
    </label>
  );
}

function InterpolationSelect({ label, value, onChange, path }: { label: string; value: PoreGridInterpolation; onChange: (v: PoreGridInterpolation) => void; path?: string }) {
  return (
    <label className="field ep-field">
      <span>Interpolación</span>
      <select aria-label={label} data-path={path} value={value} onChange={(e) => onChange(e.target.value as PoreGridInterpolation)}>
        {PORE_GRID_INTERPOLATIONS.map((v) => (
          <option key={v} value={v}>
            {v === 'tin' ? 'tin · triangulación de Delaunay' : 'tps · thin plate spline (hasta 2000 puntos)'}
          </option>
        ))}
      </select>
    </label>
  );
}

function OutsideSelect({ label, value, interpolation, onChange, path }: { label: string; value: PoreGridOutside; interpolation: PoreGridInterpolation; onChange: (v: PoreGridOutside) => void; path?: string }) {
  return (
    <label className="field ep-field">
      <span>Fuera de la envolvente de los puntos</span>
      <select aria-label={label} data-path={path} value={value} onChange={(e) => onChange(e.target.value as PoreGridOutside)}>
        {PORE_GRID_OUTSIDES.map((v) => (
          <option key={v} value={v} disabled={v === 'extrapolate' && interpolation === 'tin'}>
            {OUTSIDE_LABEL[v]}
          </option>
        ))}
      </select>
      {interpolation === 'tin' ? <span className="muted small">«extrapolate» solo con tps. {TIN_NO_EXTRAPOLATE_TEXT}.</span> : null}
    </label>
  );
}

/**
 * Grillas de presiones (v0.10, F10.4): importar un CSV `x,y,v`, elegir la cantidad, la interpolación (`tin` preseleccionada) y la política fuera
 * de la envolvente, y editarla o borrarla. Los puntos se dibujan como marcas en el lienzo. Las reglas y los textos son los de F10.4 (los del motor).
 */
export function PoreGridsSection({ store }: { store: EditorStore }) {
  const grids = useStoreSelector(store, (s) => s.doc.water?.pore_grids) ?? NO_GRIDS;
  const doc = useStoreSelector(store, (s) => s.doc);
  const ids = grids.map((g) => g.id);

  // Formulario de importación (no es un borrador del documento).
  const [file, setFile] = useState<{ name: string; parsed: CsvParse } | null>(null);
  const [idText, setIdText] = useState<string | null>(null);
  const [quantity, setQuantity] = useState<PoreGridQuantity>('total_head');
  const [interpolation, setInterpolation] = useState<PoreGridInterpolation>('tin');
  const [outside, setOutside] = useState<PoreGridOutside>('error');

  const id = idText ?? (file ? freshId('malla', ids) : '');
  const idError = file || idText !== null ? poreGridIdError(id, ids) : null;
  const problems = file ? csvProblems(id, file.parsed, interpolation, outside) : [];
  const canImport = file !== null && file.parsed.ok && idError === null && problems.length === 0;
  const u = unitLabels(doc.units);

  const onFile = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setFile({ name: f.name, parsed: await parseCsvFile(f) });
  };

  const importGrid = (): void => {
    if (!canImport || !file || !file.parsed.ok) return;
    const grid = gridFromParts(id, quantity, file.parsed.points, interpolation, outside);
    store.beginGesture('Importar grilla de presiones');
    try {
      store.dispatch({ type: 'water/poreGrid/upsert', index: null, grid });
      if (needsGammaW(store.getState().doc, quantity)) store.dispatch(waterUnitWeightCommand(DEFAULT_WATER_UNIT_WEIGHT_IMPERIAL));
      store.dispatch({ type: 'ui/select', selection: { kind: 'pore_grid', id } });
    } finally {
      store.endGesture();
    }
    setFile(null);
    setIdText(null);
    setQuantity('total_head');
    setInterpolation('tin');
    setOutside('error');
  };

  return (
    <>
      <h3>Grillas de presiones</h3>
      <p className="muted small">
        Presiones medidas o calculadas en puntos <code>x,y,v</code>. Un material puede usar una grilla como fuente de presión (en el panel de materiales). Los puntos se
        dibujan como marcas en el lienzo.
      </p>
      {grids.length === 0 ? <p className="muted">Sin grillas de presiones.</p> : null}
      {grids.map((grid, index) => (
        <PoreGridCard key={index} store={store} index={index} grid={grid} others={ids.filter((_, i) => i !== index)} doc={doc} />
      ))}

      <fieldset className="ep-card ep-grid-import">
        <legend>Importar grilla desde CSV</legend>
        <p className="muted small">
          Un archivo con tres columnas <code>x,y,v</code> separadas por coma, punto y coma o tabulación (la coma decimal solo con punto y coma o tabulación) y,
          opcionalmente, una primera fila de encabezado <code>x,y,v</code>; las líneas que empiezan con <code>#</code> se ignoran y el archivo no pasa de 2 MB. Mínimo 3
          puntos no colineales, finitos y sin dos con el mismo (x, y). La coordenada x e y están en {u.length}.
        </p>
        <label className="field ep-field">
          <span>Archivo CSV</span>
          <input type="file" accept=".csv,text/csv,text/plain" aria-label="Archivo CSV de la grilla (x,y,v)" onChange={(e) => onFile(e)} />
        </label>
        {file ? (
          <p className="small" data-testid="grid-import-summary">
            {file.name}: {file.parsed.ok ? `${pointsWord(file.parsed.points.length)}${file.parsed.header ? ' (se omitió el encabezado)' : ''}` : 'no se pudo leer'}
          </p>
        ) : null}
        <div className="field ep-field">
          <label htmlFor="pore-grid-new-id">Id de la grilla</label>
          <TextInput
            id="pore-grid-new-id"
            mode="text"
            value={id}
            ariaLabel="Id de la grilla nueva"
            path="/water/pore_grids/new/id"
            invalid={idError !== null}
            onChange={setIdText}
            onReset={() => setIdText(null)}
          />
          {idError ? (
            <span className="ep-error" role="alert">
              {idError}
            </span>
          ) : null}
        </div>
        <QuantitySelect label="Cantidad de la grilla nueva" value={quantity} onChange={setQuantity} />
        <InterpolationSelect
          label="Interpolación de la grilla nueva"
          value={interpolation}
          onChange={(v) => {
            setInterpolation(v);
            if (v === 'tin' && outside === 'extrapolate') setOutside('error');
          }}
        />
        <OutsideSelect label="Fuera de la envolvente de la grilla nueva" value={outside} interpolation={interpolation} onChange={setOutside} />
        {problems.length > 0 ? (
          <div className="ep-error-list" role="alert">
            <ul>
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="ep-actions">
          <button type="button" disabled={!canImport} onClick={importGrid}>
            Importar grilla
          </button>
        </div>
      </fieldset>
    </>
  );
}

interface GridRow {
  x: string;
  y: string;
  v: string;
}
const rowsOf = (g: PoreGrid): GridRow[] => g.points.map(([x, y, v]) => ({ x: formatNumber(x), y: formatNumber(y), v: formatNumber(v) }));

/** Tabla → puntos; `null` con los errores por celda (`<fila>.<x|y|v>`) si alguna celda no es un número. */
function pointsOfRows(rows: readonly GridRow[]): { points: PoreGridPoint[] } | { errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const points: PoreGridPoint[] = [];
  rows.forEach((row, i) => {
    const vals = (['x', 'y', 'v'] as const).map((k) => {
      const p = parseNumber(row[k]);
      if (p.kind !== 'ok') errors[`${i}.${k}`] = `Grilla, punto ${i + 1}, ${k}: escriba un número (admite coma o punto decimal)`;
      return p.kind === 'ok' ? p.value : 0;
    });
    points.push([vals[0]!, vals[1]!, vals[2]!]);
  });
  return Object.keys(errors).length > 0 ? { errors } : { points };
}

function PoreGridCard({ store, index, grid, others, doc }: { store: EditorStore; index: number; grid: PoreGrid; others: string[]; doc: ModelDoc }) {
  const u = unitLabels(doc.units);
  const base = `/water/pore_grids/${index}`;
  const label = `«${grid.id}»`;
  const outside: PoreGridOutside = grid.outside ?? 'error';
  const upsert = (next: PoreGrid): void => store.dispatch({ type: 'water/poreGrid/upsert', index, grid: next });

  const [idText, setIdText, resetId] = useDraft(() => grid.id, [grid.id]);
  const idError = idText === grid.id ? null : poreGridIdError(idText, others);
  const idPending = idText !== grid.id && idError !== null;
  const [rows, setRows, resetRows] = useDraft(() => rowsOf(grid), [grid.points]);
  const editable = grid.points.length <= MAX_EDITABLE_ROWS;
  const cells = editable ? pointsOfRows(rows) : { points: grid.points };
  const cellErrors = 'errors' in cells ? cells.errors : {};
  // Las reglas de F10.4 sobre la tabla editada: sin aplicarse mientras no se cumplan.
  const ruleErrors = 'points' in cells && editable ? checkPoreGridPoints(grid.id, cells.points, grid.interpolation, grid.outside).errors : [];
  const rowsPending = editable && JSON.stringify(rows) !== JSON.stringify(rowsOf(grid)) && (Object.keys(cellErrors).length > 0 || ruleErrors.length > 0);
  useEffect(() => {
    setPendingDraft(store, `water:grid:${index}:id`, idPending ? `Grilla ${index + 1}: id` : null);
    return () => setPendingDraft(store, `water:grid:${index}:id`, null);
  }, [store, index, idPending]);
  useEffect(() => {
    setPendingDraft(store, `water:grid:${index}:rows`, rowsPending ? `Grilla ${index + 1}: puntos` : null);
    return () => setPendingDraft(store, `water:grid:${index}:rows`, null);
  }, [store, index, rowsPending]);

  const commitId = (): void => {
    if (idText !== grid.id && idError === null) upsert({ ...grid, id: idText });
  };
  const commitRows = (): void => {
    if (!editable || !('points' in cells) || ruleErrors.length > 0) return;
    const same = cells.points.length === grid.points.length && cells.points.every((p, i) => p.every((v, k) => v === grid.points[i]![k]));
    if (!same) upsert({ ...grid, points: cells.points });
  };

  const [replaceProblems, setReplaceProblems] = useState<string[]>([]);
  const onReplace = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    const parsed = await parseCsvFile(f);
    const problems = csvProblems(grid.id, parsed, grid.interpolation, outside);
    setReplaceProblems(problems);
    if (problems.length === 0 && parsed.ok) upsert({ ...grid, points: parsed.points });
  };

  const setInterpolation = (v: PoreGridInterpolation): void => {
    // `tin` no extrapola (F10.4): volver a tin quita `extrapolate` en el mismo paso.
    const next: PoreGrid = { ...grid, interpolation: v };
    if (v === 'tin' && next.outside === 'extrapolate') delete next.outside;
    upsert(next);
  };
  const setOutside = (v: PoreGridOutside): void => {
    const next: PoreGrid = { ...grid };
    if (v === 'error') delete next.outside;
    else next.outside = v;
    upsert(next);
  };
  const setQuantity = (v: PoreGridQuantity): void => {
    store.beginGesture('Cambiar la cantidad de la grilla');
    try {
      upsert({ ...grid, quantity: v });
      if (needsGammaW(store.getState().doc, v)) store.dispatch(waterUnitWeightCommand(DEFAULT_WATER_UNIT_WEIGHT_IMPERIAL));
    } finally {
      store.endGesture();
    }
  };

  const block = poreGridRemoveBlock(doc, grid.id);
  const vUnit = grid.quantity === 'pore_pressure' ? u.stress : u.length;
  const removePoint = (i: number): void => upsert({ ...grid, points: grid.points.filter((_, j) => j !== i) });

  return (
    <fieldset className="ep-card ep-pore-grid" data-pore-grid={grid.id}>
      <legend>Grilla {index + 1}</legend>
      <LabeledField
        label="Id"
        scope={`Grilla ${index + 1}`}
        mode="text"
        value={idText}
        path={`${base}/id`}
        error={idError ?? undefined}
        onChange={setIdText}
        onCommit={commitId}
        onReset={resetId}
      />
      <QuantitySelect label={`Cantidad de la grilla ${label}`} path={`${base}/quantity`} value={grid.quantity} onChange={setQuantity} />
      <InterpolationSelect label={`Interpolación de la grilla ${label}`} path={`${base}/interpolation`} value={grid.interpolation} onChange={setInterpolation} />
      <OutsideSelect label={`Fuera de la envolvente de la grilla ${label}`} path={`${base}/outside`} value={outside} interpolation={grid.interpolation} onChange={setOutside} />
      <p className="small" data-testid="grid-summary">
        {pointsWord(grid.points.length)}
      </p>
      {editable ? (
        <div className="ep-table-wrap" role="region" aria-label={`Puntos de la grilla ${label}`} tabIndex={0}>
          <table className="ep-table">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">x ({u.length})</th>
                <th scope="col">y ({u.length})</th>
                <th scope="col">v ({vUnit})</th>
                <th scope="col">
                  <span className="visually-hidden">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  {(['x', 'y', 'v'] as const).map((k) => (
                    <td key={k}>
                      <TextInput
                        value={row[k]}
                        ariaLabel={`Grilla ${label}, punto ${i + 1}: ${k}`}
                        path={`${base}/points/${i}/${k}`}
                        invalid={`${i}.${k}` in cellErrors}
                        onChange={(v) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)))}
                        onCommit={commitRows}
                        onReset={resetRows}
                        onFocus={() => store.dispatch({ type: 'ui/select', selection: { kind: 'pore_grid', id: grid.id } })}
                      />
                    </td>
                  ))}
                  <td>
                    <button
                      type="button"
                      disabled={grid.points.length <= 3 || rowsPending}
                      title={rowsPending ? 'Hay valores sin aplicar: corríjalos o pulse Esc' : grid.points.length <= 3 ? 'Mínimo 3 puntos' : 'Quitar punto'}
                      aria-label={`Quitar el punto ${i + 1} de la grilla ${label}`}
                      onClick={() => removePoint(i)}
                    >
                      Quitar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted small">La grilla tiene más de {MAX_EDITABLE_ROWS} puntos: para cambiarlos, reemplácelos desde un CSV.</p>
      )}
      {editable && (Object.keys(cellErrors).length > 0 || ruleErrors.length > 0) ? (
        <div className="ep-error-list" role="alert">
          <ul>
            {[...new Set([...Object.values(cellErrors), ...ruleErrors.map(upperFirst)])].map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <label className="field ep-field">
        <span>Reemplazar los puntos desde un CSV</span>
        <input type="file" accept=".csv,text/csv,text/plain" aria-label={`Reemplazar los puntos de la grilla ${label} desde un CSV`} onChange={(e) => onReplace(e)} />
      </label>
      {replaceProblems.length > 0 ? (
        <div className="ep-error-list" role="alert">
          <ul>
            {replaceProblems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <div className="ep-actions">
        <button type="button" aria-label={`Mostrar la grilla ${label} en el lienzo`} onClick={() => store.dispatch({ type: 'ui/select', selection: { kind: 'pore_grid', id: grid.id } })}>
          Mostrar en el lienzo
        </button>
        <button type="button" disabled={block !== null} title={block ?? 'Borrar la grilla'} aria-label={`Borrar la grilla ${label}`} onClick={() => store.dispatch({ type: 'water/poreGrid/remove', id: grid.id })}>
          Borrar
        </button>
      </div>
    </fieldset>
  );
}
