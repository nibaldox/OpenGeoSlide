// Configuración de `vite preview` para el guion e2e de muros (MB-WE): la de apps/web con el CORS del servidor de preview
// apagado. Por omisión, ese servidor responde con `Vary: Origin`, y entonces el service worker no casa los módulos
// precacheados cuando la página los pide sin red (la caché no reconoce la cabecera Origin del precache). Un servidor
// estático sin `Vary: Origin` (como el de las páginas estáticas) no tiene el problema. No cambia nada de la app.
import appConfig from '../../../apps/web/vite.config';

export default { ...appConfig, preview: { ...appConfig.preview, cors: false } };
