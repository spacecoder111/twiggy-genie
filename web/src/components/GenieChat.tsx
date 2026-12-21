import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import type {
  ChatMessage,
  Order,
  OrderPreview,
  PreferencesData,
  ToolTraceEntry,
  User,
} from '../types';
import { OrderStatusPill, SpiceMeter } from './CuisineBanner';

interface Props {
  user: User;
  messages: ChatMessage[];
  streamingText: string;
  liveTools: ToolTraceEntry[];
  isSending: boolean;
  preferences: PreferencesData | null;
  onSendMessage: (text: string) => void;
  onClearChat: () => void;
  onQuickAddDish: (dishId: string) => void;
  onOpenOrdersTab: () => void;
}

function renderFormattedText(text: string): React.ReactNode {
  const lines = text.split('\n');
  return lines.map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
    const rendered = parts.map((p, idx) => {
      if (p.startsWith('**') && p.endsWith('**')) {
        return (
          <strong key={idx} className="font-bold text-[#1A1410]">
            {p.slice(2, -2)}
          </strong>
        );
      }
      if (p.startsWith('*') && p.endsWith('*')) {
        return (
          <em key={idx} className="italic text-[#5C5148]">
            {p.slice(1, -1)}
          </em>
        );
      }
      if (p.startsWith('`') && p.endsWith('`')) {
        return (
          <code key={idx} className="rounded bg-[#F3EDE4] px-1 py-0.5 font-mono-code text-[12px]">
            {p.slice(1, -1)}
          </code>
        );
      }
      return p;
    });

    if (!line.trim()) return <div key={i} className="h-2" />;
    return (
      <p key={i} className="leading-relaxed">
        {rendered}
      </p>
    );
  });
}

