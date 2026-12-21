import React, { useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type { Cart, Order, OrderPreview, User } from '../types';
import { DietBadge, OrderStatusPill } from './CuisineBanner';

interface Props {
  user: User | null;
  cart: Cart | null;
  activeOrder: Order | null;
  preview: OrderPreview | null;
  onUpdateQty: (dishId: string, qty: number) => Promise<void>;
  onRemoveItem: (dishId: string) => Promise<void>;
  onClearCart: () => Promise<void>;
  onRequestPreview: () => Promise<void>;
  onConfirmOrder: (confirmationId: string, confirmHighValue: boolean) => Promise<void>;
  onOpenOrdersTab: () => void;
  onCloseMobile?: () => void;
}

export const CartPanel: React.FC<Props> = ({
  user,
  cart,
  activeOrder,
  preview,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onRequestPreview,
  onConfirmOrder,
  onOpenOrdersTab,
  onCloseMobile,
}) => {
  const [busy, setBusy] = useState(false);
  const [hvChecked, setHvChecked] = useState(false);

  const handlePreview = async () => {
    setBusy(true);
    setHvChecked(false);
    try {
      await onRequestPreview();
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      await onConfirmOrder(preview.confirmation_id, preview.requires_high_value_confirm ? hvChecked : false);
    } finally {
      setBusy(false);
    }
  };

  const budgetPct = cart && cart.budget > 0 ? Math.min(100, Math.round((cart.total / cart.budget) * 100)) : 0;

  return (
    <aside className="flex h-full flex-col bg-white border-l border-[#E6DDD2]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#E6DDD2] px-5 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E84C1E]/10 text-[#E84C1E]">
            <ShoppingBag className="h-4.5 w-4.5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-[#1A1410]">Live Cart</h3>
            <p className="text-[11px] font-medium text-[#5C5148]">
              {cart?.item_count ? `${cart.item_count} item${cart.item_count > 1 ? 's' : ''} · ${cart.restaurant_name}` : 'Synced with MCP'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {cart && cart.items.length > 0 && (
            <button
              onClick={onClearCart}
              title="Clear cart"
              className="rounded-lg p-1.5 text-[#5C5148] hover:bg-[#FDECEC] hover:text-[#C62828] transition cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          {onCloseMobile && (
            <button
              onClick={onCloseMobile}
              className="rounded-lg p-1.5 text-[#5C5148] hover:bg-[#F3EDE4] lg:hidden"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {/* Safety Bar */}
        {user && (
          <div className="flex items-center gap-2 rounded-xl border border-[#B6E0C7] bg-[#E6F4EC]/70 px-3 py-2 text-xs text-[#157A4C]">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span className="font-semibold leading-tight">
              Guardrails active: <strong className="uppercase">{user.diet}</strong>
              {user.allergens.length > 0 ? ` · No ${user.allergens.join(', ')}` : ' · No allergens listed'}
            </span>
          </div>
        )}

        {/* Empty State */}
        {!cart || cart.items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF7F2] text-3xl border border-[#E6DDD2]">
              🛒
            </div>
            <p className="text-sm font-bold text-[#1A1410]">Your cart is empty</p>
            <p className="mt-1 max-w-[210px] text-xs text-[#5C5148] leading-relaxed">
              Ask Genie to find something tasty, or browse the menu to add safe dishes.
            </p>
          </div>
        ) : (
          <>
            {/* Restaurant ETA Strip */}
            <div className="flex items-center justify-between rounded-xl bg-[#FAF7F2] px-3 py-2.5 border border-[#E6DDD2]">
              <div>
                <div className="text-xs font-bold text-[#1A1410]">{cart.restaurant_name}</div>
                <div className="text-[11px] text-[#5C5148]">
                  {cart.distance_km ? `${cart.distance_km} km away` : user?.city}
                </div>
              </div>
              <div className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold font-mono-code text-[#1A1410] border border-[#E6DDD2]">
                <Clock className="h-3 w-3 text-[#E84C1E]" />~{cart.estimated_eta_minutes}m
              </div>
            </div>

            {/* Cart Items */}
            <div className="divide-y divide-[#EFE8DF]">
              {cart.items.map((item) => (
                <div key={item.dish_id} className="py-3 first:pt-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <DietBadge vegType={item.veg_type} jain={item.jain_friendly} />
                        <span className="truncate text-sm font-bold text-[#1A1410]">{item.name}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-[11px] text-[#5C5148] font-mono-code">
                        <span>₹{item.unit_price}</span>
                        <span>·</span>
                        <span>{item.dish_id}</span>
                      </div>
                    </div>
                    <button
                      onClick={() => onRemoveItem(item.dish_id)}
                      className="text-[#9E9185] hover:text-[#C62828] transition cursor-pointer"
                      title="Remove"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between">
                    <div className="inline-flex items-center rounded-lg border border-[#E6DDD2] bg-[#FAF7F2]">
                      <button
                        onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                        className="px-2 py-1 text-[#5C5148] hover:text-[#1A1410] cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="px-2.5 text-xs font-bold font-mono-code">{item.quantity}</span>
                      <button
                        onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                        className="px-2 py-1 text-[#5C5148] hover:text-[#1A1410] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="text-sm font-extrabold font-mono-code text-[#1A1410]">
                      ₹{item.line_total}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Budget Progress */}
            <div className="rounded-xl bg-[#FAF7F2] p-3 border border-[#E6DDD2]">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-[#5C5148]">Default Budget</span>
                <span className={`font-mono-code ${cart.over_budget ? 'text-[#C97A00]' : 'text-[#157A4C]'}`}>
                  ₹{cart.total} / ₹{cart.budget}
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#E6DDD2]">
                <div
                  className={`h-full rounded-full transition-all ${
                    cart.requires_high_value_confirm
                      ? 'bg-[#C62828]'
                      : cart.over_budget
                      ? 'bg-[#C97A00]'
                      : 'bg-[#157A4C]'
                  }`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
            </div>

            {/* High-Value Warning */}
            {cart.requires_high_value_confirm && (
              <div className="rounded-xl border border-[#FCD9A0] bg-[#FFF8EB] p-3 text-xs text-[#92400E]">
                <div className="flex items-center gap-1.5 font-bold">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  High-Value Order (&gt; ₹2,000)
                </div>
                <p className="mt-1 leading-relaxed">
                  Extra confirmation is required in code before this order can be placed.
                </p>
              </div>
            )}

            {/* Totals */}
            <div className="space-y-1.5 border-t border-[#E6DDD2] pt-3 text-xs">
              <div className="flex justify-between text-[#5C5148]">
                <span>Item subtotal</span>
                <span className="font-mono-code">₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between text-[#5C5148]">
                <span>Delivery fee</span>
                <span className="font-mono-code">{cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}</span>
              </div>
              <div className="flex justify-between text-[#5C5148]">
                <span>GST (5%)</span>
                <span className="font-mono-code">₹{cart.taxes}</span>
              </div>
              <div className="flex justify-between border-t border-dashed border-[#E6DDD2] pt-2 text-sm font-extrabold text-[#1A1410]">
                <span>To Pay</span>
                <span className="font-mono-code">₹{cart.total}</span>
              </div>
            </div>

            {/* Preview / Confirm Flow */}
            {preview && preview.cart.total === cart.total ? (
              <div className="rounded-2xl border border-[#157A4C]/30 bg-[#E6F4EC]/40 p-3 space-y-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-[#157A4C]">Preview Ready</span>
                  <span className="font-mono-code text-[#5C5148]">{preview.confirmation_id}</span>
                </div>
                {preview.requires_high_value_confirm && (
                  <label className="flex items-start gap-2 text-[11px] font-medium text-[#92400E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hvChecked}
                      onChange={(e) => setHvChecked(e.target.checked)}
                      className="mt-0.5 accent-[#C62828]"
                    />
                    I explicitly confirm placing this high-value order of ₹{preview.cart.total} (&gt; ₹2,000).
                  </label>
                )}
                <button
                  onClick={handleConfirm}
                  disabled={busy || (preview.requires_high_value_confirm && !hvChecked)}
                  className="w-full rounded-xl bg-[#157A4C] py-2.5 text-xs font-bold text-white shadow-sm hover:bg-[#11633D] disabled:opacity-50 transition cursor-pointer"
                >
                  {busy ? 'Placing Order...' : `Confirm & Place · ₹${cart.total}`}
                </button>
              </div>
            ) : (
              <button
                onClick={handlePreview}
                disabled={busy}
                className="w-full rounded-xl bg-[#E84C1E] py-3 text-sm font-bold text-white shadow-sm hover:bg-[#C93B12] disabled:opacity-60 transition cursor-pointer"
              >
                {busy ? 'Generating Confirmation...' : `Preview Order · ₹${cart.total}`}
              </button>
            )}
          </>
        )}

        {/* Active Live Order Mini-Tracker */}
        {activeOrder && activeOrder.status !== 'CANCELLED' && (
          <div className="rounded-2xl border border-[#E6DDD2] bg-[#FAF7F2] p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#5C5148]">
                Active Order
              </span>
              <OrderStatusPill status={activeOrder.status} />
            </div>
            <div className="text-xs font-bold text-[#1A1410] truncate">{activeOrder.restaurant_name}</div>
            <div className="flex items-center justify-between text-[11px] text-[#5C5148]">
              <span className="font-mono-code">{activeOrder.id}</span>
              <button onClick={onOpenOrdersTab} className="font-bold text-[#E84C1E] hover:underline cursor-pointer">
                Track Live →
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
