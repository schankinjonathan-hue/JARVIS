import React from 'react';

interface Props {
  onOpenDrawer: () => void;
}

export const HeaderNav: React.FC<Props> = ({ onOpenDrawer }) => {
  return (
    <div className="fixed top-3 left-3 z-40">
      <button
        type="button"
        onClick={onOpenDrawer}
        className="group relative w-9 h-9 rounded-xl bg-[#030712]/80 hover:bg-slate-950/95 border border-blue-500/25 hover:border-blue-400/60 text-slate-300 hover:text-blue-300 backdrop-blur-xl shadow-[0_0_16px_rgba(29,78,216,0.16)] hover:shadow-[0_0_22px_rgba(29,78,216,0.4)] flex flex-col items-center justify-center gap-[3.5px] transition duration-200 cursor-pointer"
        title="Menü öffnen"
        aria-label="Menü öffnen"
      >
        <span className="w-4 h-[1.5px] rounded-full bg-current transition-all duration-200" />
        <span className="w-2.5 group-hover:w-4 h-[1.5px] rounded-full bg-blue-400 transition-all duration-200" />
        <span className="w-4 h-[1.5px] rounded-full bg-current transition-all duration-200" />
      </button>
    </div>
  );
};
