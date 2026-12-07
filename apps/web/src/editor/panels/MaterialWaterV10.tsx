// Panel de materiales de la v0.10 (briefs/10_CONTRATOS_AG.md F10.2, F10.3, F10.5, F10.10 y E20b §1; pista WEB-mat): la fuente de la presión de poros
// (un selector único: línea por defecto, línea `<id>`, seco, grilla `<id>` o ru), Hu, B̄, «su peso genera exceso» y la envolvente R del desembalse.
// Los usan la tarjeta de un material, el formulario de material nuevo y (en solo lectura) la tarjeta del material protegido del muro, con el patrón de
// `MaterialV08.tsx`: cada campo tiene su `<label>`, su ayuda enlazada con `aria-describedby` y su `data-path`; un control que no se puede usar queda
// deshabilitado con su motivo a la vista, de modo que la combinación inválida (F10.2.1, F10.3, E20b §1) no se puede armar desde aquí.
//
// Decisión (campo condicionado): la envolvente R se muestra siempre en un material Mohr-Coulomb, como la residual (que también se usa solo con un
// estado del análisis), y su casilla queda deshabilitada, con el motivo, mientras el análisis no tenga un desembalse de tres etapas o de 1970.

import { useId } from 'react';
import { useStoreSelector } from './useStoreSelector';
import type { MaterialModel } from '../../engine/types';
import type { EditorStore } from '../types';
import { LabeledField } from './Fields';
import { describedByIds } from './fieldA11y';
import type { MaterialForm, UnitLabels } from './forms';
import { Block, CheckField } from './MaterialV08';
import {
  V10_TEXT,
  bbarBlockedReason,
  bbarFillBlockedReason,
  drawdownBlockedReason,
  hasV10Fields,
  huBlockedReason,
  parsePressureSource,
  pressureSourceOf,
  pressureSourceOptions,
  setDrawdownOn,
  setPressureSource,
  waterV10Context,
  type WaterV10Context,
} from './waterV10Form';

/** El contexto de agua de v0.10 del modelo (ids de líneas y grillas, línea por defecto, método del desembalse), vivo con el almacén. */
export function useWaterV10(store: EditorStore): WaterV10Context {
  const water = useStoreSelector(store, (s) => s.doc.water);
  const rapid = useStoreSelector(store, (s) => s.doc.analysis.rapid_drawdown);
  return waterV10Context({ water, analysis: { methods: [], rapid_drawdown: rapid } });
}

export interface WaterV10BlocksProps {
  form: MaterialForm;
  setForm: (form: MaterialForm) => void;
  /** Prefijo de los nombres accesibles: «Material roca» o «Nuevo material». */
  scope: string;
  units: UnitLabels;
  errors: Readonly<Record<string, string>>;
  water: WaterV10Context;
  /** Confirma el formulario (lo escribe en el modelo si es válido). Sin él (material nuevo), solo se edita el borrador. */
  commit?: (form: MaterialForm) => void;
  /** Índice del material en el modelo, para los `data-path`. */
  index?: number;
  onReset?: () => void;
  onFocus?: () => void;
  /** Solo lectura (tarjeta del material protegido): lo que el material tiene, sin controles que cambien nada. */
  readOnly?: boolean;
  noteId?: string;
}

