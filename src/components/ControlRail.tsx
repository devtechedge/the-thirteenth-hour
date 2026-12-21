import type { CSSProperties, PointerEvent as ReactPointerEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { ACTS } from '../engine/TheatreClock';
import { CAMERA_PRESETS } from '../content/masque';
import type { StageScene } from '../engine/StageScene';
import { useTheatreStore } from '../state/theatreStore';

interface ControlRailProps {
  engine: StageScene | null;
}

const DIAL_RADIUS = 32;
const DIAL_CIRCUMFERENCE = 2 * Math.PI * DIAL_RADIUS;

function ReserveDial({ ratio, frozen }: { ratio: number; frozen: boolean }) {
  const offset = DIAL_CIRCUMFERENCE * (1 - Math.min(1, Math.max(0, ratio)));
  return (
    <div className={`reserve-dial ${frozen ? 'is-frozen' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 80 80">
        <defs>
          <linearGradient id="dial-brass" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#f3d69a" />
            <stop offset="55%" stopColor="#c8964a" />
            <stop offset="100%" stopColor="#8f5f2a" />
          </linearGradient>
        </defs>
        <circle cx="40" cy="40" r={DIAL_RADIUS} className="dial-track" />
        <circle
          cx="40"
          cy="40"
          r={DIAL_RADIUS}
          className="dial-value"
          stroke={frozen ? '#9d5362' : 'url(#dial-brass)'}
          strokeDasharray={DIAL_CIRCUMFERENCE}
          strokeDashoffset={offset}
          transform="rotate(-90 40 40)"
        />
        {Array.from({ length: 13 }, (_, i) => {
          const a = (i / 13) * Math.PI * 2 - Math.PI / 2;
          const r0 = 36.5;
          const r1 = i === 0 ? 39 : 38;
          return (
            <line
              key={i}
              x1={40 + Math.cos(a) * r0}
              y1={40 + Math.sin(a) * r0}
              x2={40 + Math.cos(a) * r1}
              y2={40 + Math.sin(a) * r1}
              className="dial-tick"
            />
          );
        })}
      </svg>
    </div>
  );
}

export function ControlRail({ engine }: ControlRailProps) {
  const energy = useTheatreStore((state) => state.energy);
  const energyRatio = useTheatreStore((state) => state.energyRatio);
  const playing = useTheatreStore((state) => state.playing);
  const paused = useTheatreStore((state) => state.paused);
  const frozen = useTheatreStore((state) => state.frozen);
  const completed = useTheatreStore((state) => state.completed);
  const performanceTime = useTheatreStore((state) => state.performanceTime);
  const actIndex = useTheatreStore((state) => state.actIndex);
  const inFinale = useTheatreStore((state) => state.inFinale);
  const curtainOpen = useTheatreStore((state) => state.curtainOpen);
  const gas = useTheatreStore((state) => state.gas);
  const cameraPreset = useTheatreStore((state) => state.cameraPreset);
  const quality = useTheatreStore((state) => state.quality);

  const stopWinding = () => engine?.setWinding(false);
  const onWindPointerDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is a convenience; holding still works without it.
    }
    engine?.setWinding(true);
  };
  const onWindPointerUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Already released.
    }
    stopWinding();
  };
  const onWindKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
      event.preventDefault();
      engine?.setWinding(true);
    }
  };
  const onWindKeyUp = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      stopWinding();
    }
  };

  const mainLabel = playing ? 'Pause' : paused ? 'Resume' : completed ? 'Encore' : 'Strike XIII';
  const onMain = () => {
    if (playing || paused) engine?.togglePause();
    else engine?.strike();
  };
  const reserveNote = frozen ? 'Wind to continue' : 'Hold to wind · one turn adds 10';
  const rangeStyle = { '--range': `${gas}%` } as CSSProperties;

  return (
    <footer className="control-rail" aria-label="Theatre mechanism controls" data-testid="control-rail">
      <section className="rail-block reserve-block" aria-label="Mainspring">
        <div className="block-label">
          <span>Mainspring</span>
          <span className="block-label-sub">Reserve</span>
        </div>
        <div className="reserve-row">
          <ReserveDial ratio={energyRatio} frozen={frozen} />
          <div className="reserve-readout">
            <div className="reserve-number" data-testid="energy-readout">
              {Math.round(energy)}
              <span>/100</span>
            </div>
            <div className="reserve-unit">units of stored turn</div>
          </div>
          <button
            type="button"
            className={`wind-button ${frozen ? 'is-needed' : ''}`}
            data-testid="wind-button"
            aria-label="Hold to wind the mainspring"
            onPointerDown={onWindPointerDown}
            onPointerUp={onWindPointerUp}
            onPointerCancel={stopWinding}
            onLostPointerCapture={stopWinding}
            onKeyDown={onWindKeyDown}
            onKeyUp={onWindKeyUp}
            onBlur={stopWinding}
          >
            <span className="wind-glyph" aria-hidden="true">
              ↻
            </span>
            <span>Wind</span>
          </button>
        </div>
        <div className={`reserve-note ${frozen ? 'is-urgent' : ''}`} data-testid="reserve-note">
          {reserveNote}
        </div>
      </section>

      <section className="rail-block playbill-block" aria-label="Playbill and curtain">
        <div className="block-label">
          <span>Playbill</span>
          <span className="block-label-sub">{inFinale ? 'Finale' : `Act ${ACTS[actIndex]?.numeral ?? 'I'}`}</span>
        </div>
        <div className="transport-row">
          <button type="button" className="strike-button" data-testid="strike-button" aria-label={mainLabel} onClick={onMain}>
            <span className="strike-star" aria-hidden="true">
              ✦
            </span>
            {mainLabel}
          </button>
          <button type="button" className="control-button restart-button" data-testid="restart-button" onClick={() => engine?.restart()}>
            Restart
          </button>
          <button
            type="button"
            className={`control-button curtain-button ${curtainOpen ? 'is-active' : ''}`}
            data-testid="curtain-button"
            aria-pressed={curtainOpen}
            onClick={() => engine?.toggleCurtain()}
          >
            {curtainOpen ? 'Lower curtain' : 'Raise curtain'}
          </button>
        </div>
        <div className="act-tabs" role="group" aria-label="Jump to act">
          {ACTS.map((act, index) => {
            const active = performanceTime > 0 && !inFinale && actIndex === index;
            return (
              <button
                key={act.id}
                type="button"
                className={`act-tab ${active ? 'is-active' : ''}`}
                data-testid={`act-${act.id}`}
                aria-label={`Act ${act.numeral}: ${act.title}`}
                aria-pressed={active}
                onClick={() => engine?.jumpToAct(index)}
              >
                <span className="act-numeral">{act.numeral}</span>
                <span className="act-title">{act.title}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="rail-block atmosphere-block" aria-label="Footlights and camera">
        <div className="block-label">
          <span>Gas footlights</span>
          <span className="block-label-sub">{gas}%</span>
        </div>
        <div className="gas-row">
          <span className="gas-icon" aria-hidden="true">
            ◉
          </span>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={gas}
            aria-label="Gas footlights dimmer"
            data-testid="gas-slider"
            className="gas-slider"
            style={rangeStyle}
            onChange={(event) => engine?.setGas(Number(event.currentTarget.value))}
          />
          <span className="gas-icon gas-icon-bright" aria-hidden="true">
            ☀
          </span>
        </div>
        <div className="block-label camera-label">
          <span>Vantage</span>
          <span className="block-label-sub quality-tag">Detail {quality}</span>
        </div>
        <div className="camera-row" role="group" aria-label="Camera vantage">
          {CAMERA_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={`camera-button ${cameraPreset === preset.id ? 'is-active' : ''}`}
              data-testid={`camera-${preset.id}`}
              aria-pressed={cameraPreset === preset.id}
              onClick={() => engine?.setCameraPreset(preset.id)}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="rail-footnote">Drag to orbit · scroll to zoom · click a figure to inspect</div>
      </section>
    </footer>
  );
}
