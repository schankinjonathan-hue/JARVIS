import React from 'react';
import { Plus } from 'lucide-react';

interface Props {
  onOpenDrawer: () => void;
  onNewChat?: () => void;
}

export const HeaderNav: React.FC<Props> = ({
  onOpenDrawer,
  onNewChat,
}) => {
  return (
    <div className="fixed top-3 left-3 z-40 flex items-center gap-2">
      <button
        type="button"
        onClick={onOpenDrawer}
        className="group relative w-9 h-9 rounded-xl bg-[#030712]/90 hover:bg-slate-950 border border-blue-500/30 hover:border-cyan-400/65 text-slate-200 hover:text-cyan-200 shadow-[0_0_16px_rgba(29,78,216,0.2)] hover:shadow-[0_0_24px_rgba(56,189,248,0.38)] flex flex-col items-center justify-center gap-[3.5px] transition duration-200 cursor-pointer"
        title="Menü öffnen"
        aria-label="Menü öffnen"
      >
        <span className="w-4 h-[1.5px] rounded-full bg-current transition-all duration-200" />
        <span className="w-2.5 group-hover:w-4 h-[1.5px] rounded-full bg-cyan-400 transition-all duration-200" />
        <span className="w-4 h-[1.5px] rounded-full bg-current transition-all duration-200" />
      </button>

      {onNewChat && (
        <button
          type="button"
          onClick={onNewChat}
          className="h-9 px-2.5 rounded-xl bg-[#030712]/90 hover:bg-slate-950 border border-blue-500/30 hover:border-cyan-400/65 text-slate-200 hover:text-cyan-200 shadow-[0_0_16px_rgba(29,78,216,0.2)] hover:shadow-[0_0_24px_rgba(56,189,248,0.38)] flex items-center gap-1.5 text-xs font-medium transition duration-200 cursor-pointer whitespace-nowrap"
          title="Neuer Chat (zurück zum Kreis)"
          aria-label="Neuer Chat"
        >
          <Plus className="w-3.5 h-3.5 text-cyan-400" />
          <span className="hidden sm:inline">Neuer Chat</span>
        </button>
      )}
    </div>
  );
};
