import { useEffect, useRef, useState } from 'react';
import { StageScene } from './engine/StageScene';
import { CAMERA_PRESETS } from './content/masque';
import { useTheatreStore } from './state/theatreStore';
import { ControlRail } from './components/ControlRail';
import { Header } from './components/Header';
import { HintToast } from './components/HintToast';
import { LoadingVeil } from './components/LoadingVeil';
import { Placard } from './components/Placard';

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [engine, setEngine] = useState<StageScene | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let active = true;
    const stage = new StageScene(canvas, {
      onHud: (patch) => useTheatreStore.getState().setHud(patch),
    });
    setEngine(stage);
    stage.init().catch((error: unknown) => {
      if (!active) return;
      useTheatreStore.getState().setHud({
        phase: 'error',
        error: error instanceof Error ? error.message : String(error),
      });
    });
    return () => {
      active = false;
      stage.dispose();
      setEngine(null);
    };
  }, []);

  useEffect(() => {
    if (!engine) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const activeElement = document.activeElement;
      if (event.code === 'Space') {
        if (activeElement === canvasRef.current || activeElement === document.body) {
          event.preventDefault();
          engine.setWinding(true);
        }
        return;
      }
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      const key = event.key.toLowerCase();
      if (key === 'escape') {
        engine.setPlacard(null);
      } else if (key === 'enter') {
        if (activeElement !== canvasRef.current) return;
        event.preventDefault();
        engine.strike();
      } else if (key === 'c') {
        engine.toggleCurtain();
      } else if (key === 'p') {
        engine.togglePause();
      } else if (key === 'r') {
        engine.restart();
      } else if (key === 'm') {
        engine.toggleMute();
      } else if (key === 'v') {
        engine.cycleCamera();
      } else if (key >= '1' && key <= '4') {
        const preset = CAMERA_PRESETS[Number(key) - 1];
        if (preset) engine.setCameraPreset(preset.id);
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') engine.setWinding(false);
    };
    const onBlur = () => engine.setWinding(false);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [engine]);

  return (
    <main className="app" onPointerDownCapture={() => engine?.unlockAudio()}>
      <canvas ref={canvasRef} className="stage-canvas" data-testid="stage-canvas" />
      <Header engine={engine} />
      <HintToast />
      <Placard />
      <ControlRail engine={engine} />
      <LoadingVeil />
    </main>
  );
}

