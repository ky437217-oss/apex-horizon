import { useRef, useState } from 'react';
import { X, Check, Lock, RotateCw } from 'lucide-react';
import {
  CAR_CATALOG,
  CAR_CATEGORIES,
  getEffectiveCarSpec,
  LIVERY_PRESETS,
  PAINT_PRESETS,
  UPGRADE_COSTS,
  WHEEL_PRESETS,
} from '../game/catalog';
import type {
  CarCategory,
  CarSpec,
  CarUpgrades,
  LiveryId,
  PaintFinish,
  PlayerProfile,
} from '../game/types';
import { PBR_PRESETS, PBR_SURFACES, type PbrMaterialSettings, type PbrSurfaceId } from '../game/pbr';

interface GarageModalProps {
  profile: PlayerProfile;
  onClose: () => void;
  onPreview: (
    carId: string,
    hex: string,
    finish: PaintFinish,
    wheelHex: string,
    livery: LiveryId,
  ) => void;
  onOrbit: (deltaYaw: number, deltaPitch: number) => void;
  onPbrPreview: (surface: PbrSurfaceId, settings: PbrMaterialSettings) => void;
  onBuyCar: (car: CarSpec) => void;
  onSelectCar: (carId: string) => void;
  onUpdatePaint: (
    carId: string,
    hex: string,
    finish: PaintFinish,
    wheelHex: string,
    livery: LiveryId,
  ) => void;
  onBuyUpgrade: (carId: string, part: keyof CarUpgrades) => void;
}

const UPGRADE_PARTS: Array<{ key: keyof CarUpgrades; label: string }> = [
  { key: 'engine', label: 'Engine' },
  { key: 'brakes', label: 'Brakes' },
  { key: 'suspension', label: 'Susp.' },
  { key: 'tires', label: 'Tires' },
];

