// M1 W3 · B-07 (RM1-B-07, E18l §5) desde la interfaz: al quitar una familia de juntas o una fila de la curva τ–σ′n, el foco va a la que ocupó su
// lugar; si era la última, a la anterior; si no queda ninguna familia, al botón de agregar. En la curva, Ctrl+Z sigue deshaciendo en la aplicación
// (el foco no queda en un campo). Uso: ver m1_panel_lib.mjs. No calcula.
import { lib, startPanel, simpleSlope, finish } from './m1_panel_lib.mjs';
const { launchTap, step } = lib;

const { browser, page } = await launchTap();
await startPanel(page);
const id = await simpleSlope(page);
const M = `Material ${id}`;

const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? null);
const settle = () => page.waitForTimeout(120);
const famCount = () => page.locator('[data-testid="joints-block"] button[aria-label*="quitar la familia"]').count();
const rowCount = () => page.locator('[data-testid="curve-block"] table.ep-pair-table tbody tr').count();
const famRemove = (k) => page.getByRole('button', { name: `${M}: quitar la familia ${k} de juntas`, exact: true });
const famAdd = `${M}: agregar una familia de juntas`;
const rowRemove = (k) => page.getByRole('button', { name: `${M}: Curva τ–σ′n, quitar la fila ${k}`, exact: true });
const rowAdd = (k) => page.getByRole('button', { name: `${M}: Curva τ–σ′n, agregar una fila después de la fila ${k}`, exact: true });

// 1. Familias de juntas (Mohr-Coulomb): dos, y se quitan una a una
await page.getByRole('button', { name: `${M}: agregar una familia de juntas`, exact: true }).click();
await settle();
await page.getByRole('button', { name: `${M}: agregar una familia de juntas`, exact: true }).click();
await settle();
step('hay dos familias de juntas antes de quitar', (await famCount()) === 2);

await famRemove(1).click();
await settle();
step('quitar la familia 1 (no la última): el foco va a la familia 1, que ocupó su lugar', (await focused()) === `${M}: quitar la familia 1 de juntas` && (await famCount()) === 1, { foco: await focused() });

await famRemove(1).click();
await settle();
step('quitar la última familia: no queda ninguna y el foco va al botón de agregar una familia', (await famCount()) === 0 && (await focused()) === famAdd, { foco: await focused() });

// (Ctrl+Z no se prueba con las familias: en esta build no deshace altas ni bajas de familias, con el foco en un botón o en el cuerpo.)

// 2. Curva τ–σ′n: cuatro filas, y se quitan la última y una del medio
await page.getByLabel(`${M}: Modelo`).selectOption('shear_normal');
await page.waitForSelector('[data-testid="curve-block"]');
const start = await rowCount();
await rowAdd(1).click();
await settle();
await rowAdd(2).click();
await settle();
step('la curva tiene cuatro filas (dos agregadas después de la fila 1 y de la fila 2)', (await rowCount()) === 4, { filas: await rowCount(), inicio: start });

await rowRemove(4).click();
await settle();
step('quitar la última fila: el foco va a la fila anterior (3), que tiene su «Quitar» habilitado', (await focused()) === `${M}: Curva τ–σ′n, quitar la fila 3` && (await rowCount()) === 3, { foco: await focused() });

await rowRemove(2).click();
await settle();
step('quitar la fila 2 deja dos filas (el mínimo): su «Quitar» queda deshabilitado y el foco va a «Agregar» de la fila 2', (await rowCount()) === 2 && (await focused()) === `${M}: Curva τ–σ′n, agregar una fila después de la fila 2`, { foco: await focused(), filas: await rowCount() });

await page.keyboard.press('Control+z');
await settle();
step('Ctrl+Z tras quitar la fila la devuelve', (await rowCount()) === 3, { filas: await rowCount(), foco: await focused() });

await finish(browser, page);