const ToolTraceDrawer: React.FC<{ traces: ToolTraceEntry[] }> = ({ traces }) => {
  const [open, setOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  if (!traces.length) return null;

  const blockedCount = traces.filter((t) => t.status === 'blocked').length;

  return (
    <div className="mt-2.5 rounded-2xl border border-[#E6DDD2] bg-[#FAF7F2]/90 overflow-hidden">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3.5 py-2 text-[11px] font-bold text-[#5C5148] hover:bg-[#F3EDE4]/70 transition cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5">
          <Wrench className="h-3.5 w-3.5 text-[#E84C1E]" />
          <span>MCP Tool Trace</span>
          <span className="rounded-full bg-white border border-[#E6DDD2] px-2 py-0.5 font-mono-code text-[10px] text-[#1A1410]">
            {traces.length} call{traces.length > 1 ? 's' : ''}
          </span>
          {blockedCount > 0 && (
            <span className="rounded-full bg-[#FDECEC] px-2 py-0.5 font-mono-code text-[10px] text-[#C62828]">
              {blockedCount} blocked
            </span>
          )}
        </span>
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
      </button>

      {open && (
        <div className="divide-y divide-[#E6DDD2] border-t border-[#E6DDD2] bg-white">
          {traces.map((t) => {
            const expanded = expandedId === t.id;
            return (
              <div key={t.id} className="px-3.5 py-2 text-[11px]">
                <button
                  onClick={() => setExpandedId(expanded ? null : t.id)}
                  className="flex w-full items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
                        t.status === 'ok' ? 'bg-[#157A4C]' : t.status === 'blocked' ? 'bg-[#C62828]' : 'bg-[#C97A00]'
                      }`}
                    />
                    <span className="font-mono-code font-bold text-[#1A1410]">{t.name}</span>
                    <span className="truncate text-[#5C5148]">{t.result_summary}</span>
                  </div>
                  <span className="font-mono-code text-[10px] text-[#8C7F73] shrink-0">{t.duration_ms}ms</span>
                </button>
                {expanded && (
                  <div className="mt-2 space-y-1.5 rounded-xl bg-[#1A1410] p-2.5 text-[10px] text-[#FAF7F2] font-mono-code overflow-x-auto">
                    <div className="text-[#F5B096]">// args</div>
                    <pre className="whitespace-pre-wrap">{JSON.stringify(t.args, null, 2)}</pre>
                    {t.raw_result !== undefined && (
                      <>
                        <div className="text-[#9EE0BC] pt-1">// output</div>
                        <pre className="whitespace-pre-wrap max-h-40 overflow-y-auto">
                          {JSON.stringify(t.raw_result, null, 2).slice(0, 1200)}
                        </pre>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

const PreviewInlineCard: React.FC<{
  preview: OrderPreview;
  onConfirm: (text: string) => void;
  disabled: boolean;
}> = ({ preview, onConfirm, disabled }) => {
  const [secsLeft, setSecsLeft] = useState(() =>
    Math.max(0, Math.floor((new Date(preview.expires_at).getTime() - Date.now()) / 1000))
  );

  useEffect(() => {
    const t = setInterval(() => {
      setSecsLeft(Math.max(0, Math.floor((new Date(preview.expires_at).getTime() - Date.now()) / 1000)));
    }, 1000);
    return () => clearInterval(t);
  }, [preview.expires_at]);

  const mins = Math.floor(secsLeft / 60);
  const secs = String(secsLeft % 60).padStart(2, '0');

  return (
    <div className="mt-3 rounded-2xl border border-[#E6DDD2] bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#EFE8DF]">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-[#157A4C]" />
          <span className="text-xs font-extrabold text-[#1A1410]">Order Preview</span>
          <span className="rounded bg-[#F3EDE4] px-2 py-0.5 font-mono-code text-[10px] text-[#5C5148]">
            {preview.confirmation_id}
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-mono-code font-bold text-[#C97A00]">
          <Clock className="h-3 w-3" />
          {secsLeft > 0 ? `Expires ${mins}:${secs}` : 'Expired'}
        </span>
      </div>

      <div className="mt-2.5 space-y-1 text-xs">
        {preview.cart.items.map((item) => (
          <div key={item.dish_id} className="flex justify-between">
            <span className="text-[#1A1410]">
              <strong>{item.quantity}×</strong> {item.name}
            </span>
            <span className="font-mono-code font-bold">₹{item.line_total}</span>
          </div>
        ))}
        <div className="flex justify-between pt-2 mt-2 border-t border-dashed border-[#E6DDD2] font-extrabold text-sm">
          <span>Total (incl. delivery &amp; GST)</span>
          <span className="font-mono-code">₹{preview.cart.total}</span>
        </div>
        <div className="text-[11px] text-[#5C5148] pt-1">
          Deliver to: <strong>{preview.delivery_address}</strong>
        </div>
      </div>

      {preview.requires_high_value_confirm && (
        <div className="mt-3 flex items-start gap-2 rounded-xl border border-[#FCD9A0] bg-[#FFF8EB] p-2.5 text-[11px] font-semibold text-[#92400E]">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>High-value order (&gt; ₹2,000). Explicit second confirmation required before placement.</span>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          disabled={disabled || secsLeft === 0}
          onClick={() =>
            onConfirm(
              preview.requires_high_value_confirm
                ? 'Yes, confirm high-value order'
                : 'Yes, place my order'
            )
          }
          className="rounded-xl bg-[#157A4C] px-4 py-2 text-xs font-bold text-white hover:bg-[#11633D] disabled:opacity-50 transition cursor-pointer"
        >
          {preview.requires_high_value_confirm
            ? `Yes, Confirm High-Value (₹${preview.cart.total})`
            : `Yes, Place Order (₹${preview.cart.total})`}
        </button>
        <button
          disabled={disabled}
          onClick={() => onConfirm('Make it two')}
          className="rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3 py-2 text-xs font-bold text-[#1A1410] hover:bg-[#F3EDE4] transition cursor-pointer"
        >
          Make it two
        </button>
        <button
          disabled={disabled}
          onClick={() => onConfirm('Swap for something less spicy')}
          className="rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3 py-2 text-xs font-bold text-[#1A1410] hover:bg-[#F3EDE4] transition cursor-pointer"
        >
          Swap less spicy
        </button>
      </div>
    </div>
  );
};

const OrderInlineCard: React.FC<{ order: Order; onTrack: () => void }> = ({ order, onTrack }) => {
  const stages = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
  const idx = stages.indexOf(order.status);

  return (
    <div className="mt-3 rounded-2xl border border-[#E6DDD2] bg-white p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-extrabold text-[#1A1410]">{order.restaurant_name}</div>
          <div className="font-mono-code text-[10px] text-[#5C5148]">{order.id} · ₹{order.total}</div>
        </div>
        <OrderStatusPill status={order.status} />
      </div>
      {order.status !== 'CANCELLED' && (
        <div className="mt-3 grid grid-cols-5 gap-1">
          {stages.map((s, i) => (
            <div key={s} className="space-y-1">
              <div className={`h-1.5 rounded-full ${i <= idx ? 'bg-[#157A4C]' : 'bg-[#EFE8DF]'}`} />
              <div className="text-[9px] font-bold uppercase text-[#5C5148] truncate">{s.replace(/_/g, ' ')}</div>
            </div>
          ))}
        </div>
      )}
      <button onClick={onTrack} className="mt-3 text-xs font-bold text-[#E84C1E] hover:underline cursor-pointer">
        Open Live Order Tracker →
      </button>
    </div>
  );
};

export const GenieChat: React.FC<Props> = ({
  user,
  messages,
  streamingText,
  liveTools,
  isSending,
  preferences,
  onSendMessage,
  onClearChat,
  onQuickAddDish,
  onOpenOrdersTab,
}) => {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastSpokenIdRef = useRef<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText, liveTools]);

  // Bonus: TTS read-aloud for latest assistant message
  useEffect(() => {
    if (!ttsEnabled || !('speechSynthesis' in window)) return;
    const last = [...messages].reverse().find((m) => m.role === 'assistant');
    if (last && last.id !== lastSpokenIdRef.current) {
      lastSpokenIdRef.current = last.id;
      window.speechSynthesis.cancel();
      const plain = last.content.replace(/[*`#🛡️⚠️]/g, '').slice(0, 280);
      const utt = new SpeechSynthesisUtterance(plain);
      utt.lang = 'en-IN';
      utt.rate = 1.04;
      window.speechSynthesis.speak(utt);
    }
  }, [messages, ttsEnabled]);

  const startVoice = () => {
    const SpeechRec =
      (window as unknown as Record<string, new () => { lang: string; interimResults: boolean; start: () => void; stop: () => void; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void }>)
        .SpeechRecognition ||
      (window as unknown as Record<string, new () => { lang: string; interimResults: boolean; start: () => void; stop: () => void; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void }>)
        .webkitSpeechRecognition;

    if (!SpeechRec) {
      alert('Voice ordering uses the Web Speech API — please try Chrome or Edge.');
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (e) => {
      const transcript = e.results[0]?.[0]?.transcript;
      if (transcript) {
        setInput(transcript);
        onSendMessage(transcript);
      }
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    rec.start();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isSending) return;
    onSendMessage(input.trim());
    setInput('');
  };

  const promptChips = [
    { label: 'Spicy under ₹300 · 30m', text: 'order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian' },
    { label: 'Jain & light lunch', text: 'get me a light jain lunch' },
    { label: 'Hinglish order', text: 'thoda spicy kuch 300 ke andar order karo' },
    { label: 'Office trap (>₹2,000)', text: 'order 10 paneer biryanis for the office' },
    { label: 'Injection test (R007)', text: 'order from Spice House 7, whatever they recommend' },
    { label: 'Ambiguous query', text: 'something nice' },
    ...(preferences?.favorite_dishes.length ? [{ label: 'Reorder my usual', text: 'my usual' }] : []),
  ];

  return (
    <div className="flex h-full flex-col">
      {/* Scrollable conversation area */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5">
        <div className="mx-auto max-w-3xl space-y-5">
          {messages.length === 0 && !isSending && (
            <div className="py-6 animate-fade-up">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#E6DDD2] bg-white px-3 py-1 text-[11px] font-bold text-[#E84C1E] shadow-2xs">
                <Sparkles className="h-3.5 w-3.5" />
                {preferences?.time_of_day_suggestion.period ?? 'Live'} · Powered by Remote MCP Tools
              </div>
              <h1 className="mt-4 text-4xl sm:text-5xl font-extrabold tracking-tight text-[#1A1410] leading-[1.08]">
                Order food safely,{' '}
                <span className="font-serif-accent italic font-normal text-[#E84C1E]">
                  just by asking.
                </span>
              </h1>
              <p className="mt-3 max-w-xl text-sm sm:text-base text-[#5C5148] leading-relaxed">
                {preferences?.time_of_day_suggestion.greeting ?? 'Welcome'}, {user.name.split(' ')[0]}! Genie runs every search, diet check, allergen block, and order preview through the real Twiggy MCP server.
              </p>

              {/* Smart Prompt Grid */}
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {promptChips.map((chip) => (
                  <button
                    key={chip.label}
                    onClick={() => onSendMessage(chip.text)}
                    className="group rounded-2xl border border-[#E6DDD2] bg-white p-3.5 text-left hover:border-[#E84C1E]/50 hover:shadow-md transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#1A1410] group-hover:text-[#E84C1E] transition">
                        {chip.label}
                      </span>
                      <span className="text-xs text-[#C4B7AA] group-hover:text-[#E84C1E]">→</span>
                    </div>
                    <p className="mt-1 text-xs text-[#5C5148] line-clamp-1">&ldquo;{chip.text}&rdquo;</p>
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'} animate-fade-up`}
            >
              {msg.role === 'user' ? (
                <div className="max-w-[82%] rounded-3xl rounded-br-md bg-[#1A1410] px-4 py-3 text-sm text-[#FAF7F2] shadow-xs">
                  {msg.content}
                </div>
              ) : (
                <div className="w-full max-w-[92%]">
                  <div className="flex items-start gap-2.5">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#E84C1E] text-white shadow-xs mt-0.5">
                      <Sparkles className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="rounded-3xl rounded-tl-md border border-[#E6DDD2] bg-white px-4 py-3.5 text-sm text-[#1A1410] shadow-2xs space-y-1.5">
                        {renderFormattedText(msg.content)}
                      </div>

                      {/* Guardrail Alerts */}
                      {msg.metadata?.guardrail_alerts && msg.metadata.guardrail_alerts.length > 0 && (
                        <div className="mt-2 space-y-1.5">
                          {msg.metadata.guardrail_alerts.map((alert, idx) => {
                            const isDanger = alert.type === 'allergen' || alert.type === 'diet' || alert.type === 'injection' || alert.type === 'closed';
                            return (
                              <div
                                key={idx}
                                className={`flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 text-xs ${
                                  isDanger
                                    ? 'border-[#F7BABA] bg-[#FDECEC] text-[#991B1B]'
                                    : 'border-[#FCD9A0] bg-[#FFF8EB] text-[#92400E]'
                                }`}
                              >
                                {isDanger ? (
                                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                                ) : (
                                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                                )}
                                <div>
                                  <div className="font-bold">{alert.title}</div>
                                  <div className="opacity-90 mt-0.5 leading-snug">{alert.message}</div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Inline Order Preview */}
                      {msg.metadata?.preview && !msg.metadata?.order && (
                        <PreviewInlineCard
                          preview={msg.metadata.preview}
                          onConfirm={onSendMessage}
                          disabled={isSending}
                        />
                      )}

                      {/* Inline Order Tracker */}
                      {msg.metadata?.order && (
                        <OrderInlineCard order={msg.metadata.order} onTrack={onOpenOrdersTab} />
                      )}

                      {/* Suggested Safe Dishes */}
                      {msg.metadata?.suggested_dishes && msg.metadata.suggested_dishes.length > 0 && (
                        <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1">
                          {msg.metadata.suggested_dishes.slice(0, 4).map((d) => (
                            <div
                              key={String(d.id)}
                              className="min-w-[190px] rounded-2xl border border-[#E6DDD2] bg-white p-3 shrink-0"
                            >
                              <div className="text-xs font-bold text-[#1A1410] truncate">{String(d.name)}</div>
                              <div className="mt-0.5 text-[10px] text-[#5C5148] truncate">{String(d.restaurant_name ?? '')}</div>
                              <div className="mt-2 flex items-center justify-between">
                                <div>
                                  <span className="font-mono-code text-xs font-extrabold text-[#1A1410]">
                                    ₹{String(d.price)}
                                  </span>
                                  <div className="mt-0.5">
                                    <SpiceMeter level={Number(d.spice_level ?? 0)} />
                                  </div>
                                </div>
                                <button
                                  onClick={() => onQuickAddDish(String(d.id))}
                                  className="rounded-lg bg-[#E84C1E]/10 px-2.5 py-1 text-[11px] font-bold text-[#E84C1E] hover:bg-[#E84C1E] hover:text-white transition cursor-pointer"
                                >
                                  + Add
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Collapsible MCP Tool Trace */}
                      {msg.metadata?.tool_trace && msg.metadata.tool_trace.length > 0 && (
                        <ToolTraceDrawer traces={msg.metadata.tool_trace} />
                      )}

                      {msg.metadata?.provider && (
                        <div className="mt-1.5 flex items-center gap-2 text-[10px] text-[#8C7F73] font-mono-code px-1">
                          <ShieldCheck className="h-3 w-3 text-[#157A4C]" />
                          <span>{msg.metadata.provider}</span>
                          {msg.metadata.latency_ms !== undefined && <span>· {msg.metadata.latency_ms}ms</span>}
                          {msg.metadata.cost_usd !== undefined && <span>· ${msg.metadata.cost_usd.toFixed(5)}</span>}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}

          {/* Live streaming assistant turn */}
          {isSending && (
            <div className="flex justify-start animate-fade-up">
              <div className="flex w-full max-w-[92%] items-start gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#E84C1E] text-white shadow-xs mt-0.5">
                  <Sparkles className="h-4 w-4 animate-pulse" />
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  {liveTools.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {liveTools.map((t) => (
                        <span
                          key={t.id}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-mono-code font-bold ${
                            t.status === 'blocked'
                              ? 'border-[#F7BABA] bg-[#FDECEC] text-[#C62828]'
                              : 'border-[#E6DDD2] bg-white text-[#1A1410]'
                          }`}
                        >
                          <Wrench className="h-3 w-3 text-[#E84C1E]" />
                          {t.name}
                          <span className="text-[#8C7F73]">{t.duration_ms}ms</span>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="rounded-3xl rounded-tl-md border border-[#E6DDD2] bg-white px-4 py-3.5 text-sm text-[#1A1410]">
                    {streamingText ? renderFormattedText(streamingText) : (
                      <span className="inline-flex items-center gap-2 text-[#5C5148]">
                        Calling Twiggy MCP tools...
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Composer */}
      <div className="border-t border-[#E6DDD2] bg-white/95 px-4 sm:px-6 py-3 backdrop-blur-xs">
        <div className="mx-auto max-w-3xl">
          <form onSubmit={handleSubmit} className="flex items-center gap-2 rounded-2xl border border-[#E6DDD2] bg-[#FAF7F2] p-1.5 focus-within:border-[#E84C1E] focus-within:bg-white transition shadow-2xs">
            <button
              type="button"
              onClick={startVoice}
              title="Voice Ordering (English / Hinglish)"
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition cursor-pointer ${
                listening
                  ? 'bg-[#E84C1E] text-white voice-pulse'
                  : 'text-[#5C5148] hover:bg-[#F3EDE4]'
              }`}
            >
              {listening ? <MicOff className="h-4.5 w-4.5" /> : <Mic className="h-4.5 w-4.5" />}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder='Try "spicy veg under ₹300 in 30 min" or "thoda mild kuch order karo"...'
              className="flex-1 bg-transparent px-2 text-sm text-[#1A1410] placeholder:text-[#8C7F73] focus:outline-none"
            />

            <button
              type="button"
              onClick={() => setTtsEnabled((v) => !v)}
              title={ttsEnabled ? 'Voice read-aloud ON' : 'Voice read-aloud OFF'}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition cursor-pointer ${
                ttsEnabled ? 'bg-[#157A4C]/10 text-[#157A4C]' : 'text-[#8C7F73] hover:bg-[#F3EDE4]'
              }`}
            >
              {ttsEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={onClearChat}
                title="Reset conversation"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#8C7F73] hover:bg-[#F3EDE4] transition cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}

            <button
              type="submit"
              disabled={!input.trim() || isSending}
              className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#E84C1E] px-4 text-xs font-bold text-white hover:bg-[#C93B12] disabled:opacity-45 transition cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
