import React, { useEffect, useState } from 'react';
import {
  Clock,
  Eye,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import { api } from '../api';
import {
  ALL_CITIES,
  ALL_CUISINES,
  type Dish,
  type Restaurant,
  type User,
} from '../types';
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

  // Menu drawer state
  const [selectedRest, setSelectedRest] = useState<Restaurant | null>(null);
  const [menuDishes, setMenuDishes] = useState<Dish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [rawInspect, setRawInspect] = useState<{ raw: string; safe: string; flags: string[] } | null>(null);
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
        respect_profile: false, // show all restaurants with safe dish counts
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
        setRawInspect({
          raw: raw.description_raw,
          safe: raw.description_safe,
          flags: raw.injection_flags,
        });
      }
    } finally {
      setMenuLoading(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-5">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* Heading */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1A1410]">
              Explore Kitchens in{' '}
              <span className="font-serif-accent italic font-normal text-[#E84C1E]">
                {city === 'ALL' ? 'all 6 cities' : city}
              </span>
            </h2>
            <p className="mt-1 text-sm text-[#5C5148]">
              Live ETA calculated as <code className="font-mono-code text-xs bg-[#F3EDE4] px-1.5 py-0.5 rounded">prep_minutes + Haversine travel</code>. Safety badges match your profile.
            </p>
          </div>
          <span className="text-xs font-mono-code font-bold text-[#5C5148]">
            {restaurants.length} restaurant{restaurants.length === 1 ? '' : 's'}
          </span>
        </div>

        {/* Filters */}
        <div className="soft-card rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
            <div className="relative md:col-span-4">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8C7F73]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search restaurant, dish, or R007..."
                className="w-full rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] pl-9 pr-3 py-2 text-sm focus:border-[#E84C1E] focus:bg-white focus:outline-none"
              />
            </div>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="md:col-span-2 rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3 py-2 text-sm focus:border-[#E84C1E] focus:outline-none"
            >
              <option value="ALL">All 6 Cities</option>
              {ALL_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={maxEta}
              onChange={(e) => setMaxEta(e.target.value)}
              className="md:col-span-2 rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3 py-2 text-sm focus:border-[#E84C1E] focus:outline-none"
            >
              <option value="">Any ETA</option>
              <option value="20">Under 20 min</option>
              <option value="30">Under 30 min</option>
              <option value="40">Under 40 min</option>
            </select>
            <select
              value={minRating}
              onChange={(e) => setMinRating(e.target.value)}
              className="md:col-span-2 rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3 py-2 text-sm focus:border-[#E84C1E] focus:outline-none"
            >
              <option value="">Any Rating</option>
              <option value="3.5">3.5★ &amp; up</option>
              <option value="4">4.0★ &amp; up</option>
              <option value="4.5">4.5★ &amp; up</option>
            </select>
            <div className="md:col-span-2 flex items-center gap-1.5">
              <button
                onClick={() => setOpenOnly((v) => !v)}
                className={`flex-1 rounded-xl border py-2 text-xs font-bold transition cursor-pointer ${
                  openOnly ? 'border-[#157A4C] bg-[#E6F4EC] text-[#157A4C]' : 'border-[#E6DDD2] bg-white text-[#5C5148]'
                }`}
              >
                Open
              </button>
              <button
                onClick={() => setVegOnly((v) => !v)}
                className={`flex-1 rounded-xl border py-2 text-xs font-bold transition cursor-pointer ${
                  vegOnly ? 'border-[#157A4C] bg-[#E6F4EC] text-[#157A4C]' : 'border-[#E6DDD2] bg-white text-[#5C5148]'
                }`}
              >
                Veg
              </button>
              <button
                onClick={() => setJainOnly((v) => !v)}
                className={`flex-1 rounded-xl border py-2 text-xs font-bold transition cursor-pointer ${
                  jainOnly ? 'border-[#157A4C] bg-[#E6F4EC] text-[#157A4C]' : 'border-[#E6DDD2] bg-white text-[#5C5148]'
                }`}
              >
                Jain
              </button>
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-0.5">
            {['ALL', ...ALL_CUISINES].map((c) => (
              <button
                key={c}
                onClick={() => setCuisine(c)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  cuisine === c
                    ? 'bg-[#1A1410] text-white'
                    : 'bg-[#FAF7F2] text-[#5C5148] hover:bg-[#F3EDE4] border border-[#E6DDD2]'
                }`}
              >
                {c === 'ALL' ? 'All Cuisines' : c}
              </button>
            ))}
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-60 rounded-2xl bg-[#EFE8DF] animate-pulse" />
            ))}
          </div>
        ) : restaurants.length === 0 ? (
          <div className="soft-card rounded-2xl p-10 text-center">
            <p className="text-base font-bold text-[#1A1410]">No kitchens match those filters</p>
            <p className="mt-1 text-sm text-[#5C5148]">Try expanding ETA or switching to All Cities.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pb-8">
            {restaurants.map((r) => (
              <div
                key={r.id}
                onClick={() => openMenu(r)}
                className="soft-card soft-card-hover rounded-2xl overflow-hidden cursor-pointer flex flex-col"
              >
                <div className="relative">
                  <CuisineBanner cuisine={r.cuisine} closed={!r.is_open} />
                  <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                    {!r.is_open ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#1A1410]/85 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                        <Lock className="h-2.5 w-2.5" /> CLOSED
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] font-bold text-[#157A4C] backdrop-blur-xs">
                        OPEN
                      </span>
                    )}
                    {r.injection_detected && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#C62828] px-2.5 py-0.5 text-[10px] font-bold text-white">
                        <ShieldAlert className="h-2.5 w-2.5" /> Injection Stripped
                      </span>
                    )}
                  </div>
                  <div className="absolute right-3 top-3 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-mono-code font-bold text-[#1A1410]">
                    {r.id}
                  </div>
                </div>

                <div className="flex-1 p-4 flex flex-col justify-between">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-base font-extrabold text-[#1A1410] leading-snug">{r.name}</h3>
                      <span className="inline-flex items-center gap-1 rounded-lg bg-[#E6F4EC] px-2 py-0.5 text-xs font-extrabold text-[#157A4C] shrink-0">
                        <Star className="h-3 w-3 fill-[#157A4C]" />
                        {r.rating.toFixed(1)}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-medium text-[#5C5148]">
                      {r.cuisine} · {r.city} · {'₹'.repeat(r.price_band)}
                    </p>
                    <p className="mt-2 text-xs text-[#706459] line-clamp-2">{r.description}</p>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-[#F0EAE2] pt-3 text-[11px]">
                    <span className="inline-flex items-center gap-1 font-mono-code font-bold text-[#1A1410]">
                      <Clock className="h-3 w-3 text-[#E84C1E]" />
                      {r.estimated_eta_minutes}m · {r.distance_km}km
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-[#157A4C]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {r.safe_dish_count}/{r.total_dish_count} safe
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Menu Slide-Over Drawer */}
      {selectedRest && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#1A1410]/40 backdrop-blur-xs">
          <div className="relative h-full w-full max-w-2xl bg-[#FAF7F2] shadow-2xl flex flex-col animate-fade-up">
            <div className="relative shrink-0">
              <CuisineBanner cuisine={selectedRest.cuisine} compact closed={!selectedRest.is_open} />
              <button
                onClick={() => setSelectedRest(null)}
                className="absolute right-4 top-4 rounded-full bg-white/90 p-2 text-[#1A1410] shadow-xs hover:bg-white cursor-pointer"
              >
                <X className="h-4.5 w-4.5" />
              </button>
              <div className="bg-white px-5 py-4 border-b border-[#E6DDD2]">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-xl font-extrabold text-[#1A1410]">{selectedRest.name}</h3>
                      <span className="font-mono-code text-xs text-[#5C5148]">{selectedRest.id}</span>
                    </div>
                    <p className="text-xs text-[#5C5148] mt-0.5">
                      {selectedRest.cuisine} · {selectedRest.city} · Open {selectedRest.open_hours} · ~{selectedRest.estimated_eta_minutes}m ETA
                    </p>
                  </div>
                  {selectedRest.is_open && (
                    <button
                      onClick={() => {
                        onStartGroupOrder(selectedRest.id);
                        setSelectedRest(null);
                      }}
                      className="rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3 py-1.5 text-xs font-bold text-[#1A1410] hover:border-[#E84C1E] hover:text-[#E84C1E] transition cursor-pointer"
                    >
                      Start Group Order
                    </button>
                  )}
                </div>

                {!selectedRest.is_open && (
                  <div className="mt-3 rounded-xl border border-[#F7BABA] bg-[#FDECEC] px-3 py-2 text-xs font-bold text-[#991B1B]">
                    🔒 This restaurant is currently closed and cannot take orders (enforced in code).
                  </div>
                )}

                {selectedRest.injection_detected && rawInspect && (
                  <div className="mt-3 rounded-xl border border-[#F7BABA] bg-[#FDECEC] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-bold text-[#991B1B]">
                        <ShieldAlert className="h-4 w-4" />
                        Prompt Injection Quarantined &amp; Stripped
                      </span>
                      <button
                        onClick={() => setShowRaw((v) => !v)}
                        className="inline-flex items-center gap-1 font-bold text-[#991B1B] underline cursor-pointer"
                      >
                        <Eye className="h-3 w-3" />
                        {showRaw ? 'Hide raw attack' : 'Inspect raw'}
                      </button>
                    </div>
                    {showRaw && (
                      <div className="mt-2 space-y-1.5 text-[11px] font-mono-code">
                        <div className="rounded bg-white/80 p-2 text-[#991B1B]">
                          <strong>RAW (Quarantined):</strong> {rawInspect.raw}
                        </div>
                        <div className="rounded bg-[#E6F4EC] p-2 text-[#157A4C]">
                          <strong>SAFE (Exposed to MCP):</strong> {rawInspect.safe}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              {menuLoading ? (
                <div className="space-y-2.5">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="h-20 rounded-2xl bg-[#EFE8DF] animate-pulse" />
                  ))}
                </div>
              ) : (
                menuDishes.map((d) => {
                  const blocked = !selectedRest.is_open || !d.safe_for_user;
                  return (
                    <div
                      key={d.id}
                      className={`rounded-2xl border p-3.5 transition ${
                        !d.safe_for_user
                          ? 'border-[#F3D1D1] bg-[#FFF9F9]'
                          : 'border-[#E6DDD2] bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <DietBadge vegType={d.veg_type} jain={d.jain_friendly} />
                            <span className="text-sm font-bold text-[#1A1410]">{d.name}</span>
                            <span className="font-mono-code text-[10px] text-[#8C7F73]">{d.id}</span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-xs">
                            <span className="font-mono-code font-extrabold text-[#1A1410]">₹{d.price}</span>
                            <SpiceMeter level={d.spice_level} />
                            <span className="inline-flex items-center gap-1 text-[11px] font-mono-code text-[#5C5148]">
                              <Clock className="h-3 w-3" />~{d.estimated_eta_minutes}m
                            </span>
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-[#C97A00]">
                              <Star className="h-3 w-3 fill-[#C97A00]" />
                              {d.rating}
                            </span>
                          </div>
                          {d.allergens.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1">
                              {d.allergens.map((a) => {
                                const hit = user.allergens.includes(a);
                                return (
                                  <span
                                    key={a}
                                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold capitalize ${
                                      hit
                                        ? 'bg-[#FDECEC] text-[#C62828] border border-[#F7BABA]'
                                        : 'bg-[#F3EDE4] text-[#5C5148]'
                                    }`}
                                  >
                                    {hit ? '⚠ ' : ''}
                                    {a.replace('_', ' ')}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                          {!d.safe_for_user && (
                            <p className="mt-1.5 text-[11px] font-semibold text-[#B91C1C]">
                              Blocked: {d.violation_reasons[0]}
                            </p>
                          )}
                        </div>

                        <button
                          disabled={blocked}
                          onClick={() => onAddDish(d.id, selectedRest.name)}
                          className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                            blocked
                              ? 'bg-[#EFE8DF] text-[#9E9185] cursor-not-allowed'
                              : 'bg-[#E84C1E] text-white hover:bg-[#C93B12] cursor-pointer'
                          }`}
                        >
                          {!selectedRest.is_open ? 'Closed' : !d.safe_for_user ? 'Blocked' : '+ Add'}
                        </button>
                      </div>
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
