import { useTheatreStore } from '../state/theatreStore';

export function LoadingVeil() {
  const phase = useTheatreStore((state) => state.phase);
  const progress = useTheatreStore((state) => state.loadingProgress);
  const error = useTheatreStore((state) => state.error);
  if (phase === 'ready') return null;
  const percent = Math.round(Math.min(1, Math.max(0, progress)) * 100);

  if (phase === 'error') {
    return (
      <div className="loading-veil is-error" role="alert" data-testid="loading-veil">
        <div className="veil-seal" aria-hidden="true">
          <span>XIII</span>
        </div>
        <h1>The curtain would not rise</h1>
        <p className="veil-error">{error ?? 'The stage could not be prepared.'}</p>
        <button type="button" className="veil-retry" onClick={() => window.location.reload()}>
          Try the mechanism again
        </button>
      </div>
    );
  }

  return (
    <div className="loading-veil" role="status" aria-live="polite" data-testid="loading-veil">
      <div className="veil-rings" aria-hidden="true">
        <span className="veil-ring veil-ring-a" />
        <span className="veil-ring veil-ring-b" />
        <span className="veil-seal">
          <span>XIII</span>
        </span>
      </div>
      <div className="veil-kicker">The Theatre of Small Eternities</div>
      <h1>The Thirteenth Hour</h1>
      <div className="veil-subtitle">A Clockwork Masque in Miniature</div>
      <div className="veil-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Preparing the stage">
        <span style={{ width: `${percent}%` }} />
      </div>
      <div className="veil-caption">
        <span>Brass, velvet, glass, and a little borrowed moonlight</span>
        <span className="veil-percent">{percent}%</span>
      </div>
    </div>
  );
}

