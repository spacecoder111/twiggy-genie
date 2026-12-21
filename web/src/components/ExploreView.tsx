import React, { useEffect, useState } from 'react';
import { Clock, Eye, Lock, Search, Star, X } from 'lucide-react';
import { api } from '../api';
import { ALL_CITIES, ALL_CUISINES, type Dish, type Restaurant, type User } from '../types';
import { CuisineBanner, DietBadge, SpiceMeter } from './CuisineBanner';

interface Props {
  user: User;
  onAddDish: (dishId: string, restaurantName: string) => Promise<void>;
  onStartGroupOrder: (restaurantId: string) => void;
}

export const ExploreView: React.FC<Props> = ({ user, onAddDish, onStartGroupOrder }) => {
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [city, setCity] = useState<string>(user.city);
  const [cuisine, setCuisine] = useState<string>('ALL');
  const [query, setQuery] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [vegOnly, setVegOnly] = useState(false);
  const [jainOnly, setJainOnly] = useState(user.diet === 'jain');
  const [maxEta, setMaxEta] = useState<string>('');
  const [minRating, setMinRating] = useState<string>('');

  const [selectedRest, setSelectedRest] = useState<Restaurant | null>(null);
  const [menuDishes, setMenuDishes] = useState<Dish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [rawInspect, setRawInspect] = useState<{ raw: string; safe: string } | null>(null);
  const [showRaw, setShowRaw] = useState(false);

  useEffect(() => {
    setCity(user.city);
  }, [user.city]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .restaurants({
        city,
        cuisine: cuisine !== 'ALL' ? cuisine : undefined,
        query: query.trim() || undefined,
        open_only: openOnly || undefined,
        veg_only: vegOnly || undefined,
        jain_only: jainOnly || undefined,
        max_eta_minutes: maxEta ? Number(maxEta) : undefined,
        min_rating: minRating ? Number(minRating) : undefined,
        respect_profile: false,
      })
      .then((res) => {
        if (active) setRestaurants(res.restaurants);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [city, cuisine, query, openOnly, vegOnly, jainOnly, maxEta, minRating]);

  const openMenu = async (r: Restaurant) => {
    setSelectedRest(r);
    setMenuLoading(true);
    setRawInspect(null);
    setShowRaw(false);
    try {
      const res = await api.menu(r.id);
      setMenuDishes(res.dishes);
      if (r.injection_detected) {
        const raw = await api.rawRestaurant(r.id);
        setRawInspect({ raw: raw.description_raw, safe: raw.description_safe });
      }
    } finally {
      setMenuLoading(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-6 bg-white">
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#171717]">
              Restaurants in {city === 'ALL' ? 'all cities' : city}
            </h2>
            <p className="mt-0.5 text-sm text-[#737373]">{restaurants.length} places delivering near you</p>
          </div>
        </div>

        {/* Clean Filter Row */}
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
            <div className="relative md:col-span-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#A3A3A3]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search restaurants or dishes..."
                className="w-full rounded-lg border border-[#E5E5E5] bg-[#FAFAFA] pl-9 pr-3 py-2 text-sm focus:border-[#171717] focus:bg-white focus:outline-none"
              />
            </div>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="md:col-span-2 rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-sm focus:border-[#171717] focus:outline-none"
            >
              <option value="ALL">All cities</option>
              {ALL_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={maxEta}
              onChange={(e) => setMaxEta(e.target.value)}
              className="md:col-span-2 rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-sm focus:border-[#171717] focus:outline-none"
            >
              <option value="">Delivery time</option>
              <option value="20">Under 20 min</option>
              <option value="30">Under 30 min</option>
              <option value="40">Under 40 min</option>
            </select>
            <select
              value={minRating}
              onChange={(e) => setMinRating(e.target.value)}
              className="md:col-span-2 rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-sm focus:border-[#171717] focus:outline-none"
            >
              <option value="">Rating</option>
              <option value="3.5">3.5+</option>
              <option value="4">4.0+</option>
              <option value="4.5">4.5+</option>
            </select>
            <div className="md:col-span-2 flex gap-1.5">
              <button
                onClick={() => setOpenOnly((v) => !v)}
                className={`flex-1 rounded-lg border py-2 text-xs font-medium transition cursor-pointer ${
                  openOnly ? 'border-[#171717] bg-[#171717] text-white' : 'border-[#E5E5E5] text-[#404040] hover:bg-[#F5F5F5]'
                }`}
              >
                Open
              </button>
              <button
                onClick={() => setVegOnly((v) => !v)}
                className={`flex-1 rounded-lg border py-2 text-xs font-medium transition cursor-pointer ${
                  vegOnly ? 'border-[#15803D] bg-[#ECFDF3] text-[#15803D]' : 'border-[#E5E5E5] text-[#404040] hover:bg-[#F5F5F5]'
                }`}
              >
                Veg
              </button>
              <button
                onClick={() => setJainOnly((v) => !v)}
                className={`flex-1 rounded-lg border py-2 text-xs font-medium transition cursor-pointer ${
                  jainOnly ? 'border-[#15803D] bg-[#ECFDF3] text-[#15803D]' : 'border-[#E5E5E5] text-[#404040] hover:bg-[#F5F5F5]'
                }`}
              >
                Jain
              </button>
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {['ALL', ...ALL_CUISINES].map((c) => (
              <button
                key={c}
                onClick={() => setCuisine(c)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                  cuisine === c
                    ? 'bg-[#171717] text-white'
                    : 'bg-[#F5F5F5] text-[#404040] hover:bg-[#EAEAEA]'
                }`}
              >
                {c === 'ALL' ? 'All' : c}
              </button>
            ))}
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="space-y-2.5">
                <div className="h-40 rounded-xl bg-[#F0F0F0] animate-pulse" />
                <div className="h-4 w-2/3 rounded bg-[#F0F0F0] animate-pulse" />
                <div className="h-3 w-1/2 rounded bg-[#F5F5F5] animate-pulse" />
              </div>
            ))}
          </div>
        ) : restaurants.length === 0 ? (
          <div className="rounded-xl border border-[#EAEAEA] p-12 text-center">
            <p className="text-sm font-semibold text-[#171717]">No matching restaurants</p>
            <p className="mt-1 text-xs text-[#737373]">Try adjusting your filters.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-7 pb-10">
            {restaurants.map((r) => (
              <div key={r.id} onClick={() => openMenu(r)} className="group cursor-pointer">
                <div className="relative overflow-hidden rounded-xl">
                  <CuisineBanner
                    cuisine={r.cuisine}
                    closed={!r.is_open}
                    seed={r.id}
                    etaText={r.is_open ? `${r.estimated_eta_minutes} mins · ${r.distance_km} km` : 'Closed now'}
                  />
                  {!r.is_open && (
                    <div className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white">
                      <Lock className="h-2.5 w-2.5" /> Closed
                    </div>
                  )}
                  {r.injection_detected && (
                    <div className="absolute right-3 top-3 rounded-md bg-[#DC2626] px-2 py-0.5 text-[10px] font-semibold text-white">
                      Flagged
                    </div>
                  )}
                </div>

                <div className="mt-2.5 space-y-0.5">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-[15px] font-bold text-[#171717] truncate">{r.name}</h3>
                    <span className="inline-flex items-center gap-0.5 rounded-md bg-[#15803D] px-1.5 py-0.5 text-[11px] font-bold text-white shrink-0">
                      {r.rating.toFixed(1)}
                      <Star className="h-2.5 w-2.5 fill-white" />
                    </span>
                  </div>
                  <p className="text-xs text-[#737373] truncate">
                    {r.cuisine} · {'₹'.repeat(r.price_band)} · {r.city}
                  </p>
                  <p className="text-xs text-[#737373]">
                    {r.safe_dish_count} of {r.total_dish_count} dishes fit your diet
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Slide-over Menu Drawer */}
      {selectedRest && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]">
          <div className="relative h-full w-full max-w-xl bg-white shadow-2xl flex flex-col animate-fade-up">
            <div className="relative shrink-0">
              <CuisineBanner cuisine={selectedRest.cuisine} compact closed={!selectedRest.is_open} seed={selectedRest.id} />
              <button
                onClick={() => setSelectedRest(null)}
                className="absolute right-4 top-4 rounded-full bg-white p-1.5 text-[#171717] shadow-sm hover:bg-[#F5F5F5] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
              <div className="px-5 py-4 border-b border-[#EAEAEA]">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-lg font-bold text-[#171717]">{selectedRest.name}</h3>
                    <p className="text-xs text-[#737373] mt-0.5">
                      {selectedRest.cuisine} · {selectedRest.open_hours} · ~{selectedRest.estimated_eta_minutes} min
                    </p>
                  </div>
                  {selectedRest.is_open && (
                    <button
                      onClick={() => {
                        onStartGroupOrder(selectedRest.id);
                        setSelectedRest(null);
                      }}
                      className="rounded-lg border border-[#E5E5E5] px-3 py-1.5 text-xs font-medium text-[#171717] hover:bg-[#F5F5F5] cursor-pointer"
                    >
                      Group order
                    </button>
                  )}
                </div>

                {!selectedRest.is_open && (
                  <p className="mt-2.5 text-xs font-medium text-[#B91C1C] bg-[#FEF2F2] rounded-lg px-3 py-2 border border-[#FECACA]">
                    This restaurant is currently closed and not accepting orders.
                  </p>
                )}

                {selectedRest.injection_detected && rawInspect && (
                  <div className="mt-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#991B1B]">Suspicious description text removed</span>
                      <button
                        onClick={() => setShowRaw((v) => !v)}
                        className="inline-flex items-center gap-1 font-semibold text-[#991B1B] underline cursor-pointer"
                      >
                        <Eye className="h-3 w-3" />
                        {showRaw ? 'Hide' : 'Compare'}
                      </button>
                    </div>
                    {showRaw && (
                      <div className="mt-2 space-y-1.5 text-[11px] font-mono-code">
                        <div className="rounded bg-white p-2 text-[#991B1B]">Raw: {rawInspect.raw}</div>
                        <div className="rounded bg-[#ECFDF3] p-2 text-[#15803D]">Clean: {rawInspect.safe}</div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#F0F0F0] px-5">
              {menuLoading ? (
                <div className="py-6 space-y-3">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="h-16 rounded-lg bg-[#F5F5F5] animate-pulse" />
                  ))}
                </div>
              ) : (
                menuDishes.map((d) => {
                  const blocked = !selectedRest.is_open || !d.safe_for_user;
                  return (
                    <div key={d.id} className="py-4 flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <DietBadge vegType={d.veg_type} jain={d.jain_friendly} />
                          <span className="text-sm font-semibold text-[#171717]">{d.name}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-3 text-xs">
                          <span className="font-semibold tabular-nums text-[#171717]">₹{d.price}</span>
                          <SpiceMeter level={d.spice_level} />
                          <span className="inline-flex items-center gap-1 text-[11px] text-[#737373]">
                            <Clock className="h-3 w-3" /> {d.estimated_eta_minutes}m
                          </span>
                          <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[#15803D]">
                            <Star className="h-3 w-3 fill-[#15803D]" /> {d.rating}
                          </span>
                        </div>
                        {d.allergens.length > 0 && (
                          <p className="mt-1 text-[11px] text-[#737373] capitalize">
                            Contains: {d.allergens.map((a) => a.replace('_', ' ')).join(', ')}
                          </p>
                        )}
                        {!d.safe_for_user && (
                          <p className="mt-1 text-[11px] font-medium text-[#DC2626]">{d.violation_reasons[0]}</p>
                        )}
                      </div>

                      <button
                        disabled={blocked}
                        onClick={() => onAddDish(d.id, selectedRest.name)}
                        className={`shrink-0 rounded-lg px-4 py-1.5 text-xs font-bold uppercase tracking-wide transition ${
                          blocked
                            ? 'bg-[#F5F5F5] text-[#A3A3A3] cursor-not-allowed'
                            : 'border border-[#D4D4D4] bg-white text-[#15803D] hover:bg-[#ECFDF3] hover:border-[#15803D] cursor-pointer'
                        }`}
                      >
                        {!selectedRest.is_open ? 'Closed' : !d.safe_for_user ? 'N/A' : 'Add'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
