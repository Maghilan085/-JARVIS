
import React from 'react';

interface HUDPanelProps {
  title: string;
  children: React.ReactNode;
  className?: string;
  side?: 'left' | 'right';
}

const HUDPanel: React.FC<HUDPanelProps> = ({ title, children, className = '', side = 'left' }) => {
  return (
    <div className={`flex flex-col border border-blue-900/50 bg-black/40 backdrop-blur-md p-4 font-orbitron text-xs ${className}`}>
      <div className={`flex items-center justify-between mb-2 border-b border-blue-500/30 pb-1`}>
        <span className="text-blue-400 tracking-widest uppercase font-bold">{title}</span>
        <div className="flex gap-1">
            <div className="w-1 h-1 bg-blue-500"></div>
            <div className="w-1 h-1 bg-blue-500"></div>
            <div className="w-1 h-1 bg-blue-500/30"></div>
        </div>
      </div>
      <div className="flex-1 overflow-auto scrollbar-hide">
        {children}
      </div>
      <div className={`mt-2 flex ${side === 'left' ? 'justify-start' : 'justify-end'}`}>
         <div className="h-[1px] w-12 bg-blue-500/40"></div>
      </div>
    </div>
  );
};

export default HUDPanel;
