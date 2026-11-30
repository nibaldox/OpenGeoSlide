import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/fonts.css';
import './styles/components.css';
import { BenchPage } from './ui/BenchPage';
import { toolFromSearch } from './wall/tool';

// El editor (`/`) y la herramienta de muros (`/?herramienta=muros`, MB-E1) se cargan con import(): cada ruta descarga
// solo su código, y la de muros no descarga el del editor. El motor WASM de muros lo pide la propia página al abrirse.
const App = lazy(() => import('./App'));
const WallPage = lazy(() => import('./wall/WallPage'));

// /?bench=1 es la página de benchmark (bench/chrome/run.mjs); sin parámetro, la aplicación.
const tool = toolFromSearch(window.location.search);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {tool === 'muros' ? (
      <Suspense fallback={<p role="status">Cargando el diseño de muros…</p>}>
        <WallPage />
      </Suspense>
    ) : tool === 'bench' ? (
      <BenchPage />
    ) : (
      <Suspense fallback={<p role="status">Cargando el editor…</p>}>
        <App />
      </Suspense>
    )}
  </StrictMode>,
);
