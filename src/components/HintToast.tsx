import { useTheatreStore } from '../state/theatreStore';

export function HintToast() {
  const hint = useTheatreStore((state) => state.hint);
  if (!hint) return null;
  return (
    <div className="hint-toast" role="status" aria-live="polite" data-testid="hint-toast">
      <span className="hint-star" aria-hidden="true">
        ✦
      </span>
      {hint}
    </div>
  );
}

