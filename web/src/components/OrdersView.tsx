import React from 'react';
import { Check, Clock, FastForward, MapPin, Package, RotateCcw, XCircle } from 'lucide-react';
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
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-6 bg-white">
      <div className="mx-auto max-w-3xl space-y-5 pb-10">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#171717]">Orders</h2>
          <p className="mt-0.5 text-sm text-[#737373]">Live updates stream automatically as your order progresses.</p>
        </div>

        {orders.length === 0 ? (
          <div className="rounded-2xl border border-[#EAEAEA] p-14 text-center">
            <Package className="mx-auto h-8 w-8 text-[#D4D4D4] mb-3" />
            <p className="text-sm font-semibold text-[#171717]">No orders yet</p>
            <p className="mt-1 text-xs text-[#737373]">Your active and past orders will appear here.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => {
              const idx = STAGES.indexOf(order.status as (typeof STAGES)[number]);
              const canCancel = ['PLACED', 'ACCEPTED', 'PREPARING'].includes(order.status);
              const canAdvance = idx >= 0 && idx < STAGES.length - 1;

              return (
                <div key={order.id} className="rounded-2xl border border-[#EAEAEA] bg-white p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h3 className="text-base font-bold text-[#171717]">{order.restaurant_name}</h3>
                        <OrderStatusPill status={order.status} />
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#737373]">
                        <span className="font-mono-code">{order.id}</span>
                        <span>·</span>
                        <span className="font-medium text-[#171717] tabular-nums">₹{order.total}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3" /> {order.estimated_eta_minutes} min
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {canAdvance && (
                        <button
                          onClick={() => onAdvance(order.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E5E5E5] px-2.5 py-1.5 text-xs font-medium text-[#404040] hover:bg-[#F5F5F5] cursor-pointer"
                        >
                          <FastForward className="h-3 w-3" /> Next stage
                        </button>
                      )}
                      {canCancel && (
                        <button
                          onClick={() => onCancel(order.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5 text-xs font-medium text-[#B91C1C] hover:bg-[#FEE2E2] cursor-pointer"
                        >
                          <XCircle className="h-3 w-3" /> Cancel
                        </button>
                      )}
                      <button
                        onClick={() => onReorder(order)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#171717] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#333333] cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" /> Reorder
                      </button>
                    </div>
                  </div>

                  {order.status !== 'CANCELLED' && (
                    <div className="grid grid-cols-5 gap-2">
                      {STAGES.map((stage, i) => {
                        const done = i <= idx;
                        return (
                          <div key={stage} className="space-y-1.5">
                            <div
                              className={`h-1.5 rounded-full transition-colors ${
                                done
                                  ? i === idx && stage !== 'DELIVERED'
                                    ? 'bg-[#FC4C02]'
                                    : 'bg-[#15803D]'
                                  : 'bg-[#EAEAEA]'
                              }`}
                            />
                            <div className="flex items-center gap-1 text-[10px] font-medium text-[#737373]">
                              {done && <Check className="h-3 w-3 text-[#15803D] shrink-0" />}
                              <span className="truncate capitalize">{stage.toLowerCase().replace(/_/g, ' ')}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#F0F0F0] text-xs">
                    <div className="space-y-1">
                      {order.items.map((item) => (
                        <div key={item.dish_id} className="flex justify-between">
                          <span className="text-[#404040]">
                            {item.quantity}× {item.name}
                          </span>
                          <span className="font-medium tabular-nums">₹{item.line_total}</span>
                        </div>
                      ))}
                    </div>
                    <div className="flex items-start gap-1.5 text-[#737373]">
                      <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#A3A3A3]" />
                      <span>{order.delivery_address}</span>
                    </div>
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
