import { createContext, type ReactNode, use, useState, useSyncExternalStore } from 'react';
import { ClayLight } from './Icon.tsx';
import './theme.css';
import './clay.css';

const LayerContext = createContext<HTMLElement | null>(null);

/** Where hints and dialogs are drawn, above every window. */
export const useLayer = () => use(LayerContext);

/** Takes the open dialogs and hints of what is inside off the screen. They come back afterwards. */
export function HideLayer({ when, children }: { when: boolean; children: ReactNode }) {
  const layer = useLayer();
  return <LayerContext value={when ? null : layer}>{children}</LayerContext>;
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)');

function watchMotion(listener: () => void): () => void {
  const query = reducedMotion();
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
}

/** Everything made of clay lives inside this: it holds the light, the motion setting and the top layer. */
export function ClayRoot({ children }: { children: ReactNode }) {
  const [layer, setLayer] = useState<HTMLElement | null>(null);
  const still = useSyncExternalStore(watchMotion, () => reducedMotion().matches);
  return (
    <div className="clay-root" data-motion={still ? 'reduced' : 'full'}>
      <ClayLight />
      <LayerContext value={layer}>{children}</LayerContext>
      <div className="clay-layer" ref={setLayer} />
    </div>
  );
}
