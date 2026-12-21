import React from 'react';
import {
  CheckCircle2,
  Clock,
  FastForward,
  MapPin,
  Package,
  RotateCcw,
  Truck,
  XCircle,
} from 'lucide-react';
import type { Order } from '../types';
import { OrderStatusPill } from './CuisineBanner';

interface Props {
  orders: Order[];
  onCancel: (orderId: string) => Promise<void>;
  onAdvance: (orderId: string) => Promise<void>;
  onReorder: (order: Order) => Promise<void>;
}

const STAGES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const;

export const OrdersView: React.FC<Props> = ({ orders, onCancel, onAdvance, onReorder }) => {
  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-5">
      <div className="mx-auto max-w-4xl space-y-5 pb-10">
        <div>
          <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1A1410]">
            Orders &amp;{' '}
            <span className="font-serif-accent italic font-normal text-[#E84C1E]">Live Tracking</span>
          </h2>
          <p className="mt-1 text-sm text-[#5C5148]">
            Status updates stream live over SSE (<code className="font-mono-code text-xs bg-[#F3EDE4] px-1.5 py-0.5 rounded">GET /api/events/stream</code>) from our order simulator.
          </p>
        </div>

        {orders.length === 0 ? (
          <div className="soft-card rounded-3xl p-12 text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF7F2] text-3xl border border-[#E6DDD2]">
              <Package className="h-7 w-7 text-[#E84C1E]" />
            </div>
            <p className="text-base font-extrabold text-[#1A1410]">No orders yet</p>
            <p className="mt-1 text-sm text-[#5C5148]">
              Place your first order via Genie Chat or Explore Menu to watch live tracking in action.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => {
              const idx = STAGES.indexOf(order.status as (typeof STAGES)[number]);
              const canCancel = ['PLACED', 'ACCEPTED', 'PREPARING'].includes(order.status);
              const canAdvance = idx >= 0 && idx < STAGES.length - 1;

              return (
                <div key={order.id} className="soft-card rounded-3xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-lg font-extrabold text-[#1A1410]">{order.restaurant_name}</h3>
                        <OrderStatusPill status={order.status} />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#5C5148] font-mono-code">
                        <span>{order.id}</span>
                        <span>·</span>
                        <span>₹{order.total}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-[#E84C1E]" />~{order.estimated_eta_minutes}m
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {canAdvance && (
                        <button
                          onClick={() => onAdvance(order.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3 py-1.5 text-xs font-bold text-[#1A1410] hover:border-[#E84C1E] hover:text-[#E84C1E] transition cursor-pointer"
                        >
                          <FastForward className="h-3.5 w-3.5" />
                          Step Stage
                        </button>
                      )}
                      {canCancel && (
                        <button
                          onClick={() => onCancel(order.id)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#F7BABA] bg-[#FDECEC] px-3 py-1.5 text-xs font-bold text-[#C62828] hover:bg-[#FAD6D6] transition cursor-pointer"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                      )}
                      <button
                        onClick={() => onReorder(order)}
                        className="inline-flex items-center gap-1 rounded-xl bg-[#1A1410] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#332A23] transition cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Reorder
                      </button>
                    </div>
                  </div>

                  {/* Stepper */}
                  {order.status !== 'CANCELLED' && (
                    <div className="grid grid-cols-5 gap-2">
                      {STAGES.map((stage, i) => {
                        const done = i <= idx;
                        const active = i === idx;
                        return (
                          <div key={stage} className="space-y-1.5">
                            <div
                              className={`h-2 rounded-full transition-all ${
                                done
                                  ? active && stage !== 'DELIVERED'
                                    ? 'bg-[#E84C1E] animate-pulse'
                                    : 'bg-[#157A4C]'
                                  : 'bg-[#EFE8DF]'
                              }`}
                            />
                            <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-[#5C5148]">
                              {done ? (
                                stage === 'OUT_FOR_DELIVERY' ? (
                                  <Truck className="h-3 w-3 text-[#157A4C] shrink-0" />
                                ) : (
                                  <CheckCircle2 className="h-3 w-3 text-[#157A4C] shrink-0" />
                                )
                              ) : null}
                              <span className="truncate">{stage.replace(/_/g, ' ')}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Items & Address */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#EFE8DF] text-xs">
                    <div className="space-y-1">
                      <div className="font-bold uppercase tracking-wider text-[10px] text-[#8C7F73]">Items</div>
                      {order.items.map((item) => (
                        <div key={item.dish_id} className="flex justify-between">
                          <span>
                            <strong>{item.quantity}×</strong> {item.name}
                          </span>
                          <span className="font-mono-code font-bold">₹{item.line_total}</span>
                        </div>
                      ))}
                    </div>
                    <div className="space-y-1">
                      <div className="font-bold uppercase tracking-wider text-[10px] text-[#8C7F73]">Delivery</div>
                      <div className="flex items-start gap-1.5 text-[#5C5148]">
                        <MapPin className="h-3.5 w-3.5 text-[#E84C1E] shrink-0 mt-0.5" />
                        <span>{order.delivery_address}</span>
                      </div>
                      <div className="font-mono-code text-[10px] text-[#8C7F73]">
                        Conf ID: {order.confirmation_id}
                      </div>
                    </div>
                  </div>

                  {/* Event timeline */}
                  <div className="rounded-2xl bg-[#FAF7F2] p-3 border border-[#E6DDD2] space-y-1.5">
                    {order.events.slice().reverse().map((ev, i) => (
                      <div key={i} className="flex items-center justify-between gap-2 text-[11px]">
                        <span>
                          <strong className="font-mono-code text-[#1A1410]">{ev.status}</strong> —{' '}
                          <span className="text-[#5C5148]">{ev.message}</span>
                        </span>
                        <span className="font-mono-code text-[10px] text-[#8C7F73] shrink-0">
                          {new Date(ev.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
