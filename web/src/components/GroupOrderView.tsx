import React, { useEffect, useState } from 'react';
import { Copy, Plus, ShoppingCart, Users } from 'lucide-react';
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
  const [title, setTitle] = useState(`${user.name.split(' ')[0]}'s Team Lunch`);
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
    if (initialCode) {
      loadGroup(initialCode);
    }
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
      setMessage(`Group order created! Share code ${res.group_order.code} with friends.`);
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
      const skippedText = res.skipped.length
        ? ` (${res.skipped.length} item(s) blocked by your diet/allergen guardrails)`
        : '';
      onImportedToCart(`Imported ${res.added.length} item(s) from ${group.code}${skippedText}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to import');
    }
  };

  const copyLink = () => {
    if (!group) return;
    const url = `${window.location.origin}/?group=${group.code}`;
    navigator.clipboard?.writeText(url);
    setMessage(`Copied shareable link: ${url}`);
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-5">
      <div className="mx-auto max-w-5xl space-y-5 pb-10">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E84C1E]/10 px-3 py-1 text-[11px] font-bold text-[#E84C1E]">
            <Users className="h-3.5 w-3.5" />
            Bonus Feature
          </span>
          <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1A1410]">
            Shared{' '}
            <span className="font-serif-accent italic font-normal text-[#E84C1E]">Group Orders</span>
          </h2>
          <p className="mt-1 text-sm text-[#5C5148]">
            Friends add items via a shared link — when you import to your cart, Twiggy runs every dish through your safety guardrails.
          </p>
        </div>

        {message && (
          <div className="rounded-xl border border-[#B6E0C7] bg-[#E6F4EC] px-4 py-2.5 text-xs font-bold text-[#157A4C]">
            {message}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-[#F7BABA] bg-[#FDECEC] px-4 py-2.5 text-xs font-bold text-[#B91C1C]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="soft-card rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-[#1A1410]">Start a New Group Order</h3>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Friday Team Lunch"
              className="w-full rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3 py-2 text-sm"
            />
            <select
              value={restId}
              onChange={(e) => setRestId(e.target.value)}
              className="w-full rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3 py-2 text-sm"
            >
              {restaurants.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.cuisine} · {r.city})
                </option>
              ))}
            </select>
            <button
              onClick={handleCreate}
              className="w-full rounded-xl bg-[#E84C1E] py-2.5 text-xs font-bold text-white hover:bg-[#C93B12] transition cursor-pointer"
            >
              Create Shareable Link
            </button>
          </div>

          <div className="soft-card rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-[#1A1410]">Join Existing Group by Code</h3>
            <input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Enter 6-character code (e.g. A1B2C3)"
              className="w-full rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3 py-2 text-sm font-mono-code"
            />
            <button
              onClick={() => loadGroup(joinCode)}
              disabled={!joinCode.trim()}
              className="w-full rounded-xl bg-[#1A1410] py-2.5 text-xs font-bold text-white disabled:opacity-40 hover:bg-[#332A23] transition cursor-pointer"
            >
              Open Group Order
            </button>
          </div>
        </div>

        {group && (
          <div className="soft-card rounded-3xl p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E6DDD2] pb-3">
              <div>
                <h3 className="text-lg font-extrabold text-[#1A1410]">{group.title}</h3>
                <p className="text-xs text-[#5C5148]">
                  {group.restaurant_name} · Code: <strong className="font-mono-code">{group.code}</strong> · {group.member_count} member(s)
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={copyLink}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3 py-2 text-xs font-bold text-[#1A1410] hover:bg-[#F3EDE4] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Link
                </button>
                <button
                  onClick={handleImport}
                  disabled={group.items.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#157A4C] px-4 py-2 text-xs font-bold text-white disabled:opacity-40 hover:bg-[#11633D] cursor-pointer"
                >
                  <ShoppingCart className="h-3.5 w-3.5" />
                  Import to Cart (₹{group.total})
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-[#5C5148]">
                  Combined Basket ({group.items.length} items)
                </div>
                {group.items.length === 0 ? (
                  <p className="text-xs text-[#8C7F73] py-4">No items added yet. Pick dishes on the right!</p>
                ) : (
                  <div className="divide-y divide-[#EFE8DF] rounded-2xl border border-[#E6DDD2] bg-[#FAF7F2] px-3">
                    {group.items.map((item) => (
                      <div key={item.id} className="flex items-center justify-between py-2.5 text-xs">
                        <div>
                          <div className="font-bold text-[#1A1410]">
                            {item.quantity}× {item.dish_name}
                          </div>
                          <div className="text-[11px] text-[#5C5148]">Added by {item.member_name}</div>
                        </div>
                        <span className="font-mono-code font-bold">₹{item.line_total}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#5C5148]">Add as Friend</span>
                  <input
                    value={memberName}
                    onChange={(e) => setMemberName(e.target.value)}
                    placeholder="Your name"
                    className="rounded-lg border border-[#E6DDD2] bg-white px-2.5 py-1 text-xs w-36"
                  />
                </div>
                <div className="max-h-72 overflow-y-auto space-y-1.5 pr-1">
                  {menuDishes.slice(0, 12).map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between rounded-xl border border-[#E6DDD2] bg-white px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold truncate">{d.name}</div>
                        <div className="font-mono-code text-[11px] text-[#5C5148]">₹{d.price}</div>
                      </div>
                      <button
                        onClick={() => handleAddFriendItem(d.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#E84C1E]/10 px-2.5 py-1 font-bold text-[#E84C1E] hover:bg-[#E84C1E] hover:text-white transition cursor-pointer"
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
