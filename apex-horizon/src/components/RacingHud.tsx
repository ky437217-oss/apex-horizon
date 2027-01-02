import { Volume2, VolumeX, Camera, Pause, RotateCcw } from 'lucide-react';
import { formatLapTime } from '../game/storage';
import type { CompiledTrack } from '../game/trackMath';
import type { HudSnapshot } from '../game/types';
import type { TouchInputState } from '../game/engine';

interface RacingHudProps {
  hud: HudSnapshot;
  track: CompiledTrack;
  showTouchControls: boolean;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onReset: () => void;
  onTouchChange: (partial: Partial<TouchInputState>) => void;
}

function formatTimeOfDay(hour: number): string {
  const h = Math.floor(hour) % 24;
  const m = Math.floor((hour % 1) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function getWeatherLabel(weather: HudSnapshot['activeWeather']): string {
  switch (weather) {
    case 'light_rain':
      return 'Light Rain';
    case 'heavy_rain':
      return 'Heavy Rain';
    case 'rain':
      return 'Rain';
    case 'fog':
      return 'Fog';
    case 'night':
      return 'Night';
    case 'cloudy':
      return 'Cloudy';
    default:
      return 'Clear';
  }
}

export function RacingHud({
  hud,
  track,
  showTouchControls,
  onCycleCamera,
  onToggleMute,
  onPause,
  onReset,
  onTouchChange,
}: RacingHudProps) {
  const rpmRatio = Math.max(0, Math.min(1, hud.rpm / Math.max(1, hud.redlineRpm)));
  const arcTotal = 204;
  const arcDash = arcTotal * rpmRatio;
  const rpmColor = rpmRatio > 0.88 ? '#ef4444' : rpmRatio > 0.72 ? '#f59e0b' : '#38bdf8';

  const gearLabel = hud.gear === -1 ? 'R' : hud.gear === 0 ? 'N' : String(hud.gear);
  const weatherText = getWeatherLabel(hud.activeWeather);
  const speedVignetteOpacity = hud.nitroActive
    ? 0.44
    : Math.max(0, Math.min(0.28, (hud.speedKmh - 210) / 420));

  const brakeHeatColor =
    hud.brakeHeat > 0.65
      ? 'text-red-400 font-bold'
      : hud.brakeHeat > 0.3
        ? 'text-amber-400 font-bold'
        : 'text-slate-600';

  const tireTemp = hud.tireTemp ?? 0.65;
  const tireTempColor =
    tireTemp > 0.88
      ? 'text-red-400 font-bold'
      : tireTemp >= 0.45
        ? 'text-emerald-400 font-bold'
        : 'text-sky-400 font-bold';

  const progressPct = Math.max(0, Math.min(100, hud.raceProgressPct ?? 0));

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3.5 sm:p-5">
      {/* Subtle speed / nitro vignette */}
      {speedVignetteOpacity > 0.01 && (
        <div
          className="pointer-events-none fixed inset-0 -z-10"
          style={{
            boxShadow: hud.nitroActive
              ? `inset 0 0 115px rgba(56,189,248,${speedVignetteOpacity.toFixed(2)})`
              : `inset 0 0 95px rgba(0,0,0,${(speedVignetteOpacity * 1.4).toFixed(2)})`,
          }}
        />
      )}

      {/* TOP ROW: GT3 Motorsport Timing Tower (Left) + Utility Controls (Right) */}
      <div className="flex items-start justify-between gap-4">
        <div className="bg-[rgba(7,10,16,0.85)] border border-white/12 border-l-2 border-l-amber-500">
          <div className="flex items-stretch gap-4 sm:gap-5 px-4 py-2.5">
            {hud.mode !== 'time_trial' && hud.mode !== 'free_roam' && hud.mode !== 'drift_challenge' && (
              <div>
                <div className="text-[9px] uppercase tracking-[0.18em] text-slate-400">Pos</div>
                <div className="font-display font-bold text-3xl leading-none text-white hud-text-shadow">
                  <span className="text-amber-400 text-lg mr-0.5">P</span>
                  {hud.position}
                  <span className="text-sm text-slate-400 font-normal">/{hud.totalRacers}</span>
                </div>
              </div>
            )}

            {hud.mode !== 'free_roam' && (
              <div>
                <div className="text-[9px] uppercase tracking-[0.18em] text-slate-400">Lap</div>
                <div className="font-display font-bold text-3xl leading-none text-white hud-text-shadow">
                  {hud.lap}
                  <span className="text-sm text-slate-400 font-normal">/{hud.totalLaps}</span>
                </div>
              </div>
            )}

            {hud.mode !== 'free_roam' && (
              <div className="hidden sm:block">
                <div className="text-[9px] uppercase tracking-[0.18em] text-slate-400">Sec</div>
                <div className="font-mono-num font-bold text-2xl leading-none text-sky-400 pt-0.5">
                  S{hud.sector ?? 1}
                </div>
              </div>
            )}

            <div className="border-l border-white/12 pl-4">
              <div className="text-[9px] uppercase tracking-[0.18em] text-slate-400">
                {hud.mode === 'drift_challenge' ? 'Drift Score' : 'Lap Time'}
              </div>
              <div className="font-mono-num text-xl font-bold text-amber-400 leading-tight">
                {hud.mode === 'drift_challenge'
                  ? hud.driftTotal.toLocaleString()
                  : formatLapTime(hud.currentLapMs)}
              </div>
              <div className="text-[10px] font-mono-num text-slate-300">
                BEST {formatLapTime(hud.bestLapMs)}
              </div>
            </div>

            <div className="hidden md:flex flex-col justify-center pl-4 border-l border-white/12 text-[11px] text-slate-300">
              <div className="font-display font-semibold tracking-wide text-white uppercase">
                {hud.trackName}
              </div>
              <div className="text-slate-400 font-mono-num text-[10px]">
                {weatherText} · {formatTimeOfDay(hud.timeOfDayHour)}
              </div>
            </div>
          </div>

          {/* Hairline Overall Race Progress Bar */}
          {hud.mode !== 'free_roam' && (
            <div className="h-[3px] w-full bg-white/10">
              <div
                className="h-full bg-amber-500 transition-[width] duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          )}
        </div>

        {/* Top-Right Compact Utility Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Change Camera"
            title={`Camera: ${hud.cameraMode} [C]`}
            onClick={(e) => {
              e.currentTarget.blur();
              onCycleCamera();
            }}
            className="h-9 px-2.5 bg-[rgba(7,10,16,0.85)] hover:bg-[rgba(30,41,59,0.95)] border border-white/15 text-slate-100 flex items-center gap-1.5 text-[11px] capitalize cursor-pointer"
          >
            <Camera className="w-4 h-4 text-amber-400" />
            <span className="hidden sm:inline">{hud.cameraMode}</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Reset Vehicle"
            title="Reset Car [R]"
            onClick={(e) => {
              e.currentTarget.blur();
              onReset();
            }}
            className="w-9 h-9 bg-[rgba(7,10,16,0.85)] hover:bg-[rgba(30,41,59,0.95)] border border-white/15 text-slate-100 flex items-center justify-center cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label={hud.muted ? 'Unmute Audio' : 'Mute Audio'}
            title="Mute [M]"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-9 h-9 bg-[rgba(7,10,16,0.85)] hover:bg-[rgba(30,41,59,0.95)] border border-white/15 text-slate-100 flex items-center justify-center cursor-pointer"
          >
            {hud.muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause Race"
            title="Pause [Esc / P]"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-9 h-9 bg-[rgba(7,10,16,0.85)] hover:bg-[rgba(30,41,59,0.95)] border border-white/15 text-slate-100 flex items-center justify-center cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* CENTER-TOP TRANSIENT BANNERS */}
      <div className="flex flex-col items-center justify-center pointer-events-none my-auto gap-2">
        {hud.countdown >= 0 && (
          <div
            className={`font-display font-bold italic text-7xl sm:text-8xl tracking-wider hud-text-shadow ${
              hud.countdown === 0 ? 'apex-go-cue text-emerald-400' : 'text-amber-400'
            }`}
          >
            {hud.countdown === 0 ? 'GO!' : hud.countdown}
          </div>
        )}

        {hud.wrongWay && hud.countdown < 0 && (
          <div className="px-5 py-1.5 bg-red-600/90 border border-red-300/40 text-white font-display font-bold text-xl tracking-widest uppercase">
            Wrong Way — Press R
          </div>
        )}

        {hud.lapBanner && hud.countdown < 0 && (
          <div className="px-6 py-2 bg-[rgba(7,10,16,0.9)] border border-amber-400/70 text-amber-400 font-display font-bold text-2xl tracking-wider uppercase">
            {hud.lapBanner}
          </div>
        )}

        {(hud.isDrifting || hud.driftCurrent > 30) && hud.countdown < 0 && (
          <div className="text-center hud-text-shadow">
            <div className="font-mono-num text-2xl font-bold text-amber-400">
              +{hud.driftCurrent.toLocaleString()} ×{hud.driftCombo}
            </div>
            <div className="text-[10px] uppercase tracking-[0.2em] text-white">Drift</div>
          </div>
        )}

        {hud.nearMissToast && (
          <div className="font-display font-bold text-lg text-sky-400 hud-text-shadow">
            {hud.nearMissToast} · +NOS
          </div>
        )}
      </div>

      {/* BOTTOM ROW: Circuit Mini-Map (Left) + Motorsport Telemetry Cluster (Right) */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left Projected Mini-Map */}
        <div className="hidden sm:block bg-[rgba(7,10,16,0.85)] border border-white/12 p-2.5">
          <MiniMap track={track} racers={hud.minimapRacers} />
          <div className="flex items-center justify-between text-[10px] text-slate-400 mt-1.5 px-0.5 font-mono-num border-t border-white/10 pt-1">
            <span>
              DMG <span className={hud.damage > 40 ? 'text-red-400 font-bold' : 'text-slate-200'}>{hud.damage}%</span>
            </span>
            {hud.mode !== 'free_roam' && <span>{Math.round(progressPct)}%</span>}
            {hud.nearMisses > 0 && <span className="text-sky-400">PASS {hud.nearMisses}</span>}
          </div>
        </div>

        {/* Bottom-Right GT3 Telemetry Cluster (8-Segment RPM LEDs + NOS + Speed/Gear + Assists) */}
        <div className="ml-auto bg-[rgba(7,10,16,0.86)] border border-white/12 border-r-2 border-r-amber-500 px-4 pt-2.5 pb-3">
          {/* 8-Segment F1/GT3 LED Shift-Light Bar */}
          <div className="flex items-center gap-1 mb-2" aria-hidden="true">
            {Array.from({ length: 8 }).map((_, i) => {
              const threshold = (i + 1) / 8;
              const lit = rpmRatio >= threshold * 0.94;
              const segColor =
                i < 3 ? 'bg-emerald-400' : i < 6 ? 'bg-amber-400' : 'bg-red-500';
              return (
                <div
                  key={i}
                  className={`h-1.5 flex-1 ${lit ? segColor : 'bg-white/10'}`}
                />
              );
            })}
          </div>

          <div className="flex items-end gap-3.5">
            {/* Vertical Nitro Gauge */}
            <div className="flex flex-col items-center gap-1">
              <span className="text-[9px] font-bold tracking-[0.18em] text-sky-400">NOS</span>
              <div className="w-2.5 h-20 bg-white/10 overflow-hidden flex flex-col justify-end">
                <div
                  className={`w-full transition-[height] duration-75 ${
                    hud.nitroActive ? 'bg-sky-300' : 'bg-sky-500'
                  }`}
                  style={{ height: `${Math.max(0, Math.min(100, hud.nitro))}%` }}
                />
              </div>
            </div>

            {/* Radial RPM Tachometer + Speed + Gear */}
            <div className="relative w-[142px] h-[106px] flex items-center justify-center">
              <svg viewBox="0 0 140 110" className="w-full h-full">
                <path
                  d="M 18 92 A 54 54 0 1 1 122 92"
                  fill="none"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="8"
                  strokeLinecap="butt"
                />
                <path
                  d="M 18 92 A 54 54 0 1 1 122 92"
                  fill="none"
                  stroke={rpmColor}
                  strokeWidth="8"
                  strokeDasharray={`${arcDash} 400`}
                  strokeLinecap="butt"
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center pt-3">
                <div className="font-mono-num text-4xl font-bold leading-none text-white">
                  {hud.speedKmh}
                </div>
                <div className="text-[9px] tracking-[0.2em] text-slate-400 mt-0.5">KM/H</div>
                <div className="flex items-center gap-2 mt-1">
                  <span className="font-display font-bold text-xl leading-none text-amber-400">
                    {gearLabel}
                  </span>
                  <span className="text-[9px] font-mono-num text-slate-400">
                    {hud.transmission === 'manual' ? 'MAN Q/E' : 'AUTO'}
                  </span>
                </div>
              </div>
            </div>

            {/* Live Systems Column: Tire Temp, Brake Rotor Heat, ABS, TC */}
            <div className="hidden sm:flex flex-col gap-1 text-[9px] font-mono-num tracking-wider pb-1 border-l border-white/10 pl-2.5">
              <span className={tireTempColor} title={`Tire Temp ${Math.round(tireTemp * 100)}%`}>
                TIRE
              </span>
              <span className={brakeHeatColor}>BRK</span>
              <span className={hud.absActive ? 'text-amber-400 font-bold' : 'text-slate-600'}>
                ABS
              </span>
              <span className={hud.tractionActive ? 'text-sky-400 font-bold' : 'text-slate-600'}>
                TC
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* MOBILE / TOUCH CONTROLS */}
      {showTouchControls && (
        <div className="pointer-events-auto fixed bottom-28 inset-x-3 flex items-end justify-between z-30">
          <div className="flex gap-2">
            <TouchBtn
              label="◀"
              ariaLabel="Steer Left"
              onDown={() => onTouchChange({ left: true })}
              onUp={() => onTouchChange({ left: false })}
            />
            <TouchBtn
              label="▶"
              ariaLabel="Steer Right"
              onDown={() => onTouchChange({ right: true })}
              onUp={() => onTouchChange({ right: false })}
            />
          </div>

          <div className="flex gap-2 items-end">
            <TouchBtn
              label="NOS"
              ariaLabel="Nitro Boost"
              compact
              accent="bg-sky-600/80 border-sky-300/60"
              onDown={() => onTouchChange({ nitro: true })}
              onUp={() => onTouchChange({ nitro: false })}
            />
            <TouchBtn
              label="DRIFT"
              ariaLabel="Handbrake"
              compact
              accent="bg-amber-600/80 border-amber-300/60"
              onDown={() => onTouchChange({ handbrake: true })}
              onUp={() => onTouchChange({ handbrake: false })}
            />
            <TouchBtn
              label="BRK"
              ariaLabel="Brake"
              accent="bg-red-700/80 border-red-400/60"
              onDown={() => onTouchChange({ brake: true })}
              onUp={() => onTouchChange({ brake: false })}
            />
            <TouchBtn
              label="GAS"
              ariaLabel="Accelerate"
              accent="bg-emerald-600/85 border-emerald-300/60"
              onDown={() => onTouchChange({ throttle: true })}
              onUp={() => onTouchChange({ throttle: false })}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function TouchBtn({
  label,
  ariaLabel,
  compact,
  accent,
  onDown,
  onUp,
}: {
  label: string;
  ariaLabel: string;
  compact?: boolean;
  accent?: string;
  onDown: () => void;
  onUp: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onPointerDown={(e) => {
        e.preventDefault();
        onDown();
      }}
      onPointerUp={onUp}
      onPointerLeave={onUp}
      onPointerCancel={onUp}
      className={`${
        compact ? 'w-12 h-11 text-[10px]' : 'w-14 h-14 text-sm'
      } ${
        accent ?? 'bg-[rgba(10,14,22,0.8)] border-white/25'
      } border font-display font-bold text-white flex items-center justify-center active:scale-95 touch-none select-none`}
    >
      {label}
    </button>
  );
}

function MiniMap({
  track,
  racers,
}: {
  track: CompiledTrack;
  racers: HudSnapshot['minimapRacers'];
}) {
  const w = 136;
  const h = 104;
  const pad = 12;
  const b = track.bounds;
  const spanX = Math.max(1, b.maxX - b.minX);
  const spanZ = Math.max(1, b.maxZ - b.minZ);
  const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
  const offsetX = (w - spanX * scale) * 0.5;
  const offsetY = (h - spanZ * scale) * 0.5;

  const toX = (x: number) => offsetX + (x - b.minX) * scale;
  const toY = (z: number) => h - (offsetY + (z - b.minZ) * scale);

  const pathD = track.minimapPoints
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${toX(p.x).toFixed(1)} ${toY(p.z).toFixed(1)}`)
    .join(' ') + ' Z';

  const sf = track.minimapPoints[0];

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label="Track mini-map">
      <path d={pathD} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="6" strokeLinejoin="round" />
      <path d={pathD} fill="none" stroke="rgba(255,255,255,0.72)" strokeWidth="1.5" strokeLinejoin="round" />
      {sf && (
        <rect
          x={toX(sf.x) - 3.5}
          y={toY(sf.z) - 2}
          width={7}
          height={4}
          fill="#ffffff"
          opacity={0.9}
        />
      )}
      {racers.map((r) => (
        <circle
          key={r.id}
          cx={toX(r.x)}
          cy={toY(r.z)}
          r={r.isPlayer ? 4.4 : r.isTraffic ? 2.1 : 3.0}
          fill={r.color}
          stroke={r.isPlayer ? '#070a10' : 'none'}
          strokeWidth={r.isPlayer ? 1.5 : 0}
        />
      ))}
    </svg>
  );
}
