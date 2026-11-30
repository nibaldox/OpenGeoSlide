import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/fonts.css';
import './styles/components.css';
import { toolFromSearch } from './wall/tool';

// El editor (`/`), la herramienta de muros (`/?herramienta=muros`, MB-E1) y el banco (`/?bench=1`) se cargan con import():
// cada ruta descarga solo su código. El motor WASM de muros lo pide la propia página al abrirse.
const App = lazy(() => import('./App'));
const WallPage = lazy(() => import('./wall/WallPage'));
const BenchPage = lazy(() => import('./ui/BenchPage').then((m) => ({ default: m.BenchPage })));

// /?bench=1 es la página de benchmark (bench/chrome/run.mjs); sin parámetro, la aplicación.
const tool = toolFromSearch(window.location.search);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {tool === 'muros' ? (
      <Suspense fallback={<p role="status">Cargando el diseño de muros…</p>}>
        <WallPage />
      </Suspense>
    ) : tool === 'bench' ? (
      <Suspense fallback={<p role="status">Cargando el banco de pruebas…</p>}>
        <BenchPage />
      </Suspense>
    ) : (
      <Suspense fallback={<p role="status">Cargando el editor…</p>}>
        <App />
      </Suspense>
    )}
  </StrictMode>,
);
