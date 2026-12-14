import React, { useEffect, useState } from 'react';
import { Compass, CloudSun, Wallet, Sparkles, ShieldCheck } from 'lucide-react';

const AGENT_STAGES = [
  { id: 'scout', label: 'Scout Agent', desc: 'Discovering & verifying real-world places', icon: Compass },
  { id: 'weather', label: 'Weather Agent', desc: 'Checking live forecast & rain-safe fallbacks', icon: CloudSun },
  { id: 'budget', label: 'Budget Agent', desc: 'Balancing meal, ticket & transport caps', icon: Wallet },
  { id: 'synthesizer', label: 'Synthesizer Agent', desc: 'Sequencing golden hours & closed-loop route', icon: Sparkles },
  { id: 'critic', label: 'Critic Agent', desc: 'Auditing zero-hallucination & anti-zig-zag rules', icon: ShieldCheck },
];

interface Props {
  visible: boolean;
  city?: string;
}

export default function MultiAgentLoadingOverlay({ visible, city }: Props) {
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (!visible) return undefined;
    setActiveIdx(0);
    const id = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % AGENT_STAGES.length);
    }, 1800);
    return () => clearInterval(id);
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      data-testid="web-multi-agent-overlay"
      className="fixed inset-0 z-[70] bg-[#0E1B2C]/95 backdrop-blur-md text-white flex items-center justify-center p-6"
    >
      <div className="w-full max-w-lg rounded-3xl bg-[#16263C] border border-white/15 p-7 space-y-6 shadow-2xl">
        <div className="text-center space-y-1.5">
          <div className="w-12 h-12 rounded-2xl bg-[#0B7A75] text-white mx-auto flex items-center justify-center animate-pulse">
            <Sparkles className="w-6 h-6" />
          </div>
          <p className="text-[11px] font-extrabold uppercase tracking-widest text-emerald-300">
            Nomadix 5-Agent AI Orchestrator
          </p>
          <h2 className="text-xl font-extrabold">
            Crafting Your {city || 'Custom'} Journey...
          </h2>
        </div>

        <div className="space-y-2.5">
          {AGENT_STAGES.map((stage, idx) => {
            const Icon = stage.icon;
            const active = idx === activeIdx;
            const done = idx < activeIdx;
            return (
              <div
                key={stage.id}
                className={`p-3 rounded-2xl border flex items-center gap-3 transition ${
                  active
                    ? 'bg-[#0B7A75]/25 border-emerald-400/60'
                    : done
                    ? 'bg-white/5 border-white/10 opacity-85'
                    : 'bg-white/[0.03] border-white/5 opacity-55'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    active ? 'bg-[#0B7A75] text-white' : 'bg-white/10 text-emerald-300'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-extrabold">{stage.label}</div>
                  <div className="text-[11px] text-slate-300 truncate">{stage.desc}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
