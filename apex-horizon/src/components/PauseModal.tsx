import { Play, RotateCcw, Home, Settings, Camera } from 'lucide-react';

interface PauseModalProps {
  onResume: () => void;
  onRestart: () => void;
  onCycleCamera: () => void;
  onOpenSettings: () => void;
  onReturnTitle: () => void;
}

export function PauseModal({
  onResume,
  onRestart,
  onCycleCamera,
  onOpenSettings,
  onReturnTitle,
}: PauseModalProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/72">
      <div className="w-full max-w-sm bg-[#0c1018] border border-white/15 p-6 text-white">
        <h2 className="font-display text-3xl font-bold tracking-wider mb-1 text-center">
          Paused
        </h2>
        <p className="text-xs text-slate-400 text-center mb-6">
          Press Esc or P to resume racing
        </p>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold tracking-wider flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-slate-950" /> Resume
          </button>

          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 bg-white/5 hover:bg-white/12 border border-white/10 text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" /> Restart Race
          </button>

          <button
            type="button"
            onClick={onCycleCamera}
            className="w-full py-2.5 bg-white/5 hover:bg-white/12 border border-white/10 text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <Camera className="w-4 h-4" /> Switch Camera
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full py-2.5 bg-white/5 hover:bg-white/12 border border-white/10 text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <Settings className="w-4 h-4" /> Settings
          </button>

          <button
            type="button"
            onClick={onReturnTitle}
            className="w-full py-2.5 bg-transparent hover:bg-white/8 border border-white/10 text-sm text-slate-300 flex items-center justify-center gap-2 cursor-pointer mt-1"
          >
            <Home className="w-4 h-4" /> Main Menu
          </button>
        </div>
      </div>
    </div>
  );
}
