import { useMemo, useRef, useState } from 'react';
import { formatTime, getTrackData, TRACK_DEFS, TrackId } from '../game/track';
import {
  Difficulty,
  GraphicsQuality,
  HudSnapshot,
  inputState,
  LIVERIES,
  TIRE_SPECS,
  TimeOfDay,
  TireCompound,
} from '../game/store';

interface HUDProps {
  hud: HudSnapshot;
  onStartRace: () => void;
  onRestart: () => void;
  onPauseToggle: () => void;
  onExitToMenu: () => void;
  onSelectLivery: (id: string) => void;
  onSelectTrack: (id: TrackId) => void;
  onToggleWeather: () => void;
  onSelectTimeOfDay: (t: TimeOfDay) => void;
  onSelectDifficulty: (d: Difficulty) => void;
  onSelectQuality: (q: GraphicsQuality) => void;
  onSelectTire: (c: TireCompound) => void;
  onSelectLaps: (laps: number) => void;
  onToggleGyro: () => void;
  onLoadGlb: (file: File) => void;
  onResetGlb: () => void;
  onToggleCamera: () => void;
  onToggleMute: () => void;
}

type TouchButtonField = 'left' | 'right' | 'throttle' | 'brake' | 'boost';

function TouchButton({
  field,
  className,
  children,
}: {
  field: TouchButtonField;
  className: string;
  children: React.ReactNode;
}) {
  const [active, setActive] = useState(false);

  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // noop
    }
    inputState[field] = true;
    setActive(true);
  };
  const up = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    inputState[field] = false;
    setActive(false);
  };

  return (
    <button
      type="button"
      className={`touch-btn ${className} ${active ? 'active' : ''}`}
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={up}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

const DIFFS: { id: Difficulty; label: string }[] = [
  { id: 'rookie', label: 'Rookie' },
  { id: 'pro', label: 'Pro' },
  { id: 'legend', label: 'Legend' },
];

const TIMES: { id: TimeOfDay; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'night', label: 'Night' },
];

const LAPS_OPTIONS = [3, 5, 10, 15, 20, 30];
const COMPOUNDS: TireCompound[] = ['soft', 'medium', 'hard'];
const QUALITIES: { id: GraphicsQuality; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Med' },
  { id: 'ultra', label: 'Ultra' },
];

