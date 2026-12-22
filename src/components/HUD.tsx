import { useMemo, useRef, useState } from 'react';
import { formatTime, getTrackData, TRACK_DEFS, TrackId } from '../game/track';
import {
  Difficulty,
  GraphicsQuality,
  HudSnapshot,
  inputState,
  LIVERIES,
  MenuTab,
  RaceMode,
  TIRE_SPECS,
  TimeOfDay,
  TireCompound,
} from '../game/store';
import {
  ACHIEVEMENTS,
  CareerSave,
  CarSetup,
  PaintFinish,
  RaceRewardSummary,
  STORE_ITEMS,
} from '../game/career';

interface HUDProps {
  hud: HudSnapshot;
  menuTab: MenuTab;
  raceMode: RaceMode;
  career: CareerSave;
  lastRewards: RaceRewardSummary | null;
  onSetMenuTab: (tab: MenuTab) => void;
  onSelectRaceMode: (mode: RaceMode) => void;
  onStartRace: () => void;
  onRestart: () => void;
  onPauseToggle: () => void;
  onExitToMenu: () => void;
  onSelectLivery: (id: string) => void;
  onSelectFinish: (f: PaintFinish) => void;
  onBuyStoreItem: (itemId: string) => void;
  onUpdateSetup: (patch: Partial<CarSetup>) => void;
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
  dataControl,
  children,
}: {
  field: TouchButtonField;
  className: string;
  dataControl: string;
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

  const release = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    inputState[field] = false;
    setActive(false);
  };

  return (
    <button
      type="button"
      data-control={dataControl}
      className={`touch-btn ${className} ${active ? 'active' : ''}`}
      onPointerDown={down}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

const RACE_MODES: { id: RaceMode; label: string }[] = [
  { id: 'quick', label: 'Quick Race' },
  { id: 'championship', label: 'Champ' },
  { id: 'timetrial', label: 'Time Trial' },
  { id: 'qualifying', label: 'Qualifying' },
  { id: 'practice', label: 'Practice' },
  { id: 'endurance', label: 'Endurance' },
];
const DIFFS: { id: Difficulty; label: string }[] = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Med' },
  { id: 'hard', label: 'Hard' },
  { id: 'expert', label: 'Expert' },
];
const TIMES: { id: TimeOfDay; label: string }[] = [
  { id: 'day', label: 'Day' },
  { id: 'sunset', label: 'Sunset' },
  { id: 'night', label: 'Night' },
];
const LAPS_OPTIONS = [3, 5, 10, 15, 20, 30];
const COMPOUNDS: TireCompound[] = ['soft', 'medium', 'hard'];
const QUALITIES: { id: GraphicsQuality; label: string }[] = [
  { id: 'low', label: 'Perf' },
  { id: 'medium', label: 'Bal' },
  { id: 'ultra', label: 'Ultra' },
];
const FINISHES: { id: PaintFinish; label: string }[] = [
  { id: 'gloss', label: 'Gloss' },
  { id: 'metallic', label: 'Metallic' },
  { id: 'matte', label: 'Matte' },
];

const LED_COLORS = [
  '#22c55e',
  '#22c55e',
  '#22c55e',
  '#22c55e',
  '#f59e0b',
  '#f59e0b',
  '#ef4444',
  '#ef4444',
  '#a855f7',
  '#a855f7',
];

