import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/fonts.css';
import './styles/components.css';
import App from './App';
import { BenchPage } from './ui/BenchPage';
import { toolFromSearch } from './wall/tool';

// /?herramienta=muros es la herramienta de diseño de muros (MB-E1). Se carga con import() para que el editor no la
// descargue; el motor WASM de muros lo pide la propia página al abrirse.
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
      <App />
    )}
  </StrictMode>,
);