export function HUD({
  hud,
  onStartRace,
  onRestart,
  onPauseToggle,
  onExitToMenu,
  onSelectLivery,
  onSelectTrack,
  onToggleWeather,
  onSelectTimeOfDay,
  onSelectDifficulty,
  onSelectQuality,
  onSelectTire,
  onSelectLaps,
  onToggleGyro,
  onLoadGlb,
  onResetGlb,
  onToggleCamera,
  onToggleMute,
}: HUDProps) {
  const track = useMemo(() => getTrackData(hud.selectedTrackId), [hud.selectedTrackId]);
  const fileRef = useRef<HTMLInputElement>(null);

  const rpmColor =
    hud.rpmRatio > 0.85 ? '#ef4444' : hud.rpmRatio > 0.6 ? '#f59e0b' : '#22c55e';
  const tireColor = TIRE_SPECS[hud.tireCompound].color;
  const sectorBg =
    hud.lastSectorColor === 'purple'
      ? '#9333ea'
      : hud.lastSectorColor === 'green'
        ? '#16a34a'
        : '#eab308';

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) onLoadGlb(file);
    e.target.value = '';
  };

  return (
    <div className="hud-layer">
      <input
        ref={fileRef}
        type="file"
        accept=".glb,.gltf"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      {/* Top Telemetry Bar */}
      <div className="hud-top">
        <div className="panel stats-row">
          <div className="stat-block">
            <span className="stat-label">Pos</span>
            <span className="stat-value accent">
              P{hud.position}
              <span style={{ fontSize: 12, color: '#94a3b8' }}>/{hud.totalCars}</span>
            </span>
          </div>
          <div className="stat-block">
            <span className="stat-label">Lap</span>
            <span className="stat-value">
              {hud.lap}
              <span style={{ fontSize: 12, color: '#94a3b8' }}>/{hud.totalLaps}</span>
            </span>
          </div>
          <div className="stat-block">
            <span className="stat-label">Time</span>
            <span className="stat-value" style={{ fontSize: 14 }}>
              {formatTime(hud.raceTimeMs)}
            </span>
            <span className="stat-sub">Best: {formatTime(hud.bestLapMs)}</span>
          </div>
          {hud.phase === 'racing' && hud.lastSectorColor !== 'none' && (
            <div
              style={{
                background: sectorBg,
                color: '#fff',
                padding: '3px 7px',
                borderRadius: 6,
                fontSize: 10,
                fontWeight: 900,
              }}
            >
              S {(hud.lastSectorMs / 1000).toFixed(2)}s
            </div>
          )}
        </div>

        <div className="top-right-group">
          <div className="icon-row">
            <button
              className="icon-btn"
              onClick={onToggleGyro}
              style={
                hud.gyroEnabled
                  ? { background: 'rgba(14,165,233,0.75)', borderColor: '#7dd3fc' }
                  : undefined
              }
            >
              {hud.gyroEnabled ? 'GYRO ON' : 'GYRO'}
            </button>
            <button className="icon-btn" onClick={onToggleWeather}>
              {hud.weather === 'wet' ? '🌧 WET' : '☀ DRY'}
            </button>
            <button className="icon-btn" onClick={onToggleCamera}>
              {hud.cameraMode.toUpperCase()}
            </button>
            <button className="icon-btn" onClick={onToggleMute}>
              {hud.muted ? 'MUTE' : 'SFX'}
            </button>
            {(hud.phase === 'racing' || hud.phase === 'paused') && (
              <button className="icon-btn" onClick={onPauseToggle}>
                {hud.phase === 'paused' ? '▶' : 'II'}
              </button>
            )}
            {hud.phase !== 'menu' && (
              <button className="icon-btn" onClick={onRestart}>
                ↺
              </button>
            )}
          </div>

          {hud.phase !== 'menu' && (
            <div className="minimap-wrap">
              <svg viewBox="0 0 100 100" width="100%" height="100%">
                <path
                  d={track.minimapPath}
                  fill="none"
                  stroke="rgba(226,232,240,0.5)"
                  strokeWidth="6"
                  strokeLinejoin="round"
                />
                {hud.minimapDots.map((d, i) => (
                  <circle
                    key={i}
                    cx={d.x}
                    cy={d.y}
                    r={d.isPlayer ? 5.2 : 3.4}
                    fill={d.color}
                    stroke={d.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.6)'}
                    strokeWidth={d.isPlayer ? 1.8 : 1}
                  />
                ))}
              </svg>
            </div>
          )}
        </div>
      </div>

      {/* Warning, Slipstream & Pit Badges */}
      {hud.phase === 'racing' &&
        (hud.wrongWay || hud.inPitZone || hud.offTrack || hud.slipstreaming) && (
          <div
            style={{
              position: 'absolute',
              top: '20%',
              left: '50%',
              transform: 'translateX(-50%)',
              padding: '6px 14px',
              borderRadius: 999,
              background: hud.wrongWay
                ? 'rgba(220,38,38,0.94)'
                : hud.inPitZone
                  ? 'rgba(22,163,74,0.92)'
                  : hud.offTrack
                    ? 'rgba(245,158,11,0.9)'
                    : 'rgba(14,165,233,0.88)',
              fontSize: 12,
              fontWeight: 900,
              letterSpacing: '0.12em',
            }}
          >
            {hud.wrongWay
              ? 'WRONG WAY'
              : hud.inPitZone
                ? 'PIT SERVICE — TIRES & ERS'
                : hud.offTrack
                  ? 'OFF TRACK'
                  : 'SLIPSTREAM +ERS'}
          </div>
        )}

      {/* Countdown Lights */}
      {hud.phase === 'countdown' && (
        <div className="countdown-lights">
          <div className="lights-gantry">
            {[3, 2, 1].map((n) => (
              <div
                key={n}
                className={`light-bulb ${
                  hud.countdown === 0 ? 'green' : hud.countdown <= n ? 'red' : ''
                }`}
              />
            ))}
          </div>
          <div className="countdown-text">
            {hud.countdown === 0 ? 'LIGHTS OUT!' : hud.countdown}
          </div>
        </div>
      )}

      {/* Persistent On-Screen Controls + Telemetry */}
      {hud.phase !== 'finished' && (
        <div className="hud-bottom">
          <div className="touch-cluster">
            <TouchButton field="left" className="steer">
              ◀
            </TouchButton>
            <TouchButton field="right" className="steer">
              ▶
            </TouchButton>
          </div>

          <div className="panel telemetry-panel">
            <div className="telemetry-main">
              <div>
                <span className="speed-num">{hud.speedKmh}</span>
                <span className="speed-unit">KM/H</span>
              </div>
              <div className="gear-badge">{hud.gear}</div>
            </div>
            <div className="bar-track">
              <div
                className="bar-fill-rpm"
                style={{ width: `${Math.round(hud.rpmRatio * 100)}%`, background: rpmColor }}
              />
            </div>
            <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
              <span style={{ fontSize: 8, fontWeight: 800, color: '#38bdf8' }}>ERS</span>
              <div className="bar-track" style={{ height: 4, flex: 1 }}>
                <div className="bar-fill-boost" style={{ width: `${Math.round(hud.boost)}%` }} />
              </div>
            </div>
            <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
              <span style={{ fontSize: 8, fontWeight: 800, color: tireColor }}>
                {hud.tireCompound[0].toUpperCase()} {Math.round(hud.tireWear)}%
              </span>
              <div className="bar-track" style={{ height: 4, flex: 1 }}>
                <div
                  style={{
                    height: '100%',
                    width: `${Math.round(hud.tireWear)}%`,
                    background: tireColor,
                  }}
                />
              </div>
            </div>
          </div>

          <div className="touch-cluster right-cluster">
            <div className="pedal-top-row">
              <TouchButton field="boost" className="boost">
                DRS
              </TouchButton>
              <TouchButton field="brake" className="brake">
                BRK
              </TouchButton>
            </div>
            <TouchButton field="throttle" className="gas">
              GAS
            </TouchButton>
          </div>
        </div>
      )}

      {/* Main Menu Overlay */}
      {hud.phase === 'menu' && (
        <div className="center-overlay">
          <div className="menu-card">
            <h1 className="game-title">APEX FORMULA 3D</h1>
            <p className="game-subtitle">
              6-Car Grand Prix • Pit Stops • Sectors • Day/Sunset/Night
            </p>

            <div className="section-label">Circuit &amp; Laps</div>
            <div className="chip-row">
              {TRACK_DEFS.map((t) => (
                <button
                  key={t.id}
                  className={`livery-chip ${hud.selectedTrackId === t.id ? 'selected' : ''}`}
                  onClick={() => onSelectTrack(t.id)}
                >
                  {t.name}
                </button>
              ))}
              {LAPS_OPTIONS.map((l) => (
                <button
                  key={l}
                  className={`livery-chip ${hud.totalLaps === l ? 'selected' : ''}`}
                  onClick={() => onSelectLaps(l)}
                >
                  {l}L
                </button>
              ))}
            </div>

            <div className="section-label">Weather &amp; Time of Day</div>
            <div className="chip-row">
              <button
                className={`livery-chip ${hud.weather === 'dry' ? 'selected' : ''}`}
                onClick={() => hud.weather !== 'dry' && onToggleWeather()}
              >
                ☀ Dry
              </button>
              <button
                className={`livery-chip ${hud.weather === 'wet' ? 'selected' : ''}`}
                onClick={() => hud.weather !== 'wet' && onToggleWeather()}
              >
                🌧 Wet
              </button>
              {TIMES.map((t) => (
                <button
                  key={t.id}
                  className={`livery-chip ${hud.timeOfDay === t.id ? 'selected' : ''}`}
                  onClick={() => onSelectTimeOfDay(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="section-label">AI Difficulty &amp; Tire Compound</div>
            <div className="chip-row">
              {DIFFS.map((d) => (
                <button
                  key={d.id}
                  className={`livery-chip ${hud.difficulty === d.id ? 'selected' : ''}`}
                  onClick={() => onSelectDifficulty(d.id)}
                >
                  {d.label}
                </button>
              ))}
              {COMPOUNDS.map((c) => (
                <button
                  key={c}
                  className={`livery-chip ${hud.tireCompound === c ? 'selected' : ''}`}
                  onClick={() => onSelectTire(c)}
                >
                  <span className="livery-dot" style={{ background: TIRE_SPECS[c].color }} />
                  {TIRE_SPECS[c].name}
                </button>
              ))}
            </div>

            <div className="section-label">Team Livery</div>
            <div className="chip-row">
              {LIVERIES.map((l) => (
                <button
                  key={l.id}
                  className={`livery-chip ${hud.selectedLiveryId === l.id ? 'selected' : ''}`}
                  onClick={() => onSelectLivery(l.id)}
                >
                  <span className="livery-dot" style={{ background: l.primary }} />
                  {l.name}
                </button>
              ))}
            </div>

            <div className="section-label">Graphics Quality (Android FPS)</div>
            <div className="chip-row">
              {QUALITIES.map((q) => (
                <button
                  key={q.id}
                  className={`livery-chip ${hud.quality === q.id ? 'selected' : ''}`}
                  onClick={() => onSelectQuality(q.id)}
                >
                  {q.label}
                </button>
              ))}
            </div>

            <div className="chip-row" style={{ marginTop: 10 }}>
              <button
                className={`livery-chip ${hud.gyroEnabled ? 'selected' : ''}`}
                onClick={onToggleGyro}
              >
                📱 {hud.gyroEnabled ? 'Gyro Steer: ON' : 'Gyro Steer: OFF'}
              </button>
              <button className="livery-chip" onClick={() => fileRef.current?.click()}>
                📦 {hud.customGlbName ? `GLB: ${hud.customGlbName.slice(0, 14)}` : 'Import GLB Car'}
              </button>
              {hud.customGlbName && (
                <button className="livery-chip" onClick={onResetGlb}>
                  ✕ Reset Car
                </button>
              )}
            </div>

            <button className="primary-btn" onClick={onStartRace}>
              Start Grand Prix
            </button>

            <div className="controls-hint">
              Touch: ◀ ▶ Steer • GAS • BRK • DRS | Green lane after start = Pit Stop
              <br />
              Keyboard: W/A/S/D or Arrows • Shift/Space DRS • C Camera
            </div>
          </div>
        </div>
      )}

      {/* Pause Menu Overlay */}
      {hud.phase === 'paused' && (
        <div className="center-overlay">
          <div className="menu-card">
            <h1 className="game-title">PAUSED</h1>
            <p className="game-subtitle">
              {track.name} • Lap {hud.lap}/{hud.totalLaps} • P{hud.position}/{hud.totalCars}
            </p>
            <div className="section-label">Graphics Quality</div>
            <div className="chip-row">
              {QUALITIES.map((q) => (
                <button
                  key={q.id}
                  className={`livery-chip ${hud.quality === q.id ? 'selected' : ''}`}
                  onClick={() => onSelectQuality(q.id)}
                >
                  {q.label}
                </button>
              ))}
            </div>
            <button className="primary-btn" onClick={onPauseToggle}>
              Resume Race
            </button>
            <div className="chip-row" style={{ marginTop: 10 }}>
              <button className="livery-chip" onClick={onToggleCamera}>
                Cam: {hud.cameraMode.toUpperCase()}
              </button>
              <button className="livery-chip" onClick={onRestart}>
                ↺ Restart
              </button>
              <button className="livery-chip" onClick={onExitToMenu}>
                Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Finish Podium Overlay */}
      {hud.phase === 'finished' && (
        <div className="center-overlay">
          <div className="menu-card">
            <h1 className="game-title">P{hud.position} FINISH</h1>
            <p className="game-subtitle">
              {track.name} • {hud.timeOfDay.toUpperCase()} / {hud.weather.toUpperCase()}
              <br />
              Race: {formatTime(hud.raceTimeMs)} • Best Lap: {formatTime(hud.bestLapMs)}
            </p>

            <div className="podium-list">
              {hud.standings.map((s) => (
                <div
                  key={s.id}
                  className={`podium-row ${s.isPlayer ? 'player' : ''}`}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontWeight: 800, width: 24 }}>P{s.pos}</span>
                    <span
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: s.color,
                      }}
                    />
                    <span>{s.name}</span>
                    <span style={{ fontSize: 10, color: TIRE_SPECS[s.tireCompound].color }}>
                      ({s.tireCompound[0].toUpperCase()})
                    </span>
                  </div>
                  <span>
                    {s.finished
                      ? formatTime(s.finishTimeMs)
                      : s.pos === 1
                        ? 'LEAD'
                        : `+${s.gapSec.toFixed(1)}s`}
                  </span>
                </div>
              ))}
            </div>

            <button className="primary-btn" onClick={onRestart}>
              Race Again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
