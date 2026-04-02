'use client';
import { useQuery } from '@tanstack/react-query';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useRef, useState, useEffect } from 'react';
import { api } from '@/lib/api';
import { useMonitorStore } from '@/store/monitorStore';
import { cn } from '@/lib/utils';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { MetricCard } from '@/components/dashboard/MetricCard';
import { Activity, Zap, CheckCircle, Shield, Radio, Terminal, Server, Globe, ExternalLink, X, Monitor, Eye, EyeOff, AlertTriangle, Clock } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

export default function DashboardPage() {
  const { liveLogFeed, monitors, manualOverride, setManualOverride, botPageState } = useMonitorStore();
  const logContainerRef = useRef<HTMLDivElement>(null);
  const [showLiveStream, setShowLiveStream] = useState(false);

  // 🛡️ Data Guard: Auto-shutoff the stream after 5 minutes to save ProxyRack balance
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (showLiveStream) {
      timer = setTimeout(() => {
        setShowLiveStream(false);
      }, 5 * 60 * 1000); // 5 minutes
    }
    return () => clearTimeout(timer);
  }, [showLiveStream]);

  const { data: bookingData } = useQuery({
    queryKey: ['booking-history'],
    queryFn: () => api.get('/booking/history?limit=1').then((r) => r.data),
    refetchInterval: 10_000,
  });

  const rowVirtualizer = useVirtualizer({
    count: liveLogFeed.length,
    getScrollElement: () => logContainerRef.current,
    estimateSize: () => 40,
    overscan: 10,
  });

  const activeMonitors = monitors.filter((m) => m.isRunning).length;
  const lastBooking = bookingData?.items?.[0];
  const detectedCount = monitors.reduce((acc, m) => acc + m.slotDetectedCount, 0);

  return (
    <DashboardShell 
      title="Command Center" 
      description="Real-time system telemetry and automation monitoring."
    >
      <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">

        {/* Live Bot Page — always visible when bot is navigating */}
        {botPageState && (
          <div className="flex items-center gap-3 px-4 py-2.5 rounded-lg border border-blue-500/30 bg-blue-500/5 text-blue-300 text-sm">
            <div className="w-2 h-2 rounded-full bg-blue-400 animate-pulse shrink-0" />
            <span className="text-blue-400 font-semibold shrink-0">{botPageState.step}</span>
            <span className="text-zinc-500 shrink-0">—</span>
            <a
              href={botPageState.url}
              target="_blank"
              rel="noopener noreferrer"
              className="truncate text-blue-300 hover:text-blue-100 underline underline-offset-2 font-mono text-xs"
              title={botPageState.url}
            >
              {botPageState.url}
            </a>
            <ExternalLink className="w-3 h-3 shrink-0 text-blue-500" />
          </div>
        )}

        {/* Manual Override Banner — shown when bot is stuck */}
        {manualOverride && (
          <div className="flex items-center justify-between gap-4 px-4 py-3 rounded-lg border border-yellow-500/40 bg-yellow-500/10 text-yellow-300">
            <div className="flex items-center gap-3 min-w-0">
              <ExternalLink className="w-4 h-4 shrink-0 text-yellow-400" />
              <span className="text-sm font-medium truncate">
                Bot is retrying ({manualOverride.reason}) —{' '}
                <a
                  href={manualOverride.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2 hover:text-yellow-100 font-bold"
                >
                  Book manually on VFS →
                </a>
              </span>
            </div>
            <button
              onClick={() => setManualOverride(null)}
              className="shrink-0 text-yellow-500 hover:text-yellow-200 transition-colors"
              aria-label="Dismiss"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* System Health Indicators */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-green-500/10 border border-green-500/20 text-[10px] font-bold text-green-500 uppercase tracking-widest">
              <div className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
              Engine Online
            </div>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-[10px] font-bold text-blue-500 uppercase tracking-widest">
              <Radio className="w-3 h-3" />
              Live Stream Ready
            </div>
          </div>

          <button 
            onClick={() => setShowLiveStream(!showLiveStream)}
            className={cn(
              "flex items-center gap-2 px-4 py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all shadow-lg",
              showLiveStream 
                ? "bg-red-500/10 border border-red-500/50 text-red-500 hover:bg-red-500/20" 
                : "bg-primary/10 border border-primary/50 text-primary hover:bg-primary/20 shadow-primary/20"
            )}
          >
            {showLiveStream ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            {showLiveStream ? 'Kill Stream (Save Data)' : 'Watch Live Automation'}
          </button>
        </div>

        {/* Live Stream Observer Card */}
        <AnimatePresence>
          {showLiveStream && (
            <motion.div 
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden"
            >
              <div className="card bg-zinc-950 border-primary/30 shadow-[0_0_50px_rgba(var(--primary-rgb),0.1)] p-1">
                <div className="p-3 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/50">
                   <div className="flex items-center gap-3">
                    <div className="p-1.5 bg-primary/10 rounded-lg text-primary">
                      <Monitor className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold tracking-tight text-zinc-100 italic font-mono uppercase underline decoration-primary/30">BUDGET_STREAM_v2.0</h3>
                      <p className="text-[9px] text-zinc-500 uppercase font-mono flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                        Resolution: 1024x768 @ 0.5 FPS
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-4 px-3 py-1 bg-yellow-500/5 border border-yellow-500/20 rounded text-[9px] text-yellow-100 font-bold uppercase tracking-tighter">
                      <AlertTriangle className="w-3 h-3 shrink-0 text-yellow-500" />
                      $19 Plan Safety: Auto-Disconnect in 5m
                    </div>
                  </div>
                </div>
                <div className="relative aspect-video bg-black w-full overflow-hidden rounded-b-lg group border-t border-zinc-800">
                  <iframe 
                    src={`${window.location.protocol}//${window.location.hostname}:6080/vnc.html?autoconnect=true&resize=scale&quality=1&compression=9`} 
                    className="absolute inset-0 w-full h-full border-0 brightness-110 contrast-125"
                    title="Live Browser Stream"
                  />
                  <div className="absolute top-4 left-4 p-2 bg-black/80 backdrop-blur-md rounded border border-primary/20 text-[9px] text-primary/70 uppercase font-mono pointer-events-none">
                    Security Overlay Active: Interactive Mouse Enabled
                  </div>
                  <div className="absolute bottom-4 right-4 flex items-center gap-2 p-2 bg-zinc-900/90 rounded border border-zinc-800 text-[9px] text-zinc-400 font-mono italic">
                    <Clock className="w-3 h-3" />
                    System will auto-kill stream to save ProxyRack balance
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Core Metrics */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <MetricCard 
            label="Active Monitors" 
            value={activeMonitors} 
            icon={Activity}
            subValue="Real-time parallel polling"
          />
          <MetricCard 
            label="Slots Detected" 
            value={detectedCount} 
            icon={Zap}
            subValue="Detected this session"
            trend={{ value: 12, isPositive: true }}
          />
          <MetricCard 
            label="Last Booking" 
            value={lastBooking?.status || 'Standby'} 
            icon={CheckCircle}
            subValue={lastBooking?.confirmationNo || "Waiting for signal..."}
            className={cn(lastBooking?.status === 'SUCCESS' ? 'border-green-500/50 shadow-[0_0_15px_rgba(34,197,94,0.1)]' : '')}
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Live Activity Console (2/3 width) */}
          <div className="lg:col-span-2 card flex flex-col h-[500px] overflow-hidden bg-zinc-950 border-zinc-800 shadow-2xl">
            <div className="p-4 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/50">
              <div className="flex items-center gap-3">
                <div className="p-1.5 bg-primary/10 rounded-lg text-primary">
                  <Terminal className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold tracking-tight text-zinc-100">Live Activity Feed</h3>
                  <p className="text-[10px] text-zinc-500 uppercase font-mono">Stream: /api/v1/events</p>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary animate-ping" />
                  <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Capturing</span>
                </div>
              </div>
            </div>

            <div 
              ref={logContainerRef}
              className="flex-1 overflow-auto p-4 font-mono text-[11px] custom-scrollbar selection:bg-primary selection:text-primary-foreground"
            >
              <div style={{ height: rowVirtualizer.getTotalSize(), position: 'relative' }}>
                <AnimatePresence initial={false}>
                  {rowVirtualizer.getVirtualItems().map((row) => {
                    const entry = liveLogFeed[row.index];
                    if (!entry) return null;
                    
                    const isError = entry.level === 'ERROR';
                    const isWarn = entry.level === 'WARN';
                    const isSlot = entry.eventType === 'SLOT_DETECTED';

                    return (
                      <motion.div
                        key={row.index}
                        initial={{ opacity: 0, x: -10 }}
                        animate={{ opacity: 1, x: 0 }}
                        style={{ 
                          position: 'absolute', 
                          top: 0, 
                          left: 0, 
                          width: '100%', 
                          transform: `translateY(${row.start}px)` 
                        }}
                        className={cn(
                          "group flex items-start gap-4 py-1.5 px-3 rounded-lg transition-all border-l-2 border-transparent",
                          isError && "bg-red-500/5 border-l-red-500 text-red-400",
                          isWarn && "bg-yellow-500/5 border-l-yellow-500 text-yellow-500",
                          isSlot && "bg-green-500/10 border-l-green-500 text-green-400 font-bold",
                          !isError && !isWarn && !isSlot && "hover:bg-zinc-900/50"
                        )}
                      >
                        <span className="text-zinc-600 shrink-0 select-none">
                          {new Date(entry.timestamp).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </span>
                        <span className={cn(
                          "px-1.5 py-0.5 rounded-[4px] text-[9px] font-bold uppercase tracking-tighter shrink-0",
                          isError ? "bg-red-500/20" : isWarn ? "bg-yellow-500/20" : isSlot ? "bg-green-500/20 text-green-400" : "bg-zinc-800 text-zinc-400"
                        )}>
                          {entry.eventType}
                        </span>
                        <span className="text-zinc-300 leading-relaxed font-normal">
                          {entry.message}
                        </span>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
                {liveLogFeed.length === 0 && (
                  <div className="h-full flex flex-col items-center justify-center space-y-4 opacity-20">
                    <Server className="w-12 h-12 animate-pulse text-zinc-500" />
                    <p className="text-[10px] uppercase font-black tracking-[0.2em]">Waiting for system handshake...</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Quick Engine Status (1/3 width) */}
          <div className="space-y-6">
            <div className="card p-6 bg-accent/10 border-dashed">
              <h3 className="text-sm font-semibold mb-4 flex items-center gap-2">
                <Globe className="w-4 h-4 text-primary" />
                Active Targets
              </h3>
              <div className="space-y-4">
                {monitors.map((m, i) => (
                  <div key={i} className={cn(
                    "relative flex flex-col p-3 rounded-lg bg-background border transition-all overflow-hidden",
                    m.isCoolingDown ? "border-blue-500/50 bg-blue-500/5" : "border-zinc-800"
                  )}>
                    {m.isCoolingDown && (
                      <div className="absolute top-0 right-0 px-2 py-0.5 bg-blue-500 text-[8px] font-black uppercase tracking-tighter text-white animate-pulse">
                        Cooling Down
                      </div>
                    )}
                    
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex flex-col">
                        <span className="text-[10px] font-black uppercase tracking-widest text-primary">{m.destination}</span>
                        <span className="text-[9px] text-zinc-500 font-mono italic">{m.visaType}</span>
                      </div>
                      <div className="flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] font-mono">
                        <Activity className={cn("w-3 h-3", m.isRunning ? "text-green-500" : "text-zinc-600")} />
                        {m.interval}s
                      </div>
                    </div>

                    <div className="flex items-center gap-2 mt-1 pt-2 border-t border-zinc-900">
                      <div className="p-1 px-1.5 rounded-md bg-zinc-950 border border-zinc-800 text-[10px] text-zinc-400 flex items-center gap-1.5 w-full">
                        <Globe className="w-3 h-3 text-zinc-600" />
                        <span className="truncate flex-1">{m.applicantNames}</span>
                      </div>
                    </div>

                    {m.isCoolingDown && m.cooldownUntil && (
                      <div className="mt-2 text-[9px] font-mono text-blue-400 flex items-center gap-1.5">
                        <Zap className="w-2.5 h-2.5 animate-pulse" />
                        Resume: {new Date(m.cooldownUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    )}
                  </div>
                ))}
                {monitors.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-8 opacity-20 italic">
                    <Activity className="w-8 h-8 mb-2" />
                    <p className="text-[10px] uppercase font-bold tracking-widest">No active monitors</p>
                  </div>
                )}
              </div>
            </div>

            <div className="card p-6 bg-primary/5 border-primary/20 relative overflow-hidden group">
              <div className="relative z-10">
                <h3 className="text-sm font-semibold mb-2">Alpha Engine V2</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Advanced heuristics enabled. Multi-tab concurrency at 4x. Proxies rotated every 5 minutes.
                </p>
                <div className="mt-4 pt-4 border-t flex items-center justify-between">
                  <span className="text-[10px] font-bold text-primary uppercase">Status: Optimal</span>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4].map(i => <div key={i} className="w-1 h-3 bg-primary/40 rounded-full" />)}
                  </div>
                </div>
              </div>
              <div className="absolute top-0 right-0 w-32 h-32 bg-primary/20 -mr-16 -mt-16 rounded-full blur-3xl opacity-20 group-hover:opacity-40 transition-opacity" />
            </div>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
