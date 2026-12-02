import type { MethodKind, MethodReport, ProbabilisticReport } from '../engine/types';
import type { ModelDoc } from '../editor/types';

/**
 * Sección «Revisión del muro» del informe de un talud creado desde un muro (MB-E31.2): el estado, el texto del bloque de Resultados (sin `_`:
 * `kh`, no k_h) y, si bloquea, «FS no válido» junto a cada método. La arma `bridge/wallReview.ts`; el informe solo la dibuja.
 */
export interface WallReviewSection {
  /** «Bloquea», «Sin bloqueo», «El talud cambió» o «Resultados desactualizados». */
  state: string;
  blocked: boolean;
  /** El estado, el sismo, la representación, las notas y las líneas de validación, en el orden del bloque. */
  paragraphs: string[];
  /** Con el resultado bloqueado: cada método con «FS no válido». Vacía si no bloquea. */
  methods: { name: string; fs: string }[];
}

export interface ReportInput {
  generatedAt: string;                       // ISO 8601
  engineName: string;                        // valor de `engine` del reporte: "ogs-core 0.1.0" o "mock"
  model: ModelDoc;
  modelSha256: string;                       // del texto .ogs.json guardado
  results: MethodReport[];                   // engine/types.ts
  warnings: { method: MethodKind; severity: 'nota' | 'aviso'; code: string; text: string }[];
  checks: { method: MethodKind; published: number; fos: number | null; ok: boolean }[];
  disclaimer: string;                        // texto aprobado por el coordinador
  /** Solo en un talud creado desde un muro (MB-E31.2): la sección «Revisión del muro», antes de los datos y los resultados. Sin ella, el informe es el de siempre. */
  wallReview?: WallReviewSection;
  /** Solo con `analysis.probabilistic` (v0.9): la salida probabilística del motor; agrega la sección «Análisis probabilístico». Sin ella, el informe es el de siempre. */
  probabilistic?: ProbabilisticReport;
}

/** Firma de `buildReportPdf` (la implementa W4 en `src/report/pdf.ts`). */
export type BuildReportPdf = (input: ReportInput) => Promise<Blob>;
