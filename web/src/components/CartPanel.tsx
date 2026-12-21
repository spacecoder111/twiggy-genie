import React, { useState } from 'react';
import { AlertTriangle, Clock, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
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
    <aside className="flex h-full flex-col bg-[#FAFAFA] border-l border-[#EAEAEA]">
      {/* Header */}
      <div className="flex items-center justify-between bg-white border-b border-[#EAEAEA] px-5 h-14">
        <div>
          <h3 className="text-sm font-bold text-[#171717]">Your order</h3>
          {cart && cart.item_count > 0 && (
            <p className="text-[11px] text-[#737373] leading-none mt-0.5 truncate max-w-[200px]">
              {cart.restaurant_name}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1">
          {cart && cart.items.length > 0 && (
            <button
              onClick={onClearCart}
              title="Clear bag"
              className="rounded-lg p-1.5 text-[#737373] hover:bg-[#FEF2F2] hover:text-[#DC2626] transition cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
          {onCloseMobile && (
            <button onClick={onCloseMobile} className="rounded-lg p-1.5 text-[#737373] hover:bg-[#F5F5F5] lg:hidden">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {!cart || cart.items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center">
            <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-white border border-[#EAEAEA] text-[#A3A3A3]">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-[#171717]">Your bag is empty</p>
            <p className="mt-1 max-w-[200px] text-xs text-[#737373] leading-relaxed">
              Ask Genie or browse restaurants to add dishes.
            </p>
          </div>
        ) : (
          <>
            {/* ETA line */}
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#171717]">{cart.restaurant_name}</span>
              <span className="inline-flex items-center gap-1 text-[#525252] font-medium">
                <Clock className="h-3.5 w-3.5 text-[#FC4C02]" />
                {cart.estimated_eta_minutes} min
              </span>
            </div>

            {/* Items */}
            <div className="rounded-xl bg-white border border-[#EAEAEA] divide-y divide-[#F0F0F0]">
              {cart.items.map((item) => (
                <div key={item.dish_id} className="p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <DietBadge vegType={item.veg_type} jain={item.jain_friendly} />
                        <span className="truncate text-[13px] font-semibold text-[#171717]">{item.name}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#737373]">₹{item.unit_price} each</div>
                    </div>
                    <button
                      onClick={() => onRemoveItem(item.dish_id)}
                      className="text-[#A3A3A3] hover:text-[#DC2626] transition cursor-pointer p-0.5"
                      title="Remove"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between">
                    <div className="inline-flex items-center rounded-md border border-[#E5E5E5] bg-white">
                      <button
                        onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                        className="px-2 py-1 text-[#525252] hover:text-[#171717] cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="px-2 text-xs font-semibold tabular-nums">{item.quantity}</span>
                      <button
                        onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                        className="px-2 py-1 text-[#15803D] hover:bg-[#F5F5F5] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <span className="text-[13px] font-semibold tabular-nums text-[#171717]">
                      ₹{item.line_total}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Budget bar */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#737373]">Budget</span>
                <span className={`font-semibold tabular-nums ${cart.over_budget ? 'text-[#B45309]' : 'text-[#15803D]'}`}>
                  ₹{cart.total} of ₹{cart.budget}
                </span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-[#E5E5E5]">
                <div
                  className={`h-full rounded-full transition-all ${
                    cart.requires_high_value_confirm
                      ? 'bg-[#DC2626]'
                      : cart.over_budget
                      ? 'bg-[#D97706]'
                      : 'bg-[#15803D]'
                  }`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
            </div>

            {cart.requires_high_value_confirm && (
              <div className="flex items-start gap-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>Orders above ₹2,000 require an extra confirmation step before placing.</span>
              </div>
            )}

            {/* Bill details */}
            <div className="rounded-xl bg-white border border-[#EAEAEA] p-3.5 space-y-2 text-xs">
              <div className="flex justify-between text-[#525252]">
                <span>Item total</span>
                <span className="tabular-nums">₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between text-[#525252]">
                <span>Delivery fee</span>
                <span className="tabular-nums">{cart.delivery_fee === 0 ? 'Free' : `₹${cart.delivery_fee}`}</span>
              </div>
              <div className="flex justify-between text-[#525252]">
                <span>Taxes &amp; GST (5%)</span>
                <span className="tabular-nums">₹{cart.taxes}</span>
              </div>
              <div className="flex justify-between border-t border-[#F0F0F0] pt-2 text-sm font-bold text-[#171717]">
                <span>To pay</span>
                <span className="tabular-nums">₹{cart.total}</span>
              </div>
            </div>

            {/* Checkout CTA */}
            {preview && preview.cart.total === cart.total ? (
              <div className="rounded-xl border border-[#BBF7D0] bg-[#ECFDF3] p-3 space-y-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#15803D]">Ready to place</span>
                  <span className="font-mono-code text-[#525252]">{preview.confirmation_id}</span>
                </div>
                {preview.requires_high_value_confirm && (
                  <label className="flex items-start gap-2 text-[11px] font-medium text-[#92400E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hvChecked}
                      onChange={(e) => setHvChecked(e.target.checked)}
                      className="mt-0.5 accent-[#DC2626]"
                    />
                    Confirm placing this ₹{preview.cart.total} order
                  </label>
                )}
                <button
                  onClick={handleConfirm}
                  disabled={busy || (preview.requires_high_value_confirm && !hvChecked)}
                  className="w-full rounded-lg bg-[#15803D] py-2.5 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50 transition cursor-pointer"
                >
                  {busy ? 'Placing order...' : `Confirm & pay ₹${cart.total}`}
                </button>
              </div>
            ) : (
              <button
                onClick={handlePreview}
                disabled={busy}
                className="w-full rounded-lg bg-[#FC4C02] py-2.5 text-sm font-semibold text-white hover:bg-[#E04300] disabled:opacity-60 transition cursor-pointer"
              >
                {busy ? 'Checking order...' : `Review order · ₹${cart.total}`}
              </button>
            )}

            {user && (
              <p className="text-center text-[11px] text-[#737373]">
                Filtered for <span className="font-medium uppercase text-[#525252]">{user.diet}</span>
                {user.allergens.length > 0 ? ` · no ${user.allergens.join(', ')}` : ''}
              </p>
            )}
          </>
        )}

        {/* Active Order Strip */}
        {activeOrder && activeOrder.status !== 'CANCELLED' && (
          <div className="rounded-xl border border-[#EAEAEA] bg-white p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#737373]">Active order</span>
              <OrderStatusPill status={activeOrder.status} />
            </div>
            <div className="text-xs font-semibold text-[#171717] truncate">{activeOrder.restaurant_name}</div>
            <div className="flex items-center justify-between text-[11px] text-[#737373]">
              <span className="font-mono-code">{activeOrder.id}</span>
              <button onClick={onOpenOrdersTab} className="font-semibold text-[#FC4C02] hover:underline cursor-pointer">
                Track →
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
