// Coordinador (E20b): ejecuta la fuente de cSlope 0f07e7a (WASM versionado del checkout, el oráculo de M2) sobre la
// definición de desembalse que escribe coord_probe_rd.py. Uso: ORACLE_SRC=<checkout> node coord_probe_rd_wasm.mjs <def.json>
import { readFileSync } from "node:fs";
import { join } from "node:path";
const SRC = process.env.ORACLE_SRC;
if (!SRC) { console.error("falta ORACLE_SRC (checkout de cSlope en 0f07e7a)"); process.exit(2); }
const DIR = join(SRC, "packages/engine/src/wasm/");
const glue = await import(DIR + "cslope_wasm.js");
glue.initSync({ module: readFileSync(DIR + "cslope_wasm_bg.wasm") });
const def = glue.to_canonical_slope_definition(JSON.parse(readFileSync(process.argv[2], "utf8")), undefined);
const runs = [["Bishop", 12, {}], ["Bishop", 40, {}], ["Bishop", 100, {}],
              ["Morgenstern-Price", 40, { intersliceFunction: "constant" }],
              ["Morgenstern-Price", 100, { intersliceFunction: "constant" }]];
for (const [method, slices, extra] of runs) {
  const options = { method, slices, searchMethod: "circular", compositeSurfaces: false, tolerance: 1e-5,
                    maxIterations: 500, iterations: 1000, refinedIterations: 500, ...extra };
  const r = glue.run_analysis(def, options, null);
  console.log(`${method} n=${slices}: ${r.minFOS.toFixed(5)}`);
}