/** Lista desplegable de la fuente: sus opciones deshabilitadas llevan el motivo en el texto y en el `title` (como el selector de variables de Probabilidad). */
function SourceSelect({ scope, form, water, error, path, onChange, onReset, onFocus, disabled }: {
  scope: string;
  form: MaterialForm;
  water: WaterV10Context;
  error?: string;
  path?: string;
  onChange: (source: string) => void;
  onReset?: () => void;
  onFocus?: () => void;
  disabled?: boolean;
}) {
  const base = useId();
  const hintId = `${base}-hint`;
  const errorId = `${base}-err`;
  const options = pressureSourceOptions(form, water);
  const value = pressureSourceOf(form);
  const known = options.some((o) => o.value === value);
  return (
    <div className="field ep-field">
      <label htmlFor={base}>
        <span className="visually-hidden">{scope}: </span>
        {V10_TEXT.sourceLabel}
      </label>
      <span id={hintId} className="muted small">
        {V10_TEXT.sourceHint}
      </span>
      <select
        id={base}
        data-path={path}
        value={known ? value : 'default'}
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedByIds({ hintId, errorId }, { hint: true, error: Boolean(error) })}
        onChange={(e) => {
          if (!e.target.value.endsWith(':')) onChange(e.target.value);
        }}
        onFocus={onFocus}
        onKeyDown={onReset ? (e) => { if (e.key === 'Escape') onReset(); } : undefined}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled} title={o.reason}>
            {o.label}
            {o.reason && o.disabled ? ` (${o.reason.charAt(0).toLowerCase()}${o.reason.slice(1)})` : ''}
          </option>
        ))}
      </select>
      {error ? (
        <span id={errorId} className="ep-error">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Los cuatro grupos de la v0.10 de un material, según su modelo: la fuente de la presión (con `ru` si es la elegida), Hu y B̄ con «su peso genera
 * exceso», y la envolvente R del desembalse (solo Mohr-Coulomb).
 */
export function MaterialWaterV10Blocks({ form, setForm, scope, units, errors, water, commit, index, onReset, onFocus, readOnly = false, noteId }: WaterV10BlocksProps) {
  const base = useId();
  const huReasonId = `${base}-hu`;
  const bbarReasonId = `${base}-bbar`;
  const fillReasonId = `${base}-fill`;
  const fillHelpId = `${base}-fillhelp`;
  const drawReasonId = `${base}-draw`;
  const drawHelpId = `${base}-drawhelp`;
  const model: MaterialModel = form.model ?? 'mohr_coulomb';
  const basePath = index !== undefined ? `/materials/${index}` : undefined;
  const path = (suffix: string): string | undefined => (basePath ? `${basePath}/${suffix}` : undefined);
  const update = (next: MaterialForm): void => {
    setForm(next);
    commit?.(next);
  };
  const commitNow = (): void => commit?.(form);
  const sourceKind = parsePressureSource(pressureSourceOf(form)).kind;
  const drawdownOn = form.drawdownOn === true;

  // Un control sin uso queda deshabilitado, salvo que ya tenga un valor (un archivo lo trae): así se puede vaciar.
  const huReason = huBlockedReason(form, water);
  const huDisabled = huReason !== null && (form.hu ?? '').trim() === '';
  const bbarReason = bbarBlockedReason(form, water);
  const bbarDisabled = bbarReason !== null && (form.bbar ?? '').trim() === '';
  const fillReason = bbarFillBlockedReason(form, water);
  const fillOn = form.bbar_fill === true;
  const drawReason = drawdownBlockedReason(form, water);
  const drawBlocked = drawReason !== null && !drawdownOn;
  const sourceLocked = drawdownOn;

  const text = (name: 'hu' | 'bbar' | 'drawdown_c_r' | 'drawdown_phi_r', label: string, suffix: string, opts: { unit?: string; hint?: string; disabled?: boolean; reasonId?: string } = {}) => (
    <LabeledField
      key={name}
      label={label}
      scope={scope}
      unit={opts.unit}
      hint={opts.hint}
      value={form[name] ?? ''}
      path={path(suffix)}
      error={errors[name]}
      disabled={opts.disabled}
      readOnly={readOnly}
      noteId={readOnly ? noteId : opts.reasonId}
      onChange={(v) => setForm({ ...form, [name]: v })}
      onCommit={commitNow}
      onReset={onReset}
      onFocus={onFocus}
    />
  );

  return (
    <>
      <Block legend="Presión de poros" testId="pore-source-block">
        {readOnly ? (
          <LabeledField
            label={V10_TEXT.sourceLabel}
            scope={scope}
            mode="text"
            readOnly
            noteId={noteId}
            path={path('piezometric')}
            value={pressureSourceOptions(form, water).find((o) => o.value === pressureSourceOf(form))?.label ?? pressureSourceOf(form)}
            onChange={() => undefined}
          />
        ) : (
          <SourceSelect
            scope={scope}
            form={form}
            water={water}
            error={errors.pressureSource ?? errors.piezometric}
            path={path('piezometric')}
            disabled={sourceLocked && sourceKind === 'default'}
            onChange={(source) => update(setPressureSource(form, source))}
            onReset={onReset}
            onFocus={onFocus}
          />
        )}
        {sourceLocked && !readOnly ? (
          <p className="ep-note small" data-testid="source-locked">
            {V10_TEXT.drawdownOnlyDefault}.
          </p>
        ) : null}
      </Block>

      <Block legend="Hu y B̄" testId="hu-bbar-block">
        <div className="ep-grid">
          {text('hu', V10_TEXT.huLabel, 'hu', { hint: huReason !== null && huDisabled ? huReason : V10_TEXT.huHint, disabled: huDisabled, reasonId: huReason !== null && huDisabled ? huReasonId : undefined })}
          {text('bbar', V10_TEXT.bbarLabel, 'bbar', { hint: bbarReason !== null && bbarDisabled ? bbarReason : V10_TEXT.bbarHint, disabled: bbarDisabled, reasonId: bbarReason !== null && bbarDisabled ? bbarReasonId : undefined })}
        </div>
        {readOnly && !fillOn ? null : (
          <>
            <CheckField
              label={V10_TEXT.fillLabel}
              scope={scope}
              checked={fillOn}
              disabled={readOnly || (fillReason !== null && !fillOn)}
              path={path('bbar_fill')}
              describedBy={fillReason !== null && !fillOn ? `${fillHelpId} ${fillReasonId}` : fillHelpId}
              onChange={(on) => {
                const { bbar_fill: _drop, ...rest } = form;
                void _drop;
                update(on ? { ...form, bbar_fill: true } : (rest as MaterialForm));
              }}
              onReset={onReset}
            />
            <p id={fillHelpId} className="muted small ep-block-note">
              {V10_TEXT.fillHelp}
            </p>
            {fillReason !== null && !fillOn && !readOnly ? (
              <p id={fillReasonId} className="ep-note small" data-testid="fill-blocked">
                {fillReason}.
              </p>
            ) : null}
          </>
        )}
        {huReason !== null && huDisabled && !readOnly ? (
          <p id={huReasonId} className="ep-note small" data-testid="hu-blocked">
            {huReason}.
          </p>
        ) : null}
        {bbarReason !== null && bbarDisabled && !readOnly ? (
          <p id={bbarReasonId} className="ep-note small" data-testid="bbar-blocked">
            {bbarReason}.
          </p>
        ) : null}
      </Block>

      {model === 'mohr_coulomb' && (!readOnly || drawdownOn) ? (
        <Block legend={V10_TEXT.drawdownTitle} testId="drawdown-block">
          {readOnly ? null : (
            <CheckField
              label={V10_TEXT.drawdownLabel}
              scope={scope}
              checked={drawdownOn}
              disabled={drawBlocked}
              path={path('drawdown')}
              describedBy={drawBlocked ? `${drawHelpId} ${drawReasonId}` : drawHelpId}
              onChange={(on) => update(setDrawdownOn(form, on))}
              onReset={onReset}
            />
          )}
          <p id={drawHelpId} className="muted small ep-block-note">
            {V10_TEXT.drawdownHelp}
          </p>
          {drawBlocked && !readOnly ? (
            <p id={drawReasonId} className="ep-note small" data-testid="drawdown-blocked">
              {drawReason}.
            </p>
          ) : null}
          {errors.drawdown ? <p className="ep-error">{errors.drawdown}</p> : null}
          {drawdownOn ? (
            <div className="ep-grid">
              {text('drawdown_c_r', V10_TEXT.drawdownCr, 'drawdown/c_r', { unit: units.stress })}
              {text('drawdown_phi_r', V10_TEXT.drawdownPhi, 'drawdown/phi_r', { unit: '°' })}
            </div>
          ) : null}
        </Block>
      ) : null}
    </>
  );
}

/** ¿Hay algo de la v0.10 que mostrar en la tarjeta de solo lectura? (Un material protegido normalmente no trae nada.) */
export { hasV10Fields };
