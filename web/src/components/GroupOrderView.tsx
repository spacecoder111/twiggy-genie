import React, { useEffect, useState } from 'react';
import { Copy, Plus, ShoppingCart } from 'lucide-react';
import { api } from '../api';
import type { Dish, GroupOrder, Restaurant, User } from '../types';

interface Props {
  user: User;
  initialRestaurantId?: string | null;
  initialCode?: string | null;
  onImportedToCart: (message: string) => void;
}

export const GroupOrderView: React.FC<Props> = ({
  user,
  initialRestaurantId,
  initialCode,
  onImportedToCart,
}) => {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [restId, setRestId] = useState(initialRestaurantId ?? 'R001');
  const [title, setTitle] = useState(`${user.name.split(' ')[0]}'s team lunch`);
  const [joinCode, setJoinCode] = useState(initialCode ?? '');
  const [group, setGroup] = useState<GroupOrder | null>(null);
  const [menuDishes, setMenuDishes] = useState<Dish[]>([]);
  const [memberName, setMemberName] = useState(user.name.split(' ')[0]);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.restaurants({ city: user.city, open_only: true, limit: 30 }).then((r) => {
      setRestaurants(r.restaurants);
      if (!initialRestaurantId && r.restaurants[0]) setRestId(r.restaurants[0].id);
    });
  }, [user.city, initialRestaurantId]);

  useEffect(() => {
    if (initialCode) loadGroup(initialCode);
  }, [initialCode]);

  const loadGroup = async (code: string) => {
    setError(null);
    try {
      const res = await api.getGroupOrder(code);
      setGroup(res.group_order);
      const menu = await api.menu(res.group_order.restaurant_id);
      setMenuDishes(menu.dishes);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Group order not found');
    }
  };

  const handleCreate = async () => {
    setError(null);
    try {
      const res = await api.createGroupOrder(restId, title);
      setGroup(res.group_order);
      const menu = await api.menu(res.group_order.restaurant_id);
      setMenuDishes(menu.dishes);
      setMessage(`Share code ${res.group_order.code} with your group.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to create group order');
    }
  };

  const handleAddFriendItem = async (dishId: string) => {
    if (!group) return;
    setError(null);
    try {
      const res = await api.addGroupItem(group.code, memberName || 'Guest', dishId, 1);
      setGroup(res.group_order);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to add item');
    }
  };

  const handleImport = async () => {
    if (!group) return;
    setError(null);
    try {
      const res = await api.importGroupToCart(group.code);
      const skippedText = res.skipped.length ? ` (${res.skipped.length} skipped due to your diet/allergies)` : '';
      onImportedToCart(`Added ${res.added.length} item(s) from ${group.code}${skippedText}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to import');
    }
  };

  const copyLink = () => {
    if (!group) return;
    const url = `${window.location.origin}/?group=${group.code}`;
    navigator.clipboard?.writeText(url);
    setMessage(`Link copied: ${url}`);
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-6 bg-white">
      <div className="mx-auto max-w-4xl space-y-5 pb-10">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#171717]">Group orders</h2>
          <p className="mt-0.5 text-sm text-[#737373]">
            Share a link so everyone can add their own dishes to one cart.
          </p>
        </div>

        {message && (
          <div className="rounded-lg border border-[#BBF7D0] bg-[#ECFDF3] px-3.5 py-2 text-xs font-medium text-[#15803D]">
            {message}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-xs font-medium text-[#B91C1C]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl border border-[#EAEAEA] p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#171717]">Start a group order</h3>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Order title"
              className="w-full rounded-lg border border-[#E5E5E5] px-3 py-2 text-sm focus:border-[#171717] focus:outline-none"
            />
            <select
              value={restId}
              onChange={(e) => setRestId(e.target.value)}
              className="w-full rounded-lg border border-[#E5E5E5] px-3 py-2 text-sm focus:border-[#171717] focus:outline-none"
            >
              {restaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} · {r.cuisine}
                </option>
              ))}
            </select>
            <button
              onClick={handleCreate}
              className="w-full rounded-lg bg-[#FC4C02] py-2.5 text-xs font-semibold text-white hover:bg-[#E04300] transition cursor-pointer"
            >
              Create share link
            </button>
          </div>

          <div className="rounded-2xl border border-[#EAEAEA] p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#171717]">Join with a code</h3>
            <input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="6-character code"
              className="w-full rounded-lg border border-[#E5E5E5] px-3 py-2 text-sm font-mono-code focus:border-[#171717] focus:outline-none"
            />
            <button
              onClick={() => loadGroup(joinCode)}
              disabled={!joinCode.trim()}
              className="w-full rounded-lg bg-[#171717] py-2.5 text-xs font-semibold text-white disabled:opacity-40 hover:bg-[#333333] transition cursor-pointer"
            >
              Join group
            </button>
          </div>
        </div>

        {group && (
          <div className="rounded-2xl border border-[#EAEAEA] p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#F0F0F0] pb-3.5">
              <div>
                <h3 className="text-base font-bold text-[#171717]">{group.title}</h3>
                <p className="text-xs text-[#737373]">
                  {group.restaurant_name} · Code <span className="font-mono-code font-semibold text-[#171717]">{group.code}</span>
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={copyLink}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E5] px-3 py-1.5 text-xs font-medium text-[#171717] hover:bg-[#F5F5F5] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy link
                </button>
                <button
                  onClick={handleImport}
                  disabled={group.items.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#15803D] px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40 hover:bg-[#166534] cursor-pointer"
                >
                  <ShoppingCart className="h-3.5 w-3.5" /> Move to bag · ₹{group.total}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="space-y-2">
                <div className="text-xs font-semibold text-[#525252]">Group bag ({group.items.length})</div>
                {group.items.length === 0 ? (
                  <p className="text-xs text-[#737373] py-4">No items yet.</p>
                ) : (
                  <div className="divide-y divide-[#F0F0F0] rounded-xl border border-[#EAEAEA] px-3">
                    {group.items.map((item) => (
                      <div key={item.id} className="flex items-center justify-between py-2.5 text-xs">
                        <div>
                          <div className="font-semibold text-[#171717]">
                            {item.quantity}× {item.dish_name}
                          </div>
                          <div className="text-[11px] text-[#737373]">{item.member_name}</div>
                        </div>
                        <span className="font-medium tabular-nums">₹{item.line_total}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#525252]">Add items</span>
                  <input
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    placeholder="Your name"
                    className="rounded-lg border border-[#E5E5E5] px-2.5 py-1 text-xs w-32"
                  />
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-[#F0F0F0] rounded-xl border border-[#EAEAEA] px-3">
                  {menuDishes.slice(0, 12).map((d) => (
                    <div key={d.id} className="flex items-center justify-between py-2.5 text-xs">
                      <div className="min-w-0 pr-2">
                        <div className="font-medium text-[#171717] truncate">{d.name}</div>
                        <div className="text-[11px] text-[#737373] tabular-nums">₹{d.price}</div>
                      </div>
                      <button
                        onClick={() => handleAddFriendItem(d.id)}
                        className="inline-flex items-center gap-0.5 rounded-md border border-[#E5E5E5] px-2.5 py-1 font-semibold text-[#15803D] hover:bg-[#ECFDF3] cursor-pointer"
                      >
                        <Plus className="h-3 w-3" /> Add
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
