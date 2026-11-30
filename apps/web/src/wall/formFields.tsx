// Piezas del formulario de muros que comparten la Parte 1 (WallForm.tsx) y la Parte 2 (WallForm02.tsx), MB-WD. Solo
// pintan: cada campo recibe su ruta del contrato, lee su valor del documento y sale por `ctx.onSet(ruta, valor)`. La
// lógica (rutas, omisiones, validación) vive en form.ts y form02.ts.

import { useEffect, useState, type ReactNode } from 'react';
import { getAt, issuesAt, type Doc, type Issue } from './form';
import { Sub } from './labels';
import { plainSub } from './plainSub';

export interface FormContext {
  doc: Doc;
  issues: Issue[];
  onSet: (path: string, value: unknown) => void;
  /** Avisa de un borrador inválido (texto, o null cuando ya es válido o el campo sale). MB-E16 punto 8. */
  onDraft?: (key: string, label: string, text: string | null) => void;
}

/**
 * Anuncia a la página el borrador inválido de un campo mientras lo haya (`text` no null), y lo retira al cambiar o al
 * desmontar el campo: no queda un bloqueo sin campo que corregir.
 */
export function useDraftReport(ctx: FormContext, key: string, label: string, text: string | null): void {
  const report = ctx.onDraft;
  useEffect(() => {
    report?.(key, label, text);
    return () => report?.(key, label, null);
  }, [report, key, label, text]);
}

/** Identificador del DOM para una ruta del contrato. */
export function fieldId(path: string): string {
  return `wf-${path.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
}

/** Número con coma decimal (`2,5`); el punto también vale al escribir. `null` si no es un número. */
export function parseDecimal(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (normalized === '') return null;
  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

export function showDecimal(value: unknown): string {
  // 12 cifras significativas: 17.265600000000003 (el JSON de Kramer) se muestra como 17,2656.
  return typeof value === 'number' && Number.isFinite(value) ? String(Number(value.toPrecision(12))).replace('.', ',') : '';
}

function errorsFor(ctx: FormContext, path: string, required: boolean, value: unknown): string[] {
  const messages = issuesAt(ctx.issues, path).map((issue) => issue.message);
  if (required && value === undefined) messages.unshift('obligatorio');
  return messages;
}

interface FieldShellProps {
  ctx: FormContext;
  path: string;
  label: string;
  unit?: string;
  hint?: string;
  required?: boolean;
  value: unknown;
  children: ReactNode;
}

function FieldShell({ ctx, path, label, unit, hint, required, value, children }: FieldShellProps) {
  const id = fieldId(path);
  const errors = errorsFor(ctx, path, required === true, value);
  return (
    <div className="wall-field">
      <label htmlFor={id}>
        <Sub text={label} />
        {unit ? <span className="wall-unit"> ({unit})</span> : null}
      </label>
      {children}
      {hint ? <p className="wall-meta">
        <Sub text={hint} />
      </p> : null}
      {errors.map((message, i) => (
        <p key={i} className="wall-issue" id={`${id}-error-${i}`}>
          <Sub text={message} />
        </p>
      ))}
    </div>
  );
}

interface NumberFieldProps {
  ctx: FormContext;
  path: string;
  label: string;
  unit?: string;
  hint?: string;
  required?: boolean;
  integer?: boolean;
}

/** Campo numérico con borrador: escribir «2,» o «-» no pierde lo que lleva escrito; solo los números válidos llegan al documento. */
export function NumberField({ ctx, path, label, unit, hint, required, integer }: NumberFieldProps) {
  const value = getAt(ctx.doc, path);
  const [draft, setDraft] = useState(showDecimal(value));
  useEffect(() => {
    setDraft((current) => (parseDecimal(current) === value ? current : showDecimal(value)));
  }, [value]);
  // Un texto escrito que no es número (y no está vacío) es un borrador inválido: lo avisa la página (MB-E16 punto 8).
  const invalid = draft.trim() !== '' && parseDecimal(draft) === null ? draft : null;
  useDraftReport(ctx, path, label, invalid);
  const id = fieldId(path);
  const errors = issuesAt(ctx.issues, path).length > 0 || (required && value === undefined);
  return (
    <FieldShell ctx={ctx} path={path} label={label} unit={unit} hint={hint} required={required} value={value}>
      <input
        id={id}
        className="wall-input"
        type="text"
        inputMode={integer ? 'numeric' : 'decimal'}
        autoComplete="off"
        spellCheck={false}
        value={draft}
        aria-invalid={errors || undefined}
        aria-describedby={errors ? `${id}-error-0` : undefined}
        onChange={(event) => {
          const text = event.target.value;
          setDraft(text);
          if (text.trim() === '') {
            ctx.onSet(path, undefined);
            return;
          }
          const number = parseDecimal(text);
          if (number !== null) ctx.onSet(path, integer ? Math.trunc(number) : number);
        }}
      />
    </FieldShell>
  );
}

interface TextFieldProps {
  ctx: FormContext;
  path: string;
  label: string;
  hint?: string;
  required?: boolean;
}

export function TextField({ ctx, path, label, hint, required }: TextFieldProps) {
  const value = getAt(ctx.doc, path);
  return (
    <FieldShell ctx={ctx} path={path} label={label} hint={hint} required={required} value={value}>
      <input
        id={fieldId(path)}
        className="wall-input"
        type="text"
        value={typeof value === 'string' ? value : ''}
        onChange={(event) => ctx.onSet(path, event.target.value === '' && !required ? undefined : event.target.value)}
      />
    </FieldShell>
  );
}

export interface Option {
  value: string;
  label: string;
}

export function SelectField({
  ctx,
  path,
  label,
  options,
  hint,
  fallback,
  onPick,
}: {
  ctx: FormContext;
  path: string;
  label: string;
  options: Option[];
  hint?: string;
  fallback?: string;
  onPick?: (value: string) => void;
}) {
  const value = getAt(ctx.doc, path);
  const current = typeof value === 'string' ? value : (fallback ?? '');
  const known = options.some((o) => o.value === current);
  return (
    <FieldShell ctx={ctx} path={path} label={label} hint={hint} value={value}>
      <select
        id={fieldId(path)}
        className="wall-input"
        value={current}
        onChange={(event) => (onPick ? onPick(event.target.value) : ctx.onSet(path, event.target.value))}
      >
        {known ? null : (
          <option value={current} disabled>
            {current === '' ? 'Sin valor' : `${current} (no admitido)`}
          </option>
        )}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {plainSub(option.label)}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}

export function Section({ id, title, children, note }: { id: string; title: string; children: ReactNode; note?: string }) {
  return (
    <section className="wall-section" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {note ? <p className="wall-meta">{note}</p> : null}
      <div className="wall-grid">{children}</div>
    </section>
  );
}
