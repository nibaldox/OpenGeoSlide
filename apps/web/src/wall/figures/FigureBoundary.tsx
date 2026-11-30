// Límite de errores de una figura de muros (MB-E16 punto 10): si el dibujo falla, la página no se cae. El hueco muestra
// «No se pudo dibujar la figura» y el resto (formulario, resultados, otras figuras) sigue a la vista. Un cambio de
// `resetKey` (p. ej. el caso elegido en el selector) vuelve a intentar el dibujo.

import { Component, type ReactNode } from 'react';

interface FigureBoundaryProps {
  /** Nombre corto de la figura, para el mensaje. */
  name: string;
  /** Valor que, al cambiar, reintenta el dibujo tras un fallo. */
  resetKey?: string;
  children: ReactNode;
}

interface FigureBoundaryState {
  failed: boolean;
}

export class FigureBoundary extends Component<FigureBoundaryProps, FigureBoundaryState> {
  override state: FigureBoundaryState = { failed: false };

  static getDerivedStateFromError(): FigureBoundaryState {
    return { failed: true };
  }

  override componentDidUpdate(previous: FigureBoundaryProps): void {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  override render(): ReactNode {
    if (this.state.failed) {
      return (
        <p className="wall-error fig-fallback" role="status">
          No se pudo dibujar la figura ({this.props.name}). El formulario y los resultados siguen a la vista.
        </p>
      );
    }
    return this.props.children;
  }
}
