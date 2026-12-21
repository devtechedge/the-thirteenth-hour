import { PLACARDS } from '../content/placards';
import { useTheatreStore } from '../state/theatreStore';

export function Placard() {
  const placardId = useTheatreStore((state) => state.placard);
  const setPlacard = useTheatreStore((state) => state.setPlacard);
  if (!placardId) return null;
  const placard = PLACARDS[placardId];
  return (
    <aside className="placard" aria-label={`${placard.title} field note`} data-testid="placard">
      <div className="placard-topline">
        <span className="placard-eyebrow">{placard.eyebrow}</span>
        <button type="button" className="placard-close" aria-label="Close field note" onClick={() => setPlacard(null)}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <h2>{placard.title}</h2>
      <div className="placard-subtitle">{placard.subtitle}</div>
      <p>{placard.body}</p>
      <div className="placard-detail">{placard.detail}</div>
    </aside>
  );
}

