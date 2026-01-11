
import React, { useState, useEffect, useRef } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality } from '@google/genai';
import { AppStatus, TranscriptionTurn } from './types';
import { SYSTEM_INSTRUCTION, Icons } from './constants';
import { createBlob, decode, decodeAudioData, getVolume } from './services/audioService';
import Hologram from './components/Hologram';
import HUDPanel from './components/HUDPanel';

const App: React.FC = () => {
  const [status, setStatus] = useState<AppStatus>(AppStatus.IDLE);
  const [volume, setVolume] = useState(0);
  const [history, setHistory] = useState<(TranscriptionTurn & { urls?: { title: string, uri: string }[] })[]>([]);
  const [searchHistory, setSearchHistory] = useState<string[]>([]);
  const [systemLogs, setSystemLogs] = useState<string[]>(['CORE_SYSTEM: INITIALIZED', 'NET_LINK: SECURE', 'CREATOR_AUTH: MAGHILAN']);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  
  // Simulated System Metrics
  const [metrics, setMetrics] = useState({
    cpu: 12,
    ram: 4.2,
    netUp: 0.5,
    netDown: 1.2,
    temp: 38
  });

  const inputAudioContextRef = useRef<AudioContext | null>(null);
  const outputAudioContextRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const activeSessionRef = useRef<any>(null);
  const scriptProcessorRef = useRef<ScriptProcessorNode | null>(null);

  // Update simulated metrics
  useEffect(() => {
    const interval = setInterval(() => {
      setMetrics(prev => ({
        cpu: Math.max(5, Math.min(95, prev.cpu + (Math.random() * 10 - 5))),
        ram: Math.max(2, Math.min(16, prev.ram + (Math.random() * 0.2 - 0.1))),
        netUp: Math.max(0.1, Math.min(50, prev.netUp + (Math.random() * 2 - 1))),
        netDown: Math.max(0.5, Math.min(200, prev.netDown + (Math.random() * 5 - 2.5))),
        temp: Math.max(30, Math.min(85, prev.temp + (Math.random() * 2 - 1)))
      }));
    }, 2000);
    return () => clearInterval(interval);
  }, []);

  const addLog = (log: string) => {
    setSystemLogs(prev => [log, ...prev].slice(0, 10));
  };

  const stopAllAudio = () => {
    sourcesRef.current.forEach(source => {
      try { source.stop(); } catch (e) {}
    });
    sourcesRef.current.clear();
    nextStartTimeRef.current = 0;
  };

  const disconnect = () => {
    if (activeSessionRef.current) {
        activeSessionRef.current.close();
        activeSessionRef.current = null;
    }
    if (scriptProcessorRef.current) {
        scriptProcessorRef.current.disconnect();
        scriptProcessorRef.current = null;
    }
    if (inputAudioContextRef.current) {
        inputAudioContextRef.current.close();
        inputAudioContextRef.current = null;
    }
    stopAllAudio();
    setStatus(AppStatus.IDLE);
    addLog('NET_LINK: DISCONNECTED');
  };

  const connect = async () => {
    try {
      setStatus(AppStatus.CONNECTING);
      addLog('NET_LINK: ESTABLISHING...');

      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });
      
      inputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      outputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const source = inputAudioContextRef.current.createMediaStreamSource(stream);
      scriptProcessorRef.current = inputAudioContextRef.current.createScriptProcessor(4096, 1, 1);

      let currentInput = '';
      let currentOutput = '';

      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-12-2025',
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } }
          },
          systemInstruction: SYSTEM_INSTRUCTION,
          inputAudioTranscription: {},
          outputAudioTranscription: {}
        },
        callbacks: {
          onopen: () => {
            setStatus(AppStatus.LISTENING);
            addLog('NET_LINK: ACTIVE');
            addLog('VOICE_ENGINE: READY');

            scriptProcessorRef.current!.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              const vol = getVolume(inputData);
              setVolume(vol * 5);

              sessionPromise.then(session => {
                session.sendRealtimeInput({ media: createBlob(inputData) });
              });
            };
            source.connect(scriptProcessorRef.current!);
            scriptProcessorRef.current!.connect(inputAudioContextRef.current!.destination);
          },
          onmessage: async (message: LiveServerMessage) => {
            if (message.serverContent?.inputTranscription) {
                currentInput += message.serverContent.inputTranscription.text;
                setStatus(AppStatus.THINKING);
            }
            if (message.serverContent?.outputTranscription) {
                currentOutput += message.serverContent.outputTranscription.text;
                setStatus(AppStatus.SPEAKING);
            }
            if (message.serverContent?.turnComplete) {
                setHistory(prev => [{ input: currentInput, output: currentOutput }, ...prev].slice(0, 10));
                currentInput = '';
                currentOutput = '';
                setStatus(AppStatus.LISTENING);
            }

            const base64Audio = message.serverContent?.modelTurn?.parts[0]?.inlineData?.data;
            if (base64Audio && outputAudioContextRef.current) {
              const audioCtx = outputAudioContextRef.current;
              nextStartTimeRef.current = Math.max(nextStartTimeRef.current, audioCtx.currentTime);
              
              const audioBuffer = await decodeAudioData(decode(base64Audio), audioCtx, 24000, 1);
              const sourceNode = audioCtx.createBufferSource();
              sourceNode.buffer = audioBuffer;
              sourceNode.connect(audioCtx.destination);
              
              sourceNode.addEventListener('ended', () => {
                sourcesRef.current.delete(sourceNode);
              });
              
              sourceNode.start(nextStartTimeRef.current);
              nextStartTimeRef.current += audioBuffer.duration;
              sourcesRef.current.add(sourceNode);
            }

            if (message.serverContent?.interrupted) {
              stopAllAudio();
              addLog('V_INT: USER_OVERRIDE');
            }
          },
          onerror: (e) => {
            console.error(e);
            addLog('ERR: SYSTEM_FAULT');
            disconnect();
          },
          onclose: () => {
            disconnect();
          }
        }
      });

      activeSessionRef.current = await sessionPromise;

    } catch (err) {
      console.error(err);
      addLog('ERR: INITIALIZATION_FAILED');
      setStatus(AppStatus.ERROR);
    }
  };

  const runSearchQuery = async (query: string) => {
    if (!query.trim() || isSearching) return;

    setIsSearching(true);
    addLog(`CMD: SEARCHING "${query.toUpperCase()}"`);
    setSearchHistory(prev => [query, ...prev.filter(q => q !== query)].slice(0, 15));

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: query,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          tools: [{ googleSearch: {} }]
        }
      });

      const text = response.text || "I apologize, Sir, but I encountered an error processing that query.";
      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks;
      const urls = chunks?.map((chunk: any) => ({
        title: chunk.web?.title || 'Source',
        uri: chunk.web?.uri || '#'
      })).filter((item: any) => item.uri !== '#') || [];

      setHistory(prev => [{ input: query, output: text, urls }, ...prev].slice(0, 10));
      addLog('CMD: RESULTS RETRIEVED');
    } catch (err) {
      console.error(err);
      addLog('ERR: SEARCH_FAULT');
    } finally {
      setIsSearching(false);
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      runSearchQuery(searchQuery);
      setSearchQuery('');
    }
  };

  const toggleConnection = () => {
    if (status === AppStatus.IDLE || status === AppStatus.ERROR) {
      connect();
    } else {
      disconnect();
    }
  };

  useEffect(() => {
    return () => disconnect();
  }, []);

  return (
    <div className="flex flex-col h-screen w-full bg-black relative overflow-hidden text-blue-400">
      
      {/* Background Glow */}
      <div className="absolute top-0 left-0 w-full h-full bg-gradient-to-b from-blue-900/10 to-transparent pointer-events-none"></div>

      {/* Honeycomb Ground Effect */}
      <div 
        className="absolute bottom-[-10%] left-[-50%] w-[200%] h-[40%] pointer-events-none opacity-20"
        style={{
          perspective: '600px',
          transformStyle: 'preserve-3d',
        }}
      >
        <div 
          className="w-full h-full"
          style={{
            transform: 'rotateX(60deg)',
            backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='56' height='100' viewBox='0 0 56 100'%3E%3Cpath d='M28 66L0 50L0 16L28 0L56 16L56 50L28 66' fill='none' stroke='%233b82f6' stroke-width='1'/%3E%3C/svg%3E")`,
            backgroundSize: '56px 100px',
            maskImage: 'linear-gradient(to top, black, transparent)',
            WebkitMaskImage: 'linear-gradient(to top, black, transparent)'
          }}
        ></div>
      </div>

      <header className="z-10 flex items-center justify-between p-6 font-orbitron border-b border-blue-900/40 bg-black/40 backdrop-blur-md">
        <div className="flex items-center gap-4">
          <div className="flex flex-col">
            <h1 className="text-2xl font-black text-blue-400 tracking-tighter text-glow-blue">JARVIS</h1>
            <div className="flex flex-col">
              <span className="text-[10px] text-blue-500/60 font-bold uppercase tracking-widest leading-none">Neural Interface</span>
              <span className="text-[8px] text-blue-400/40 font-bold uppercase tracking-widest mt-1">Created by Maghilan</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-6">
          <div className="flex flex-col items-end">
            <span className="text-[10px] text-blue-900 uppercase tracking-widest">Status</span>
            <span className={`text-xs font-bold uppercase tracking-widest ${status === AppStatus.IDLE ? 'text-blue-900' : 'text-blue-400'}`}>
              {status === AppStatus.IDLE ? 'Offline' : status === AppStatus.ERROR ? 'Fault' : 'Online'}
            </span>
          </div>
          <button 
            onClick={toggleConnection}
            className={`p-3 rounded-full transition-all duration-300 ${status === AppStatus.IDLE ? 'bg-slate-900 hover:bg-blue-900/20 shadow-inner' : 'bg-blue-500/20 border border-blue-500/50 hover:bg-blue-500/30 glow-blue'}`}
          >
            <Icons.Power className={`w-6 h-6 ${status === AppStatus.IDLE ? 'text-slate-800' : 'text-blue-400 animate-pulse'}`} />
          </button>
        </div>
      </header>

      <main className="flex-1 relative flex items-center justify-center z-10">
        <Hologram status={status} volume={volume} />
        
        <div className="absolute left-8 top-8 bottom-32 w-64 hidden lg:flex flex-col gap-4">
          <HUDPanel title="System Logs" className="h-32">
            <div className="space-y-1">
              {systemLogs.map((log, i) => (
                <div key={i} className={`flex items-start gap-2 ${i === 0 ? 'text-blue-400' : 'text-blue-900'}`}>
                   <span className="opacity-50 text-[8px] whitespace-nowrap">[{new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}]</span>
                   <span className="text-[10px] break-all uppercase tracking-tighter">{log}</span>
                </div>
              ))}
            </div>
          </HUDPanel>

          <HUDPanel title="System Monitor" className="h-44">
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-[9px] uppercase mb-1">
                  <span>CPU Load</span>
                  <span className="text-blue-500">{Math.round(metrics.cpu)}%</span>
                </div>
                <div className="h-1 bg-blue-900/30 rounded-full overflow-hidden">
                  <div className="h-full bg-blue-500 transition-all duration-500" style={{ width: `${metrics.cpu}%` }}></div>
                </div>
              </div>
              <div>
                <div className="flex justify-between text-[9px] uppercase mb-1">
                  <span>RAM Usage</span>
                  <span className="text-blue-500">{metrics.ram.toFixed(1)}GB</span>
                </div>
                <div className="h-1 bg-blue-900/30 rounded-full overflow-hidden">
                  <div className="h-full bg-blue-500 transition-all duration-500" style={{ width: `${(metrics.ram / 16) * 100}%` }}></div>
                </div>
              </div>
              <div className="flex justify-between items-center pt-1">
                <div className="flex flex-col">
                  <span className="text-[8px] text-blue-900 uppercase">Network Down</span>
                  <span className="text-[10px] text-blue-500">{metrics.netDown.toFixed(1)} Mb/s</span>
                </div>
                <div className="flex flex-col items-end">
                  <span className="text-[8px] text-blue-900 uppercase">Network Up</span>
                  <span className="text-[10px] text-blue-500">{metrics.netUp.toFixed(1)} Mb/s</span>
                </div>
              </div>
            </div>
          </HUDPanel>

          <HUDPanel title="Directive Archive" className="flex-1 min-h-0">
            <div className="space-y-2 py-1">
              {searchHistory.length === 0 ? (
                <div className="text-blue-950 text-[9px] uppercase tracking-widest text-center py-4">Archive Empty</div>
              ) : (
                searchHistory.map((q, i) => (
                  <button 
                    key={i} 
                    onClick={() => runSearchQuery(q)}
                    className="w-full text-left group border border-blue-900/30 bg-blue-900/5 p-2 rounded hover:bg-blue-500/10 hover:border-blue-500/50 transition-all"
                  >
                    <div className="flex items-center gap-2">
                       <Icons.Cpu className="w-3 h-3 text-blue-800 group-hover:text-blue-400" />
                       <span className="text-[10px] text-blue-700 group-hover:text-blue-300 truncate uppercase tracking-tight">{q}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </HUDPanel>

          <HUDPanel title="Core Vitals" className="h-40">
            <div className="grid grid-cols-2 gap-4">
               <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-blue-900 uppercase">Latency</span>
                  <span className="text-blue-500">14ms</span>
               </div>
               <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-blue-900 uppercase">Input</span>
                  <span className="text-blue-500">{isSearching ? 'Text' : 'Voice'}</span>
               </div>
               <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-blue-900 uppercase">Uptime</span>
                  <span className="text-blue-500">99.9%</span>
               </div>
               <div className="flex flex-col gap-1">
                  <span className="text-[10px] text-blue-900 uppercase">Grounding</span>
                  <span className="text-blue-500">Live</span>
               </div>
            </div>
            <div className="mt-2 pt-2 border-t border-blue-900/50">
               <div className="flex items-center justify-between text-blue-900 mb-1">
                  <span className="text-[10px] uppercase">Core Temp</span>
                  <span className="text-[10px] text-blue-500">{Math.round(metrics.temp)}°C</span>
               </div>
               <div className="w-full h-1 bg-blue-950 rounded-full overflow-hidden">
                  <div className={`h-full bg-blue-600 transition-all duration-500`} style={{ width: `${(metrics.temp / 100) * 100}%` }}></div>
               </div>
            </div>
          </HUDPanel>
        </div>

        <div className="absolute right-8 top-8 bottom-32 w-80 hidden lg:flex flex-col">
          <HUDPanel title="Communication Feed" className="flex-1" side="right">
            <div className="space-y-6 pb-4">
              {history.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full opacity-20 py-20">
                    <Icons.Activity className="w-12 h-12 mb-4 text-blue-800" />
                    <span className="text-center tracking-widest text-[10px] text-blue-900">AWAITING COMMAND...</span>
                </div>
              ) : (
                history.map((turn, i) => (
                  <div key={i} className="flex flex-col gap-2 animate-in fade-in slide-in-from-right-4">
                    <div className="flex flex-col gap-1 items-end">
                      <span className="text-[9px] text-blue-800 uppercase font-bold tracking-widest">You</span>
                      <p className="bg-blue-950/20 border border-blue-900/40 p-2 rounded text-[11px] font-sans text-right text-blue-300">{turn.input}</p>
                    </div>
                    <div className="flex flex-col gap-1 items-start">
                      <span className="text-[9px] text-blue-500 uppercase font-bold tracking-widest">JARVIS</span>
                      <div className="bg-black/80 border border-blue-900/40 p-2 rounded text-[11px] font-sans text-left leading-relaxed text-blue-400">
                        {turn.output}
                        {turn.urls && turn.urls.length > 0 && (
                          <div className="mt-2 pt-2 border-t border-blue-950 flex flex-wrap gap-2">
                            {turn.urls.map((u, idx) => (
                              <a key={idx} href={u.uri} target="_blank" rel="noopener noreferrer" className="text-[9px] px-2 py-1 bg-blue-900/30 border border-blue-500/30 rounded text-blue-400 hover:bg-blue-500/20 transition-colors">
                                {u.title}
                              </a>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </HUDPanel>
        </div>
      </main>

      <div className="absolute bottom-32 left-0 w-full flex justify-center px-8 z-20">
        <form onSubmit={handleSearchSubmit} className="relative w-full max-w-2xl group">
          <div className="absolute inset-0 bg-blue-500/5 blur-xl group-focus-within:bg-blue-500/10 transition-all"></div>
          <div className="relative flex items-center border border-blue-500/30 bg-black/90 backdrop-blur-md rounded-lg overflow-hidden transition-all group-focus-within:border-blue-500/60 group-focus-within:shadow-[0_0_20px_rgba(59,130,246,0.2)]">
             <div className="pl-4 flex items-center text-blue-500/50">
                <Icons.Cpu className={`w-5 h-5 ${isSearching ? 'animate-spin' : ''}`} />
             </div>
             <input 
               type="text" 
               value={searchQuery}
               onChange={(e) => setSearchQuery(e.target.value)}
               placeholder={isSearching ? "SCANNING GLOBAL ARCHIVES..." : "EXECUTE DIRECTIVE / SEARCH DATABASE..."}
               disabled={isSearching}
               className="w-full bg-transparent p-4 text-blue-300 placeholder-blue-900 focus:outline-none font-orbitron text-sm tracking-wider disabled:opacity-50"
             />
             <button 
               type="submit"
               disabled={isSearching}
               className="px-6 h-full bg-blue-500/10 border-l border-blue-500/30 text-blue-400 hover:bg-blue-500/20 transition-all font-orbitron text-[10px] font-bold tracking-widest uppercase"
             >
               {isSearching ? 'Wait' : 'Enter'}
             </button>
          </div>
        </form>
      </div>

      <footer className="z-20 p-8 pt-0 flex justify-center items-end bg-gradient-to-t from-black to-transparent">
        <div className="flex items-center gap-12 text-blue-400/30">
          <div className="flex flex-col items-center gap-2">
            <div className="w-1 h-12 bg-blue-900/50 relative overflow-hidden rounded-full">
              <div 
                className="absolute bottom-0 w-full bg-blue-400 shadow-[0_0_10px_rgba(59,130,246,1)] transition-all duration-75"
                style={{ height: `${volume * 100}%` }}
              ></div>
            </div>
            <span className="text-[9px] font-orbitron uppercase tracking-widest">Volume</span>
          </div>

          <div className="flex flex-col items-center justify-center gap-4 min-w-[300px]">
             <div className="flex gap-1 animate-pulse">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="w-1 h-3 bg-blue-500/50"></div>
                ))}
             </div>
             <div className="font-orbitron text-xs tracking-[0.4em] uppercase text-blue-500 font-bold text-glow-blue text-center">
               {isSearching ? 'Neural Network Processing' : (
                 status === AppStatus.IDLE ? 'System Offline | Awaiting Protocol' :
                 status === AppStatus.CONNECTING ? 'Handshaking Protocol...' :
                 status === AppStatus.LISTENING ? 'Awaiting Voice Input' :
                 status === AppStatus.THINKING ? 'Analysing Frequencies' :
                 status === AppStatus.SPEAKING ? 'Relaying Information' :
                 'Hardware Fault Detected'
               )}
             </div>
             <div className="flex gap-1 animate-pulse">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="w-1 h-3 bg-blue-500/50"></div>
                ))}
             </div>
          </div>

          <button 
            onClick={toggleConnection}
            className="flex flex-col items-center gap-2 group outline-none"
          >
            <div className={`w-14 h-14 rounded-full border transition-all duration-500 flex items-center justify-center ${status === AppStatus.IDLE ? 'border-blue-900/30 bg-black/40 hover:border-blue-500 hover:bg-blue-500/10' : 'border-blue-500 bg-blue-500/20 shadow-[0_0_20px_rgba(59,130,246,0.4)]'}`}>
              <Icons.Mic className={`w-6 h-6 transition-colors duration-300 ${status === AppStatus.LISTENING ? 'text-blue-400' : status === AppStatus.IDLE ? 'text-blue-900 group-hover:text-blue-400' : 'text-blue-400'}`} />
            </div>
            <span className={`text-[10px] font-orbitron uppercase tracking-[0.2em] font-bold transition-colors ${status === AppStatus.IDLE ? 'text-blue-900 group-hover:text-blue-400' : 'text-blue-400'}`}>
              {status === AppStatus.IDLE ? 'Activate Voice' : 'Voice Active'}
            </span>
          </button>
        </div>
      </footer>

      <div className="absolute top-0 left-0 w-32 h-32 border-t-4 border-l-4 border-blue-500/20 pointer-events-none"></div>
      <div className="absolute top-0 right-0 w-32 h-32 border-t-4 border-r-4 border-blue-500/20 pointer-events-none"></div>
      <div className="absolute bottom-0 left-0 w-32 h-32 border-b-4 border-l-4 border-blue-500/20 pointer-events-none"></div>
      <div className="absolute bottom-0 right-0 w-32 h-32 border-b-4 border-r-4 border-blue-500/20 pointer-events-none"></div>
    </div>
  );
};

export default App;
