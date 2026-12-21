import { ACTS } from '../engine/TheatreClock';
import type { StageScene } from '../engine/StageScene';
import { useTheatreStore } from '../state/theatreStore';

interface HeaderProps {
  engine: StageScene | null;
}

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 9.5v5h3.6l4.6 3.8V5.7L7.6 9.5H4Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      {muted ? (
        <>
          <path d="m16 9 5 6M21 9l-5 6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path d="M15.5 9.2a4 4 0 0 1 0 5.6M18.2 6.8a7.5 7.5 0 0 1 0 10.4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

export function Header({ engine }: HeaderProps) {
  const muted = useTheatreStore((state) => state.muted);
  const playing = useTheatreStore((state) => state.playing);
  const paused = useTheatreStore((state) => state.paused);
  const frozen = useTheatreStore((state) => state.frozen);
  const completed = useTheatreStore((state) => state.completed);
  const actTitle = useTheatreStore((state) => state.actTitle);
  const actIndex = useTheatreStore((state) => state.actIndex);
  const performanceTime = useTheatreStore((state) => state.performanceTime);

  let status = 'Dormant · awaiting the thirteenth hour';
  if (frozen) status = 'The clock has stopped · wind to continue';
  else if (completed) status = 'Fin · the tableau holds';
  else if (playing) status = `Now playing · ${actTitle}`;
  else if (paused) status = `Paused · ${actTitle}`;

  const epigraph = !frozen && !completed && performanceTime > 0 ? ACTS[actIndex]?.epigraph : null;

  return (
    <header className="masthead">
      <div className="title-lockup">
        <div className="title-seal" aria-hidden="true">
          <span>XIII</span>
        </div>
        <div className="title-copy">
          <div className="title-kicker">The Theatre of Small Eternities presents</div>
          <h1>The Thirteenth Hour</h1>
          <div className="title-subtitle">A Clockwork Masque in Miniature</div>
          <div className="title-status" data-testid="status-line">
            <span className={`status-pip ${playing ? 'is-live' : ''}`} aria-hidden="true" />
            {status}
          </div>
          {epigraph ? (
            <p className="epigraph" aria-live="polite">
              {epigraph}
            </p>
          ) : null}
        </div>
      </div>
      <button
        type="button"
        className={`sound-button ${muted ? 'is-muted' : ''}`}
        aria-label={muted ? 'Unmute sound' : 'Mute sound'}
        aria-pressed={muted}
        data-testid="mute-button"
        onClick={() => engine?.toggleMute()}
      >
        <SpeakerIcon muted={muted} />
        <span>{muted ? 'Sound off' : 'Sound on'}</span>
      </button>
    </header>
  );
}

