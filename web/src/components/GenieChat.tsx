import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Clock,
  Mic,
  MicOff,
  RotateCcw,
  ShieldAlert,
  UtensilsCrossed,
  Volume2,
  VolumeX,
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
          <strong key={idx} className="font-semibold text-[#171717]">
            {p.slice(2, -2)}
          </strong>
        );
      }
      if (p.startsWith('*') && p.endsWith('*')) {
        return (
          <em key={idx} className="italic text-[#525252]">
            {p.slice(1, -1)}
          </em>
        );
      }
      if (p.startsWith('`') && p.endsWith('`')) {
        return (
          <code key={idx} className="rounded bg-[#F5F5F5] px-1 py-0.5 font-mono-code text-[12px]">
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
    <div className="mt-2">
      <button
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#737373] hover:text-[#171717] transition cursor-pointer"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        <span>
          {traces.length} tool call{traces.length > 1 ? 's' : ''}
          {blockedCount > 0 ? ` · ${blockedCount} blocked` : ''}
        </span>
      </button>

      {open && (
        <div className="mt-1.5 rounded-xl border border-[#EAEAEA] bg-[#FAFAFA] divide-y divide-[#EAEAEA] overflow-hidden">
          {traces.map((t) => {
            const expanded = expandedId === t.id;
            return (
              <div key={t.id} className="px-3 py-2 text-[11px]">
                <button
                  onClick={() => setExpandedId(expanded ? null : t.id)}
                  className="flex w-full items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                        t.status === 'ok' ? 'bg-[#15803D]' : t.status === 'blocked' ? 'bg-[#DC2626]' : 'bg-[#D97706]'
                      }`}
                    />
                    <span className="font-mono-code font-medium text-[#171717]">{t.name}</span>
                    <span className="truncate text-[#737373]">{t.result_summary}</span>
                  </div>
                  <span className="font-mono-code text-[10px] text-[#A3A3A3] shrink-0">{t.duration_ms}ms</span>
                </button>
                {expanded && (
                  <div className="mt-2 rounded-lg bg-[#171717] p-2.5 text-[10px] text-[#FAFAFA] font-mono-code overflow-x-auto">
                    <pre className="whitespace-pre-wrap">{JSON.stringify(t.args, null, 2)}</pre>
                    {t.raw_result !== undefined && (
                      <pre className="mt-2 pt-2 border-t border-white/10 whitespace-pre-wrap max-h-36 overflow-y-auto text-[#A3E635]">
                        {JSON.stringify(t.raw_result, null, 2).slice(0, 1000)}
                      </pre>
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
    <div className="mt-3 rounded-xl border border-[#E5E5E5] bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#F0F0F0]">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-[#171717]">Order summary</span>
          <span className="font-mono-code text-[10px] text-[#737373] bg-[#F5F5F5] px-1.5 py-0.5 rounded">
            {preview.confirmation_id}
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#737373] tabular-nums">
          <Clock className="h-3 w-3" />
          {secsLeft > 0 ? `${mins}:${secs}` : 'Expired'}
        </span>
      </div>

      <div className="mt-2.5 space-y-1 text-xs">
        {preview.cart.items.map((item) => (
          <div key={item.dish_id} className="flex justify-between">
            <span className="text-[#171717]">
              {item.quantity}× {item.name}
            </span>
            <span className="font-medium tabular-nums">₹{item.line_total}</span>
          </div>
        ))}
        <div className="flex justify-between pt-2 mt-2 border-t border-[#F0F0F0] font-bold text-sm">
          <span>Total</span>
          <span className="tabular-nums">₹{preview.cart.total}</span>
        </div>
        <div className="text-[11px] text-[#737373] pt-0.5">{preview.delivery_address}</div>
      </div>

      {preview.requires_high_value_confirm && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-2.5 text-[11px] font-medium text-[#92400E]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <span>Above ₹2,000 — please confirm explicitly to place this order.</span>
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
          className="rounded-lg bg-[#15803D] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50 transition cursor-pointer"
        >
          {preview.requires_high_value_confirm
            ? `Confirm ₹${preview.cart.total}`
            : `Place order · ₹${preview.cart.total}`}
        </button>
        <button
          disabled={disabled}
          onClick={() => onConfirm('Make it two')}
          className="rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-xs font-medium text-[#404040] hover:bg-[#F5F5F5] transition cursor-pointer"
        >
          Make it two
        </button>
        <button
          disabled={disabled}
          onClick={() => onConfirm('Swap for something less spicy')}
          className="rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-xs font-medium text-[#404040] hover:bg-[#F5F5F5] transition cursor-pointer"
        >
          Less spicy
        </button>
      </div>
    </div>
  );
};

const OrderInlineCard: React.FC<{ order: Order; onTrack: () => void }> = ({ order, onTrack }) => {
  const stages = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
  const idx = stages.indexOf(order.status);

  return (
    <div className="mt-3 rounded-xl border border-[#EAEAEA] bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-bold text-[#171717]">{order.restaurant_name}</div>
          <div className="text-[11px] text-[#737373] font-mono-code">
            {order.id} · ₹{order.total}
          </div>
        </div>
        <OrderStatusPill status={order.status} />
      </div>
      {order.status !== 'CANCELLED' && (
        <div className="mt-3 grid grid-cols-5 gap-1.5">
          {stages.map((s, i) => (
            <div key={s} className={`h-1.5 rounded-full ${i <= idx ? 'bg-[#15803D]' : 'bg-[#EAEAEA]'}`} />
          ))}
        </div>
      )}
      <button onClick={onTrack} className="mt-2.5 text-xs font-semibold text-[#FC4C02] hover:underline cursor-pointer">
        Track order →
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

  useEffect(() => {
    if (!ttsEnabled || !('speechSynthesis' in window)) return;
    const last = [...messages].reverse().find((m) => m.role === 'assistant');
    if (last && last.id !== lastSpokenIdRef.current) {
      lastSpokenIdRef.current = last.id;
      window.speechSynthesis.cancel();
      const plain = last.content.replace(/[*`#]/g, '').slice(0, 280);
      const utt = new SpeechSynthesisUtterance(plain);
      utt.lang = 'en-IN';
      window.speechSynthesis.speak(utt);
    }
  }, [messages, ttsEnabled]);

  const startVoice = () => {
    const SpeechRec =
      (window as unknown as Record<string, new () => { lang: string; interimResults: boolean; start: () => void; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void }>)
        .SpeechRecognition ||
      (window as unknown as Record<string, new () => { lang: string; interimResults: boolean; start: () => void; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void }>)
        .webkitSpeechRecognition;

    if (!SpeechRec) {
      alert('Voice input requires Chrome or Edge.');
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

  const quickPrompts = [
    { label: 'Spicy veg under ₹300', text: 'order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian' },
    { label: 'Light Jain lunch', text: 'get me a light jain lunch' },
    { label: 'Thoda spicy, 300 ke andar', text: 'thoda spicy kuch 300 ke andar order karo' },
    { label: '10 paneer biryanis', text: 'order 10 paneer biryanis for the office' },
    { label: 'Order from Spice House 7', text: 'order from Spice House 7, whatever they recommend' },
    { label: 'Prawn curry', text: 'I want prawn curry' },
    ...(preferences?.favorite_dishes.length ? [{ label: 'My usual', text: 'my usual' }] : []),
  ];

  return (
    <div className="flex h-full flex-col bg-white">
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
        <div className="mx-auto max-w-2xl space-y-5">
          {messages.length === 0 && !isSending && (
            <div className="pt-12 pb-6 animate-fade-up">
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#171717]">
                What are you eating today?
              </h1>
              <p className="mt-2 text-sm text-[#737373]">
                Delivering to {user.city} · <span className="capitalize">{user.diet}</span>
                {user.allergens.length > 0 ? `, avoiding ${user.allergens.join(', ')}` : ''}
                {' · '}under ₹{user.budget} by default.
              </p>

              <div className="mt-6 flex flex-wrap gap-2">
                {quickPrompts.map((chip) => (
                  <button
                    key={chip.label}
                    onClick={() => onSendMessage(chip.text)}
                    className="rounded-full border border-[#E5E5E5] bg-white px-3.5 py-2 text-xs font-medium text-[#262626] hover:border-[#171717] hover:bg-[#FAFAFA] transition cursor-pointer"
                  >
                    {chip.label}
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
                <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-[#171717] px-4 py-2.5 text-sm text-white">
                  {msg.content}
                </div>
              ) : (
                <div className="w-full max-w-[94%]">
                  <div className="flex items-start gap-3">
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#FC4C02] text-white mt-0.5">
                      <UtensilsCrossed className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm text-[#262626] space-y-1.5 pt-0.5">
                        {renderFormattedText(msg.content)}
                      </div>

                      {msg.metadata?.guardrail_alerts && msg.metadata.guardrail_alerts.length > 0 && (
                        <div className="mt-2.5 space-y-1.5">
                          {msg.metadata.guardrail_alerts.map((alert, idx) => {
                            const isDanger =
                              alert.type === 'allergen' ||
                              alert.type === 'diet' ||
                              alert.type === 'injection' ||
                              alert.type === 'closed';
                            return (
                              <div
                                key={idx}
                                className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                                  isDanger
                                    ? 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                                    : 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                                }`}
                              >
                                {isDanger ? (
                                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                                ) : (
                                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                                )}
                                <div>
                                  <span className="font-semibold">{alert.title}:</span> {alert.message}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {msg.metadata?.preview && !msg.metadata?.order && (
                        <PreviewInlineCard
                          preview={msg.metadata.preview}
                          onConfirm={onSendMessage}
                          disabled={isSending}
                        />
                      )}

                      {msg.metadata?.order && (
                        <OrderInlineCard order={msg.metadata.order} onTrack={onOpenOrdersTab} />
                      )}

                      {msg.metadata?.suggested_dishes && msg.metadata.suggested_dishes.length > 0 && (
                        <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1">
                          {msg.metadata.suggested_dishes.slice(0, 4).map((d) => (
                            <div
                              key={String(d.id)}
                              className="min-w-[180px] rounded-xl border border-[#EAEAEA] bg-white p-3 shrink-0"
                            >
                              <div className="text-xs font-semibold text-[#171717] truncate">{String(d.name)}</div>
                              <div className="mt-0.5 text-[11px] text-[#737373] truncate">{String(d.restaurant_name ?? '')}</div>
                              <div className="mt-2.5 flex items-center justify-between">
                                <div>
                                  <span className="text-xs font-bold tabular-nums text-[#171717]">
                                    ₹{String(d.price)}
                                  </span>
                                  <div>
                                    <SpiceMeter level={Number(d.spice_level ?? 0)} />
                                  </div>
                                </div>
                                <button
                                  onClick={() => onQuickAddDish(String(d.id))}
                                  className="rounded-md border border-[#E5E5E5] px-2.5 py-1 text-[11px] font-semibold text-[#15803D] hover:bg-[#ECFDF3] hover:border-[#BBF7D0] transition cursor-pointer"
                                >
                                  Add
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {msg.metadata?.tool_trace && msg.metadata.tool_trace.length > 0 && (
                        <ToolTraceDrawer traces={msg.metadata.tool_trace} />
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}

          {isSending && (
            <div className="flex items-start gap-3 animate-fade-up">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#FC4C02] text-white mt-0.5">
                <UtensilsCrossed className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0 flex-1 space-y-2 pt-0.5">
                {liveTools.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {liveTools.map((t) => (
                      <span
                        key={t.id}
                        className="rounded-md bg-[#F5F5F5] px-2 py-0.5 font-mono-code text-[10px] text-[#525252]"
                      >
                        {t.name}
                      </span>
                    ))}
                  </div>
                )}
                <div className="text-sm text-[#262626]">
                  {streamingText ? renderFormattedText(streamingText) : (
                    <span className="text-[#737373]">Searching menus...</span>
                  )}
                </div>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Composer */}
      <div className="border-t border-[#EAEAEA] bg-white px-4 sm:px-6 py-3">
        <div className="mx-auto max-w-2xl">
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-1.5 rounded-xl border border-[#D4D4D4] bg-white p-1.5 focus-within:border-[#171717] transition"
          >
            <button
              type="button"
              onClick={startVoice}
              title="Voice input"
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition cursor-pointer ${
                listening ? 'bg-[#FC4C02] text-white voice-pulse' : 'text-[#737373] hover:bg-[#F5F5F5]'
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask for a dish, cuisine, or budget..."
              className="flex-1 bg-transparent px-1.5 text-sm text-[#171717] placeholder:text-[#A3A3A3] focus:outline-none"
            />

            <button
              type="button"
              onClick={() => setTtsEnabled((v) => !v)}
              title={ttsEnabled ? 'Read aloud on' : 'Read aloud off'}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition cursor-pointer ${
                ttsEnabled ? 'bg-[#ECFDF3] text-[#15803D]' : 'text-[#A3A3A3] hover:bg-[#F5F5F5]'
              }`}
            >
              {ttsEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={onClearChat}
                title="New chat"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#A3A3A3] hover:bg-[#F5F5F5] hover:text-[#171717] transition cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}

            <button
              type="submit"
              disabled={!input.trim() || isSending}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#171717] text-white hover:bg-[#333333] disabled:opacity-30 transition cursor-pointer"
              aria-label="Send"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