export function GarageModal({
  profile,
  onClose,
  onPreview,
  onOrbit,
  onPbrPreview,
  onBuyCar,
  onSelectCar,
  onUpdatePaint,
  onBuyUpgrade,
}: GarageModalProps) {
  const [category, setCategory] = useState<CarCategory | 'all'>('all');
  const [activeCarId, setActiveCarId] = useState<string>(profile.selectedCarId);
  const [panelTab, setPanelTab] = useState<'visual' | 'pbr' | 'tune'>('visual');
  const [pbrSurface, setPbrSurface] = useState<PbrSurfaceId>('paint');
  const [pbrSettings, setPbrSettings] = useState<PbrMaterialSettings>({ ...PBR_PRESETS.paint });
  const dragRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  const filtered =
    category === 'all'
      ? CAR_CATALOG
      : CAR_CATALOG.filter((c) => c.category === category);

  const baseCar = CAR_CATALOG.find((c) => c.id === activeCarId) ?? CAR_CATALOG[0];
  const upgrades: CarUpgrades = profile.carUpgrades?.[baseCar.id] ?? {
    engine: 0,
    brakes: 0,
    suspension: 0,
    tires: 0,
  };
  const car = getEffectiveCarSpec(baseCar, upgrades);
  const isOwned = profile.ownedCars.includes(baseCar.id);
  const paint = profile.carPaints[baseCar.id] ?? {
    hex: baseCar.defaultPaint,
    finish: 'metallic' as PaintFinish,
    wheelHex: '#b8c0cc',
    livery: 'none' as LiveryId,
  };
  const activeLivery: LiveryId = paint.livery ?? 'none';

  const handleInspect = (c: CarSpec) => {
    setActiveCarId(c.id);
    const p = profile.carPaints[c.id] ?? {
      hex: c.defaultPaint,
      finish: 'metallic' as PaintFinish,
      wheelHex: '#b8c0cc',
      livery: 'none' as LiveryId,
    };
    onPreview(c.id, p.hex, p.finish, p.wheelHex, p.livery ?? 'none');
    onPbrPreview(pbrSurface, pbrSettings);
  };

  const handlePaint = (hex: string, finish: PaintFinish) => {
    onPreview(baseCar.id, hex, finish, paint.wheelHex, activeLivery);
    onPbrPreview(pbrSurface, pbrSettings);
    onUpdatePaint(baseCar.id, hex, finish, paint.wheelHex, activeLivery);
  };

  const handleWheel = (wheelHex: string) => {
    onPreview(baseCar.id, paint.hex, paint.finish, wheelHex, activeLivery);
    onPbrPreview(pbrSurface, pbrSettings);
    onUpdatePaint(baseCar.id, paint.hex, paint.finish, wheelHex, activeLivery);
  };

  const handleLivery = (livery: LiveryId) => {
    onPreview(baseCar.id, paint.hex, paint.finish, paint.wheelHex, livery);
    onPbrPreview(pbrSurface, pbrSettings);
    onUpdatePaint(baseCar.id, paint.hex, paint.finish, paint.wheelHex, livery);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dragRef.current = { x: e.clientX, y: e.clientY, active: true };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.x;
    const dy = e.clientY - dragRef.current.y;
    dragRef.current.x = e.clientX;
    dragRef.current.y = e.clientY;
    onOrbit(-dx * 0.0085, dy * 0.006);
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between p-4 md:p-6 pointer-events-none">
      {/* Transparent 360-degree drag-to-orbit inspection zone behind UI panels */}
      <div
        role="presentation"
        aria-label="Drag to rotate car preview"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="pointer-events-auto fixed inset-0 -z-10 cursor-grab active:cursor-grabbing"
      />

      {/* Top Bar */}
      <div className="pointer-events-auto flex items-center justify-between gap-4 bg-[rgba(10,13,20,0.92)] border border-white/10 px-5 py-3">
        <div>
          <h2 className="font-display text-xl font-bold tracking-wider text-white">
            Garage &amp; Showroom
          </h2>
          <p className="text-xs text-slate-400 flex items-center gap-1.5">
            <RotateCw className="w-3 h-3 text-amber-400" />
            <span>Drag anywhere to inspect in 360°, apply liveries, and tune performance</span>
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wider text-slate-400">Credits</div>
            <div className="font-mono-num text-sm font-bold text-amber-400">
              ${profile.credits.toLocaleString()}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Garage"
            className="p-2 bg-white/5 hover:bg-white/15 border border-white/10 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Bottom & Right Dock (keeps 3D car centerpiece visible in center!) */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-end justify-between gap-4">
        {/* Left/Bottom Car Picker */}
        <div className="pointer-events-auto w-full lg:w-[56%] bg-[rgba(10,13,20,0.92)] border border-white/10 p-4">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-3 race-scroll">
            {CAR_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer border transition-colors ${
                  category === cat.id
                    ? 'bg-amber-500 text-slate-950 border-amber-400'
                    : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-[168px] overflow-y-auto race-scroll pr-1">
            {filtered.map((c) => {
              const owned = profile.ownedCars.includes(c.id);
              const selected = c.id === activeCarId;
              const cEff = getEffectiveCarSpec(c, profile.carUpgrades?.[c.id]);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleInspect(c)}
                  className={`p-3 text-left border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[rgba(245,158,11,0.16)] border-amber-400'
                      : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.09]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 text-[10px] uppercase tracking-wider text-slate-400">
                    <span>{c.category}</span>
                    {owned ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <Lock className="w-3 h-3 text-amber-400 shrink-0" />
                    )}
                  </div>
                  <div className="font-display font-bold text-sm text-white truncate mt-0.5">
                    {c.name}
                  </div>
                  <div className="text-[11px] font-mono-num text-slate-300 mt-1 flex items-center justify-between">
                    <span>{cEff.powerHp} HP</span>
                    <span className={owned ? 'text-emerald-400' : 'text-amber-400'}>
                      {owned ? 'Owned' : `$${(c.price / 1000).toFixed(0)}k`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Specs, Paint/Livery & Performance Upgrade Panel */}
        <div className="pointer-events-auto w-full lg:w-[42%] max-w-md bg-[rgba(10,13,20,0.92)] border border-white/10 p-4">
          <div className="flex items-start justify-between gap-3 mb-2">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-amber-400">
                {car.brand} · {car.year} · {car.category}
              </div>
              <h3 className="font-display text-2xl font-bold text-white leading-tight">{car.name}</h3>
            </div>
            <div className="text-right font-mono-num">
              <div className="text-sm font-bold text-white">{car.topSpeedKmh} km/h</div>
              <div className="text-[11px] text-slate-400">
                {car.powerHp} HP · {car.weightKg} kg
              </div>
            </div>
          </div>

          {/* Compact stat bars (live upgraded values) */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 mb-3 text-[11px]">
            <StatBar label="Speed" val={car.stats.speed} />
            <StatBar label="Accel" val={car.stats.acceleration} />
            <StatBar label="Handling" val={car.stats.handling} />
            <StatBar label="Braking" val={car.stats.braking} />
          </div>

          {/* Tabs: Paint & Livery / PBR Viewer / Upgrades */}
          <div className="flex border-b border-white/10 mb-3 text-[10px] sm:text-xs">
            <button
              type="button"
              onClick={() => setPanelTab('visual')}
              className={`flex-1 py-1.5 font-semibold tracking-wider uppercase cursor-pointer border-b-2 transition-colors ${
                panelTab === 'visual' ? 'border-amber-400 text-amber-400' : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              Paint
            </button>
            <button
              type="button"
              onClick={() => {
                setPanelTab('pbr');
                onPbrPreview(pbrSurface, pbrSettings);
              }}
              className={`flex-1 py-1.5 font-semibold tracking-wider uppercase cursor-pointer border-b-2 transition-colors ${
                panelTab === 'pbr' ? 'border-cyan-400 text-cyan-300' : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              PBR Viewer
            </button>
            <button
              type="button"
              onClick={() => setPanelTab('tune')}
              className={`flex-1 py-1.5 font-semibold tracking-wider uppercase cursor-pointer border-b-2 transition-colors ${
                panelTab === 'tune' ? 'border-amber-400 text-amber-400' : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              Performance
            </button>
          </div>

          {panelTab === 'visual' ? (
            <div className="space-y-3 mb-4">
              {/* Paint Swatches */}
              <div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1.5">
                  <span>Paint Finish</span>
                  <span className="capitalize text-slate-200">{paint.finish}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PAINT_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      title={`${p.name} (${p.finish})`}
                      aria-label={`Paint ${p.name}`}
                      onClick={() => handlePaint(p.hex, p.finish)}
                      className={`w-6 h-6 rounded-sm border cursor-pointer transition-transform ${
                        paint.hex.toLowerCase() === p.hex.toLowerCase()
                          ? 'border-white scale-110'
                          : 'border-white/25 hover:scale-105'
                      }`}
                      style={{ backgroundColor: p.hex }}
                    />
                  ))}
                </div>
              </div>

              {/* Livery Selector */}
              <div>
                <div className="text-[11px] text-slate-400 mb-1.5">Livery Pattern</div>
                <div className="grid grid-cols-4 gap-1.5">
                  {LIVERY_PRESETS.map((liv) => (
                    <button
                      key={liv.id}
                      type="button"
                      onClick={() => handleLivery(liv.id)}
                      className={`py-1.5 text-[10px] font-medium border cursor-pointer transition-colors ${
                        activeLivery === liv.id
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                          : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                      }`}
                    >
                      {liv.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Wheel Finish Swatches */}
              <div>
                <div className="text-[11px] text-slate-400 mb-1.5">Wheel Alloy</div>
                <div className="flex items-center gap-2">
                  {WHEEL_PRESETS.map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      aria-label={`Wheels ${w.name}`}
                      title={w.name}
                      onClick={() => handleWheel(w.hex)}
                      className={`w-6 h-6 rounded-full border cursor-pointer ${
                        paint.wheelHex.toLowerCase() === w.hex.toLowerCase()
                          ? 'border-amber-400 scale-110'
                          : 'border-white/25'
                      }`}
                      style={{ backgroundColor: w.hex }}
                    />
                  ))}
                </div>
              </div>
            </div>
          ) : panelTab === 'pbr' ? (
            <div className="space-y-3 mb-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-cyan-300 font-bold">Live PBR material lab</div>
                  <p className="text-[10px] text-slate-400">Drag the car behind this panel to inspect reflections at 360°.</p>
                </div>
                <span className="text-[9px] px-2 py-1 border border-cyan-400/30 text-cyan-200 bg-cyan-400/10">LIVE PREVIEW</span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {PBR_SURFACES.map((surface) => (
                  <button
                    key={surface.id}
                    type="button"
                    onClick={() => {
                      setPbrSurface(surface.id);
                      const preset = { ...PBR_PRESETS[surface.id] };
                      setPbrSettings(preset);
                      onPbrPreview(surface.id, preset);
                    }}
                    className={`px-2.5 py-2 text-left border transition-colors ${
                      pbrSurface === surface.id
                        ? 'border-cyan-300 bg-cyan-400/15 text-white'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'
                    }`}
                  >
                    <span className="block text-[11px] font-bold">{surface.label}</span>
                    <span className="block text-[9px] text-slate-400 mt-0.5">{surface.description}</span>
                  </button>
                ))}
              </div>

              <div className="p-3 bg-slate-950/60 border border-white/10 space-y-3">
                {([
                  { key: 'metalness', label: 'Metalness' },
                  { key: 'roughness', label: 'Roughness' },
                  { key: 'clearcoat', label: 'Clearcoat' },
                ] as const).map(({ key, label }) => (
                  <label key={key} className="block">
                    <span className="flex items-center justify-between text-[11px] text-slate-300 mb-1">
                      <span>{label}</span>
                      <span className="font-mono-num text-cyan-200">{pbrSettings[key].toFixed(2)}</span>
                    </span>
                    <input
                      type="range"
                      min="0"
                      max="1"
                      step="0.01"
                      value={pbrSettings[key]}
                      onChange={(event) => {
                        const next = { ...pbrSettings, [key]: Number(event.target.value) };
                        setPbrSettings(next);
                        onPbrPreview(pbrSurface, next);
                      }}
                      className="w-full accent-cyan-400"
                    />
                  </label>
                ))}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                  <span className="text-[10px] text-slate-400">Preview settings are not saved to your career profile.</span>
                  <button
                    type="button"
                    onClick={() => {
                      const preset = { ...PBR_PRESETS[pbrSurface] };
                      setPbrSettings(preset);
                      onPbrPreview(pbrSurface, preset);
                    }}
                    className="shrink-0 px-2.5 py-1.5 text-[10px] font-bold border border-cyan-400/40 text-cyan-200 hover:bg-cyan-400/10"
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-2 mb-4">
              {UPGRADE_PARTS.map(({ key, label }) => {
                const lvl = upgrades[key];
                const isMax = lvl >= 3;
                const cost = isMax ? 0 : UPGRADE_COSTS[lvl + 1];
                const canAfford = isOwned && !isMax && profile.credits >= cost;
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 bg-white/[0.03] border border-white/10"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="text-xs font-medium text-white w-12">{label}</span>
                      <div className="flex items-center gap-1" aria-label={`${label} stage ${lvl} of 3`}>
                        {[1, 2, 3].map((pip) => (
                          <span
                            key={pip}
                            className={`w-4 h-1.5 ${
                              pip <= lvl ? 'bg-amber-400' : 'bg-white/15'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-[10px] font-mono-num text-slate-400">
                        S{lvl}/3
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => onBuyUpgrade(baseCar.id, key)}
                      className={`px-2.5 py-1 text-[10px] font-mono-num font-bold border ${
                        isMax
                          ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30 cursor-default'
                          : !isOwned
                            ? 'bg-white/5 text-slate-500 border-white/10 cursor-not-allowed'
                            : canAfford
                              ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-400 cursor-pointer'
                              : 'bg-white/5 text-slate-400 border-white/10 cursor-not-allowed'
                      }`}
                    >
                      {isMax ? 'MAX' : !isOwned ? 'Own First' : `$${(cost / 1000).toFixed(1)}k`}
                    </button>
                  </div>
                );
              })}
              <p className="text-[10px] text-slate-400 pt-0.5">
                Upgrades directly modify power, mass, downforce, braking, and lateral tire grip.
              </p>
            </div>
          )}

          {/* Buy or Equip Action */}
          {isOwned ? (
            <button
              type="button"
              onClick={() => {
                onSelectCar(baseCar.id);
                onClose();
              }}
              className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold tracking-wider text-sm cursor-pointer"
            >
              {profile.selectedCarId === baseCar.id ? 'Selected — Back to Menu' : 'Select & Drive'}
            </button>
          ) : (
            <button
              type="button"
              disabled={profile.credits < baseCar.price}
              onClick={() => onBuyCar(baseCar)}
              className={`w-full py-2.5 font-display font-bold tracking-wider text-sm border ${
                profile.credits >= baseCar.price
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-400 cursor-pointer'
                  : 'bg-white/5 text-slate-400 border-white/10 cursor-not-allowed'
              }`}
            >
              {profile.credits >= baseCar.price
                ? `Purchase Car ($${baseCar.price.toLocaleString()})`
                : `Need $${(baseCar.price - profile.credits).toLocaleString()} More`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function StatBar({ label, val }: { label: string; val: number }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-14 text-slate-400">{label}</span>
      <div className="flex-1 h-1.5 bg-white/10 overflow-hidden">
        <div
          className="h-full bg-amber-400"
          style={{ width: `${Math.min(100, val * 10)}%` }}
        />
      </div>
      <span className="w-6 text-right font-mono-num text-slate-200">{val.toFixed(1)}</span>
    </div>
  );
}
