import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/fonts.css';
import './styles/components.css';
import { toolFromSearch } from './wall/tool';

// La aplicación (`/`, y `/?herramienta=muros` para un muro: MB-E20) y el banco (`/?bench=1`) se cargan con import(): cada
// ruta descarga solo su código. `App` decide el documento activo (talud o muro) y carga ese tipo con su propio `lazy`; el
// motor WASM de muros lo pide `WallApp` al abrirse.
const App = lazy(() => import('./App'));
const BenchPage = lazy(() => import('./ui/BenchPage').then((m) => ({ default: m.BenchPage })));

// /?bench=1 es la página de benchmark (bench/chrome/run.mjs); sin parámetro, la aplicación.
const tool = toolFromSearch(window.location.search);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {tool === 'bench' ? (
      <Suspense fallback={<p role="status">Cargando el banco de pruebas…</p>}>
        <BenchPage />
      </Suspense>
    ) : (
      <Suspense fallback={<p role="status">{tool === 'muros' ? 'Cargando el diseño de muros…' : 'Cargando el editor…'}</p>}>
        <App />
      </Suspense>
    )}
  </StrictMode>,
);
