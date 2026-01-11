
import React, { useMemo } from 'react';
import { AppStatus } from '../types';

interface HologramProps {
  status: AppStatus;
  volume: number;
}

const Hologram: React.FC<HologramProps> = ({ status, volume }) => {
  const isSpeaking = status === AppStatus.SPEAKING;
  const isListening = status === AppStatus.LISTENING;
  const isThinking = status === AppStatus.THINKING;
  
  // Dynamic values for reactive animations
  const scale = useMemo(() => 1 + (volume * 0.6), [volume]);
  const glowIntensity = useMemo(() => 0.3 + (volume * 0.7), [volume]);

  return (
    <div className="relative flex items-center justify-center w-[400px] h-[400px] md:w-[500px] md:h-[500px]">
      {/* Background Sphere Glow */}
      <div 
        className={`absolute inset-0 rounded-full bg-blue-500/10 blur-[100px] transition-all duration-300 pointer-events-none`}
        style={{ opacity: isSpeaking ? glowIntensity : 0.2 }}
      ></div>

      {/* JARVIS MAIN INTERFACE SVG */}
      <svg viewBox="0 0 500 500" className="w-full h-full drop-shadow-[0_0_15px_rgba(59,130,246,0.5)]">
        <defs>
          <filter id="glow">
            <feGaussianBlur stdDeviation="2.5" result="coloredBlur"/>
            <feMerge>
              <feMergeNode in="coloredBlur"/>
              <feMergeNode in="SourceGraphic"/>
            </feMerge>
          </filter>
        </defs>

        {/* Outer Diagnostic Ring - Slow rotation */}
        <g className="animate-[spin_40s_linear_infinite] origin-center opacity-20">
          <circle cx="250" cy="250" r="240" fill="none" stroke="#3b82f6" strokeWidth="0.5" strokeDasharray="1, 10" />
          {[...Array(8)].map((_, i) => (
            <text key={i} x="250" y="8" fill="#3b82f6" fontSize="6" className="font-orbitron" transform={`rotate(${i * 45}, 250, 250)`}>
              SEC_{1024 + i * 128}
            </text>
          ))}
        </g>

        {/* Primary Data Ring - Counter-clockwise */}
        <g className="animate-[spin_25s_linear_infinite_reverse] origin-center opacity-40">
          <circle cx="250" cy="250" r="210" fill="none" stroke="#60a5fa" strokeWidth="2" strokeDasharray="100, 50, 30, 20" />
          <circle cx="250" cy="250" r="215" fill="none" stroke="#3b82f6" strokeWidth="0.5" strokeDasharray="2, 5" />
        </g>

        {/* Rotating Arcs Layer - Faster during Thinking */}
        <g className={`origin-center ${isThinking ? 'animate-[spin_2s_linear_infinite]' : 'animate-[spin_15s_linear_infinite]'}`}>
          <path d="M 250 80 A 170 170 0 0 1 420 250" fill="none" stroke="#60a5fa" strokeWidth="4" strokeLinecap="round" opacity="0.6" />
          <path d="M 250 420 A 170 170 0 0 1 80 250" fill="none" stroke="#3b82f6" strokeWidth="4" strokeLinecap="round" opacity="0.6" />
          {/* Data Bits on Arcs */}
          <rect x="245" y="75" width="10" height="10" fill="#93c5fd" />
          <rect x="245" y="415" width="10" height="10" fill="#93c5fd" />
        </g>

        {/* Inner Mechanics Ring */}
        <g className="animate-[spin_10s_linear_infinite] origin-center">
          <circle cx="250" cy="250" r="140" fill="none" stroke="#3b82f6" strokeWidth="1" strokeDasharray="1, 4" opacity="0.3" />
          {[...Array(12)].map((_, i) => (
            <line key={i} x1="250" y1="110" x2="250" y2="125" stroke="#60a5fa" strokeWidth="1" transform={`rotate(${i * 30}, 250, 250)`} />
          ))}
        </g>

        {/* Audio Waveform Viz - Only when speaking or listening */}
        {(isSpeaking || isListening) && (
          <g filter="url(#glow)">
            {[...Array(32)].map((_, i) => {
              const h = 5 + (volume * 150 * Math.random());
              return (
                <rect 
                  key={i} 
                  x={250 + (i - 16) * 6} 
                  y={250 - h/2} 
                  width="2" 
                  height={h} 
                  fill="#93c5fd" 
                  opacity="0.8" 
                  className="transition-all duration-75"
                />
              );
            })}
          </g>
        )}

        {/* CENTRAL CORE - Arc Reactor Style */}
        <g className="origin-center transition-transform duration-150" style={{ transform: `scale(${scale})` }}>
          {/* Core Circles */}
          <circle cx="250" cy="250" r="60" fill="rgba(59, 130, 246, 0.1)" stroke="#3b82f6" strokeWidth="2" filter="url(#glow)" />
          <circle cx="250" cy="250" r="45" fill="none" stroke="#60a5fa" strokeWidth="1" strokeDasharray="10, 5" />
          <circle cx="250" cy="250" r="30" fill="rgba(147, 197, 253, 0.2)" stroke="#93c5fd" strokeWidth="3" className={isSpeaking ? 'animate-pulse' : ''} />
          
          {/* Inner Triangles/Geometry */}
          <g className="animate-[spin_5s_linear_infinite] origin-center">
             <polygon points="250,210 285,270 215,270" fill="none" stroke="#3b82f6" strokeWidth="1" opacity="0.5" />
             <polygon points="250,290 285,230 215,230" fill="none" stroke="#3b82f6" strokeWidth="1" opacity="0.5" />
          </g>
        </g>

        {/* Spherical Scan Overlay */}
        <mask id="scan-mask">
          <circle cx="250" cy="250" r="250" fill="white" />
        </mask>
        <g mask="url(#scan-mask)" opacity="0.1">
           <line x1="0" y1="250" x2="500" y2="250" stroke="#3b82f6" strokeWidth="0.5" />
           <line x1="250" y1="0" x2="250" y2="500" stroke="#3b82f6" strokeWidth="0.5" />
           {[...Array(10)].map((_, i) => (
             <circle key={i} cx="250" cy="250" r={i * 25} fill="none" stroke="#3b82f6" strokeWidth="0.2" />
           ))}
        </g>

        {/* Floating Data Indicators - Appear randomly */}
        <g className="font-orbitron text-[5px] fill-blue-400 font-bold opacity-60">
           <text x="380" y="150" className={isThinking ? 'animate-pulse' : ''}>SYS_LOAD: {(volume * 100).toFixed(1)}%</text>
           <text x="100" y="380" className={isThinking ? 'animate-pulse' : ''}>NEURAL_LINK: ACTIVE</text>
           <text x="350" y="400" className={isThinking ? 'animate-pulse' : ''}>VER: Mk_VII</text>
           <text x="80" y="120" className={isThinking ? 'animate-pulse' : ''}>MAGHILAN_PROTOCOL: 1</text>
        </g>
      </svg>

      {/* Floating Status Text */}
      <div className="absolute top-full mt-4 flex flex-col items-center gap-1 font-orbitron">
        <div className="flex gap-2">
           <div className={`h-[2px] w-8 rounded-full transition-colors ${isListening ? 'bg-blue-400' : 'bg-blue-900/30'}`}></div>
           <div className={`h-[2px] w-8 rounded-full transition-colors ${isThinking ? 'bg-blue-400 animate-pulse' : 'bg-blue-900/30'}`}></div>
           <div className={`h-[2px] w-8 rounded-full transition-colors ${isSpeaking ? 'bg-blue-400' : 'bg-blue-900/30'}`}></div>
        </div>
        <span className="text-[10px] tracking-[0.5em] text-blue-500/60 font-black uppercase">
          {status === AppStatus.IDLE ? 'STANDBY' : status}
        </span>
      </div>

      <style dangerouslySetInnerHTML={{ __html: `
        @keyframes pulse-ring {
          0% { transform: scale(1); opacity: 0.5; }
          100% { transform: scale(1.1); opacity: 0; }
        }
      `}} />
    </div>
  );
};

export default Hologram;