export function HUD(props: HUDProps) {
  const { hud, menuTab, raceMode, career, lastRewards } = props;
  const track = useMemo(() => getTrackData(hud.selectedTrackId), [hud.selectedTrackId]);
  const fileRef = useRef<HTMLInputElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const tireColor = TIRE_SPECS[hud.tireCompound].color;
  const litLeds = Math.round(hud.rpmRatio * 10);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) props.onLoadGlb(file);
    e.target.value = '';
  };

  const sortedChamp = Object.entries(career.driverStandings).sort((a, b) => b[1] - a[1]);

  // Non-obstructive temporary toast message (damage only flashes briefly on impact!)
  let toastText: string | null = null;
  let toastBg = 'rgba(15,23,42,0.88)';
  if (hud.phase === 'racing') {
    if (hud.wrongWay) {
      toastText = 'WRONG WAY';
      toastBg = 'rgba(220,38,38,0.92)';
    } else if (hud.inPitZone) {
      toastText = 'PIT SERVICE — TIRES, REPAIR & ERS';
      toastBg = 'rgba(22,163,74,0.9)';
    } else if (hud.damageFlash && hud.damage > 5) {
      toastText = `WING DAMAGE ${Math.round(hud.damage)}%`;
      toastBg = 'rgba(220,38,38,0.88)';
    } else if (hud.offTrack) {
      toastText = 'OFF TRACK';
      toastBg = 'rgba(217,119,6,0.88)';
    } else if (hud.slipstreaming) {
      toastText = 'SLIPSTREAM +ERS';
      toastBg = 'rgba(14,165,233,0.86)';
    }
  }

  return (
    <div className="hud-layer">
      <input
        ref={fileRef}
        type="file"
        accept=".glb,.gltf"
        style={{ display: 'none' }}
        onChange={handleFileChange}
      />

      {/* TOP BAR: Compact Race Info (Left) + Quick Controls & Radar (Right) */}
      <div className="hud-top">
        {hud.phase === 'menu' ? (
          <div className="panel race-info-pill">
            <div className="stat-block">
              <span className="stat-label">{career.driverName}</span>
              <span className="stat-value accent">LV {career.level}</span>
            </div>
            <div className="stat-block">
              <span className="stat-label">Credits</span>
              <span className="stat-value" style={{ color: '#facc15' }}>
                {career.credits} CR
              </span>
            </div>
            <div className="stat-block">
              <span className="stat-label">Wins</span>
              <span className="stat-value">
                {career.wins}/{career.racesCompleted}
              </span>
            </div>
          </div>
        ) : (
          <div className="panel race-info-pill" data-hud="race-info">
            <div className="pos-badge">
              P{hud.position}
              <span className="pos-total">/{hud.totalCars}</span>
            </div>
            <div className="stat-block">
              <span className="stat-label">Lap</span>
              <span className="stat-value">
                {hud.lap}/{hud.totalLaps}
              </span>
            </div>
            <div className="stat-block">
              <span className="stat-label">Time</span>
              <span className="stat-value">{formatTime(hud.raceTimeMs)}</span>
              <span className="stat-sub">B: {formatTime(hud.bestLapMs)}</span>
            </div>
          </div>
        )}

        <div className="top-right-group">
          <div className="icon-row">
            {hud.phase !== 'menu' && (
              <>
                <button
                  type="button"
                  className="icon-btn"
                  data-control="camera"
                  onClick={props.onToggleCamera}
                >
                  {hud.cameraMode.toUpperCase()}
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  data-control="settings"
                  onClick={() => setDrawerOpen((o) => !o)}
                >
                  ⚙
                </button>
              </>
            )}
            {hud.phase === 'menu' && (
              <button type="button" className="icon-btn" onClick={props.onToggleMute}>
                {hud.muted ? 'MUTE' : 'SFX'}
              </button>
            )}
            {(hud.phase === 'countdown' || hud.phase === 'racing' || hud.phase === 'paused') && (
              <button
                type="button"
                className="icon-btn"
                data-control="pause"
                onClick={() => {
                  setDrawerOpen(false);
                  props.onPauseToggle();
                }}
              >
                {hud.phase === 'paused' ? '▶' : 'II'}
              </button>
            )}
          </div>

          {/* Collapsible Secondary Quick-Settings Drawer (keeps top HUD 100% uncluttered!) */}
          {drawerOpen && hud.phase !== 'menu' && (
            <div className="quick-drawer">
              <button
                type="button"
                className={`drawer-btn ${hud.gyroEnabled ? 'on' : ''}`}
                onClick={props.onToggleGyro}
              >
                Gyro Steer: {hud.gyroEnabled ? 'ON' : 'OFF'}
              </button>
              <button type="button" className="drawer-btn" onClick={props.onToggleWeather}>
                Weather: {hud.weather === 'wet' ? 'Wet 🌧' : 'Dry ☀'}
              </button>
              <button type="button" className="drawer-btn" onClick={props.onToggleMute}>
                Audio: {hud.muted ? 'Muted' : 'On'}
              </button>
              <button
                type="button"
                className="drawer-btn"
                onClick={() => {
                  const order: GraphicsQuality[] = ['low', 'medium', 'ultra'];
                  const next = order[(order.indexOf(hud.quality) + 1) % order.length];
                  props.onSelectQuality(next);
                }}
              >
                GFX: {hud.quality.toUpperCase()}
              </button>
              <button
                type="button"
                className="drawer-btn"
                onClick={() => {
                  setDrawerOpen(false);
                  props.onRestart();
                }}
              >
                ↺ Restart Race
              </button>
            </div>
          )}

          {hud.phase !== 'menu' && (
            <div className="minimap-wrap" data-hud="minimap">
              <svg viewBox="0 0 100 100" width="100%" height="100%">
                <path
                  d={track.minimapPath}
                  fill="none"
                  stroke="rgba(226,232,240,0.48)"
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

      {/* COMPACT F1 STEERING-WHEEL TELEMETRY POD (never inside bottom control row!) */}
      {(hud.phase === 'racing' || hud.phase === 'countdown') && (
        <div className="f1-telemetry-pod" data-hud="telemetry">
          <div className="rpm-leds">
            {LED_COLORS.map((col, idx) => (
              <div
                key={idx}
                className="rpm-led"
                style={idx < litLeds ? { background: col, boxShadow: `0 0 6px ${col}` } : undefined}
              />
            ))}
          </div>
          <div className="telemetry-row">
            <div className="gear-badge">{hud.gear}</div>
            <div className="speed-cluster">
              <span className="speed-num">{hud.speedKmh}</span>
              <span className="speed-unit">KM/H</span>
            </div>
            <div
              className={`drs-pill ${
                hud.boosting ? 'active' : hud.drsAvailable ? 'ready' : ''
              }`}
            >
              DRS
            </div>
          </div>
          <div className="micro-bars">
            <span style={{ color: '#38bdf8' }}>ERS</span>
            <div className="bar-track">
              <div className="bar-fill-boost" style={{ width: `${Math.round(hud.boost)}%` }} />
            </div>
            <span style={{ color: tireColor }}>
              {hud.tireCompound[0].toUpperCase()} {Math.round(hud.tireWear)}%
            </span>
          </div>
        </div>
      )}

      {/* Temporary Status Toast */}
      {toastText && (
        <div className="status-toast" style={{ background: toastBg }}>
          {toastText}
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

      {/* ZERO-OVERFLOW MULTITOUCH CONTROL DOCK: Bottom-Left Steer, Bottom-Right Pedals ONLY */}
      {(hud.phase === 'racing' || hud.phase === 'countdown') && (
        <div className="controls-dock" data-hud="controls-dock">
          <div className="steer-cluster">
            <TouchButton field="left" className="steer" dataControl="left">
              ◀
            </TouchButton>
            <TouchButton field="right" className="steer" dataControl="right">
              ▶
            </TouchButton>
          </div>

          <div className="pedal-cluster">
            <TouchButton
              field="boost"
              className={`boost ${hud.drsAvailable ? 'ready' : ''}`}
              dataControl="drs"
            >
              DRS
            </TouchButton>
            <div className="pedal-bottom-row">
              <TouchButton field="brake" className="brake" dataControl="brake">
                BRK
              </TouchButton>
              <TouchButton field="throttle" className="gas" dataControl="gas">
                GAS
              </TouchButton>
            </div>
          </div>
        </div>
      )}

      {/* Main Menu Hub (RACE / GARAGE / CAREER / STORE) */}
      {hud.phase === 'menu' && (
        <div
          className="center-overlay"
          style={
            menuTab === 'garage'
              ? { alignItems: 'flex-end', background: 'none', pointerEvents: 'none' }
              : undefined
          }
        >
          <div
            className="menu-card"
            style={{
              pointerEvents: 'auto',
              maxHeight: menuTab === 'garage' ? '52dvh' : '86dvh',
              overflowY: 'auto',
            }}
          >
            <h1 className="game-title">APEX FORMULA 3D</h1>

            <div className="chip-row" style={{ marginTop: 8 }}>
              {(['race', 'garage', 'career', 'store'] as MenuTab[]).map((t) => (
                <button
                  key={t}
                  className={`livery-chip ${menuTab === t ? 'selected' : ''}`}
                  onClick={() => props.onSetMenuTab(t)}
                  style={{ textTransform: 'uppercase' }}
                >
                  {t}
                </button>
              ))}
            </div>

            {menuTab === 'race' && (
              <>
                <div className="section-label">Mode</div>
                <div className="chip-row">
                  {RACE_MODES.map((m) => (
                    <button
                      key={m.id}
                      className={`livery-chip ${raceMode === m.id ? 'selected' : ''}`}
                      onClick={() => props.onSelectRaceMode(m.id)}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                <div className="section-label">Circuit &amp; Laps</div>
                <div className="chip-row">
                  {TRACK_DEFS.map((t) => (
                    <button
                      key={t.id}
                      className={`livery-chip ${hud.selectedTrackId === t.id ? 'selected' : ''}`}
                      onClick={() => props.onSelectTrack(t.id)}
                    >
                      {t.name}
                    </button>
                  ))}
                  {LAPS_OPTIONS.map((l) => (
                    <button
                      key={l}
                      className={`livery-chip ${hud.totalLaps === l ? 'selected' : ''}`}
                      onClick={() => props.onSelectLaps(l)}
                    >
                      {l}L
                    </button>
                  ))}
                </div>

                <div className="section-label">Weather &amp; Time of Day</div>
                <div className="chip-row">
                  <button
                    className={`livery-chip ${hud.weather === 'dry' ? 'selected' : ''}`}
                    onClick={() => hud.weather !== 'dry' && props.onToggleWeather()}
                  >
                    ☀ Dry
                  </button>
                  <button
                    className={`livery-chip ${hud.weather === 'wet' ? 'selected' : ''}`}
                    onClick={() => hud.weather !== 'wet' && props.onToggleWeather()}
                  >
                    🌧 Wet
                  </button>
                  {TIMES.map((t) => (
                    <button
                      key={t.id}
                      className={`livery-chip ${hud.timeOfDay === t.id ? 'selected' : ''}`}
                      onClick={() => props.onSelectTimeOfDay(t.id)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="section-label">AI Difficulty &amp; Graphics</div>
                <div className="chip-row">
                  {DIFFS.map((d) => (
                    <button
                      key={d.id}
                      className={`livery-chip ${hud.difficulty === d.id ? 'selected' : ''}`}
                      onClick={() => props.onSelectDifficulty(d.id)}
                    >
                      {d.label}
                    </button>
                  ))}
                  {QUALITIES.map((q) => (
                    <button
                      key={q.id}
                      className={`livery-chip ${hud.quality === q.id ? 'selected' : ''}`}
                      onClick={() => props.onSelectQuality(q.id)}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>

                <div className="chip-row" style={{ marginTop: 6 }}>
                  <button
                    className={`livery-chip ${hud.gyroEnabled ? 'selected' : ''}`}
                    onClick={props.onToggleGyro}
                  >
                    📱 {hud.gyroEnabled ? 'Gyro: ON' : 'Gyro: OFF'}
                  </button>
                  <button
                    className={`livery-chip ${career.setup.autoGas ? 'selected' : ''}`}
                    onClick={() => props.onUpdateSetup({ autoGas: !career.setup.autoGas })}
                  >
                    {career.setup.autoGas ? 'Auto-Gas: ON' : 'Auto-Gas: OFF'}
                  </button>
                </div>

                <button
                  type="button"
                  data-control="start-race"
                  className="primary-btn"
                  onClick={props.onStartRace}
                >
                  Start {RACE_MODES.find((m) => m.id === raceMode)?.label}
                </button>
              </>
            )}

            {menuTab === 'garage' && (
              <>
                <div className="section-label">Drag Above To Orbit 360° • Paint &amp; Livery</div>
                <div className="chip-row">
                  {LIVERIES.filter((l) => career.unlockedItems.includes(`livery:${l.id}`)).map(
                    (l) => (
                      <button
                        key={l.id}
                        className={`livery-chip ${hud.selectedLiveryId === l.id ? 'selected' : ''}`}
                        onClick={() => props.onSelectLivery(l.id)}
                      >
                        <span className="livery-dot" style={{ background: l.primary }} />
                        {l.name}
                      </button>
                    )
                  )}
                </div>
                <div className="chip-row">
                  {FINISHES.filter((f) => career.unlockedItems.includes(`finish:${f.id}`)).map(
                    (f) => (
                      <button
                        key={f.id}
                        className={`livery-chip ${career.paintFinish === f.id ? 'selected' : ''}`}
                        onClick={() => props.onSelectFinish(f.id)}
                      >
                        {f.label}
                      </button>
                    )
                  )}
                  {COMPOUNDS.map((c) => (
                    <button
                      key={c}
                      className={`livery-chip ${hud.tireCompound === c ? 'selected' : ''}`}
                      onClick={() => props.onSelectTire(c)}
                    >
                      <span className="livery-dot" style={{ background: TIRE_SPECS[c].color }} />
                      {TIRE_SPECS[c].name}
                    </button>
                  ))}
                </div>

                <div className="section-label">Car Setup</div>
                <div style={{ textAlign: 'left', fontSize: 11, color: '#cbd5e1', marginTop: 6 }}>
                  <label style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Aero Downforce</span>
                    <span>{career.setup.downforce}%</span>
                  </label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={career.setup.downforce}
                    onChange={(e) => props.onUpdateSetup({ downforce: Number(e.target.value) })}
                    style={{ width: '100%' }}
                  />
                  <label style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                    <span>Steering Sensitivity</span>
                    <span>{career.setup.steeringSensitivity.toFixed(2)}x</span>
                  </label>
                  <input
                    type="range"
                    min={0.6}
                    max={1.5}
                    step={0.05}
                    value={career.setup.steeringSensitivity}
                    onChange={(e) =>
                      props.onUpdateSetup({ steeringSensitivity: Number(e.target.value) })
                    }
                    style={{ width: '100%' }}
                  />
                  <label style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4 }}>
                    <span>Brake Force</span>
                    <span>{career.setup.brakeBias}%</span>
                  </label>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    value={career.setup.brakeBias}
                    onChange={(e) => props.onUpdateSetup({ brakeBias: Number(e.target.value) })}
                    style={{ width: '100%' }}
                  />
                </div>

                <div className="chip-row" style={{ marginTop: 8 }}>
                  <button className="livery-chip" onClick={() => fileRef.current?.click()}>
                    📦 {hud.customGlbName ? `GLB: ${hud.customGlbName.slice(0, 12)}` : 'Import GLB Car'}
                  </button>
                  {hud.customGlbName && (
                    <button className="livery-chip" onClick={props.onResetGlb}>
                      ✕ Reset
                    </button>
                  )}
                </div>
              </>
            )}

            {menuTab === 'career' && (
              <>
                <div className="section-label">
                  Championship Standings (Pts: {career.championshipPoints})
                </div>
                <div className="podium-list" style={{ marginTop: 6 }}>
                  {sortedChamp.map(([name, pts], idx) => (
                    <div
                      key={name}
                      className={`podium-row ${name === 'YOU' ? 'player' : ''}`}
                      style={{ padding: '5px 10px', fontSize: 12 }}
                    >
                      <span>
                        P{idx + 1} {name}
                      </span>
                      <span>{pts} PTS</span>
                    </div>
                  ))}
                </div>
                <div className="section-label">
                  Achievements ({career.achievements.length}/{ACHIEVEMENTS.length})
                </div>
                <div className="podium-list" style={{ marginTop: 6 }}>
                  {ACHIEVEMENTS.map((a) => {
                    const done = career.achievements.includes(a.id);
                    return (
                      <div
                        key={a.id}
                        className={`podium-row ${done ? 'player' : ''}`}
                        style={{ padding: '5px 10px', fontSize: 11, opacity: done ? 1 : 0.6 }}
                      >
                        <div style={{ textAlign: 'left' }}>
                          <div>
                            {done ? '🏆 ' : '🔒 '}
                            {a.title}
                          </div>
                          <div style={{ fontSize: 9, color: '#94a3b8' }}>{a.desc}</div>
                        </div>
                        <span>+{a.rewardCr} CR</span>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {menuTab === 'store' && (
              <>
                <div className="section-label">
                  Cosmetic Store (Credits: {career.credits} CR)
                </div>
                <div className="podium-list" style={{ marginTop: 8 }}>
                  {STORE_ITEMS.map((item) => {
                    const owned = career.unlockedItems.includes(item.id);
                    const canAfford = career.credits >= item.priceCr;
                    return (
                      <div key={item.id} className="podium-row" style={{ fontSize: 12 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span
                            style={{
                              width: 14,
                              height: 14,
                              borderRadius: '50%',
                              background: item.preview,
                            }}
                          />
                          <div style={{ textAlign: 'left' }}>
                            <div style={{ fontWeight: 700 }}>{item.name}</div>
                            <div style={{ fontSize: 9, color: '#94a3b8' }}>{item.desc}</div>
                          </div>
                        </div>
                        <button
                          className={`livery-chip ${owned ? 'selected' : ''}`}
                          disabled={owned || !canAfford}
                          onClick={() => props.onBuyStoreItem(item.id)}
                          style={{ opacity: owned || canAfford ? 1 : 0.45 }}
                        >
                          {owned ? 'OWNED' : `${item.priceCr} CR`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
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
                  onClick={() => props.onSelectQuality(q.id)}
                >
                  {q.label}
                </button>
              ))}
            </div>
            <button className="primary-btn" onClick={props.onPauseToggle}>
              Resume Race
            </button>
            <div className="chip-row" style={{ marginTop: 10 }}>
              <button className="livery-chip" onClick={props.onToggleCamera}>
                Cam: {hud.cameraMode.toUpperCase()}
              </button>
              <button className="livery-chip" onClick={props.onToggleGyro}>
                Gyro: {hud.gyroEnabled ? 'ON' : 'OFF'}
              </button>
              <button className="livery-chip" onClick={props.onRestart}>
                ↺ Restart
              </button>
              <button className="livery-chip" onClick={props.onExitToMenu}>
                Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Finish Podium + Rewards Overlay */}
      {hud.phase === 'finished' && (
        <div className="center-overlay">
          <div className="menu-card">
            <h1 className="game-title">P{hud.position} FINISH</h1>
            <p className="game-subtitle">
              {track.name} • {hud.timeOfDay.toUpperCase()} / {hud.weather.toUpperCase()}
              <br />
              Race: {formatTime(hud.raceTimeMs)} • Best: {formatTime(hud.bestLapMs)}
            </p>

            {lastRewards && (
              <div
                style={{
                  marginTop: 8,
                  padding: '7px 10px',
                  borderRadius: 10,
                  background: 'rgba(250,204,21,0.16)',
                  border: '1px solid rgba(250,204,21,0.45)',
                  fontSize: 12,
                  fontWeight: 800,
                }}
              >
                +{lastRewards.earnedCr} CR • +{lastRewards.earnedXp} XP
                {lastRewards.champPts > 0 ? ` • +${lastRewards.champPts} PTS` : ''}
                {lastRewards.newAchievements.length > 0 && (
                  <div style={{ fontSize: 10, color: '#fde047', marginTop: 2 }}>
                    Unlocked: {lastRewards.newAchievements.map((a) => a.title).join(', ')}
                  </div>
                )}
              </div>
            )}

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

            <button className="primary-btn" onClick={props.onRestart}>
              Race Again
            </button>
            <div className="chip-row" style={{ marginTop: 8 }}>
              <button className="livery-chip" onClick={props.onExitToMenu}>
                Return to Garage / Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
