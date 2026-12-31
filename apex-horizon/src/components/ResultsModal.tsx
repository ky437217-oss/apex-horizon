import { Trophy, RotateCcw, Home, Car, Award } from 'lucide-react';
import { ACHIEVEMENTS_CATALOG } from '../game/catalog';
import { formatLapTime } from '../game/storage';
import type { RaceResults } from '../game/types';

interface ResultsModalProps {
  results: RaceResults;
  onPlayAgain: () => void;
  onOpenGarage: () => void;
  onReturnTitle: () => void;
}

export function ResultsModal({
  results,
  onPlayAgain,
  onOpenGarage,
  onReturnTitle,
}: ResultsModalProps) {
  const won = results.position === 1;
  const podium = results.position <= 3;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/78">
      <div className="w-full max-w-2xl bg-[#0c1018] border border-white/15 text-white flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-6 border-b border-white/10 flex items-center justify-between gap-4">
          <div>
            <div className={`text-xs uppercase tracking-widest font-semibold ${won ? 'text-amber-400' : podium ? 'text-emerald-400' : 'text-slate-400'}`}>
              {results.trackName} · {results.carName}
            </div>
            <h2 className="font-display text-4xl font-bold tracking-wider mt-1 flex items-center gap-3">
              <Trophy className={`w-8 h-8 ${won ? 'text-amber-400' : podium ? 'text-slate-200' : 'text-slate-500'}`} />
              <span>P{results.position} Finish</span>
            </h2>
          </div>

          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">Earned</div>
            <div className="font-mono-num text-xl font-bold text-amber-400">
              +${results.creditsEarned.toLocaleString()}
            </div>
            <div className="text-xs font-mono-num text-emerald-400">+{results.xpEarned} XP</div>
          </div>
        </div>

        {/* Summary Metrics */}
        <div className="p-6 overflow-y-auto race-scroll space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <ResultStat label="Total Time" value={formatLapTime(results.totalTimeMs)} />
            <ResultStat
              label={results.isNewBestLap ? 'New Best Lap!' : 'Best Lap'}
              value={formatLapTime(results.bestLapMs)}
              accent={results.isNewBestLap}
            />
            <ResultStat label="Top Speed" value={`${results.maxSpeedKmh ?? 0} km/h`} />
            <ResultStat label="Drift Score" value={results.driftScore.toLocaleString()} />
            <ResultStat label="Integrity" value={`${Math.max(0, 100 - results.damagePercent)}%`} />
          </div>

          {results.newAchievements && results.newAchievements.length > 0 && (
            <div className="p-3 bg-[rgba(245,158,11,0.12)] border border-amber-400/50 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-300">
                <Award className="w-4 h-4" />
                <span>Achievements Unlocked</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {results.newAchievements.map((id) => {
                  const def = ACHIEVEMENTS_CATALOG.find((a) => a.id === id);
                  return (
                    <span
                      key={id}
                      className="px-2.5 py-1 bg-amber-500/20 border border-amber-400/40 text-xs text-white"
                    >
                      {def ? `${def.title} (+$${def.rewardCredits.toLocaleString()})` : id}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* Classification Table */}
          <div>
            <h3 className="text-xs uppercase tracking-wider text-slate-400 mb-2">
              Race Standings
            </h3>
            <div className="divide-y divide-white/10 border border-white/10">
              {results.standings.map((row) => (
                <div
                  key={`${row.position}-${row.name}`}
                  className={`flex items-center justify-between px-4 py-2 text-sm ${
                    row.isPlayer ? 'bg-[rgba(245,158,11,0.14)] font-semibold' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono-num w-6 text-amber-400">P{row.position}</span>
                    <span className="truncate text-white">{row.name}</span>
                    <span className="text-xs text-slate-400 hidden sm:inline truncate">
                      {row.carName}
                    </span>
                  </div>
                  <div className="font-mono-num text-xs text-slate-300">
                    {row.position === 1
                      ? formatLapTime(row.timeMs)
                      : `+${(row.gapMs / 1000).toFixed(2)}s`}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="p-5 border-t border-white/10 flex flex-wrap gap-2.5 justify-end bg-[#090c13]">
          <button
            type="button"
            onClick={onReturnTitle}
            className="px-4 py-2.5 text-sm border border-white/15 text-slate-300 hover:text-white flex items-center gap-2 cursor-pointer"
          >
            <Home className="w-4 h-4" /> Menu
          </button>
          <button
            type="button"
            onClick={onOpenGarage}
            className="px-4 py-2.5 text-sm border border-white/15 text-slate-200 hover:bg-white/10 flex items-center gap-2 cursor-pointer"
          >
            <Car className="w-4 h-4" /> Garage
          </button>
          <button
            type="button"
            data-start="true"
            onClick={onPlayAgain}
            className="px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm tracking-wider flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" /> Race Again
          </button>
        </div>
      </div>
    </div>
  );
}

function ResultStat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="p-3 bg-white/[0.03] border border-white/10">
      <div className={`text-[11px] ${accent ? 'text-emerald-400 font-semibold' : 'text-slate-400'}`}>
        {label}
      </div>
      <div className="font-mono-num text-base font-bold text-white mt-0.5">{value}</div>
    </div>
  );
}
