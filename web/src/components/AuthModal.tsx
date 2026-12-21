import React, { useState } from 'react';
import { ShieldCheck, Sparkles, X } from 'lucide-react';
import { api, setStoredToken } from '../api';
import { ALL_ALLERGENS, ALL_CITIES, type Diet, type User } from '../types';

interface Props {
  mode: 'auth' | 'profile';
  user: User | null;
  onClose: () => void;
  onAuthenticated: (user: User, token: string) => void;
  onProfileUpdated: (user: User) => void;
  onLogout: () => void;
}

const DIET_OPTIONS: Array<{ value: Diet; label: string; desc: string }> = [
  { value: 'veg', label: 'Vegetarian', desc: 'Veg dishes only' },
  { value: 'jain', label: 'Jain', desc: 'Veg + Jain-friendly only' },
  { value: 'eggetarian', label: 'Eggetarian', desc: 'Veg & egg dishes' },
  { value: 'nonveg', label: 'Non-Veg', desc: 'All dishes allowed' },
];

export const AuthModal: React.FC<Props> = ({
  mode,
  user,
  onClose,
  onAuthenticated,
  onProfileUpdated,
  onLogout,
}) => {
  const [authTab, setAuthTab] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('demo@twiggy.in');
  const [password, setPassword] = useState('twiggy-demo-password');
  const [name, setName] = useState(user?.name ?? '');
  const [diet, setDiet] = useState<Diet>(user?.diet ?? 'veg');
  const [allergens, setAllergens] = useState<string[]>(user?.allergens ?? ['peanut']);
  const [city, setCity] = useState(user?.city ?? 'Bengaluru');
  const [address, setAddress] = useState(user?.address ?? '100 Feet Road, Indiranagar, Bengaluru 560038');
  const [budget, setBudget] = useState(user?.budget ?? 500);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const handleDemo = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.demoLogin();
      setStoredToken(res.token);
      onAuthenticated(res.user, res.token);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Demo login failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (mode === 'profile' && user) {
        const res = await api.updateProfile({
          name: name.trim() || user.name,
          diet,
          allergens,
          city,
          address: address.trim() || user.address,
          budget: Number(budget) || 500,
        });
        onProfileUpdated(res.user);
        onClose();
      } else if (authTab === 'login') {
        const res = await api.login(email, password);
        setStoredToken(res.token);
        onAuthenticated(res.user, res.token);
      } else {
        const res = await api.signup({
          email,
          password,
          name: name.trim() || email.split('@')[0],
          diet,
          allergens,
          city,
          address,
          budget: Number(budget) || 500,
        });
        setStoredToken(res.token);
        onAuthenticated(res.user, res.token);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1A1410]/40 p-4 backdrop-blur-xs">
      <div className="relative w-full max-w-lg rounded-3xl border border-[#E6DDD2] bg-white p-6 shadow-2xl max-h-[90vh] overflow-y-auto animate-fade-up">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-2 text-[#5C5148] hover:bg-[#F3EDE4] transition"
          aria-label="Close"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-5">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#157A4C]/10 px-3 py-1 text-[11px] font-bold text-[#157A4C]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Code-Enforced Safety Profile
          </div>
          <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight text-[#1A1410]">
            {mode === 'profile' ? 'Your Food Safety Profile' : authTab === 'login' ? 'Welcome back' : 'Create your Twiggy account'}
          </h2>
          <p className="mt-1 text-sm text-[#5C5148]">
            {mode === 'profile'
              ? 'Changes apply immediately to both Genie Chat and external MCP tool calls.'
              : 'Every cart, order, and MCP token is strictly isolated to one user.'}
          </p>
        </div>

        {mode === 'auth' && (
          <div className="mb-5 flex gap-1.5 rounded-xl bg-[#F3EDE4] p-1">
            <button
              type="button"
              onClick={() => setAuthTab('login')}
              className={`flex-1 rounded-lg py-2 text-sm font-bold transition ${
                authTab === 'login' ? 'bg-white text-[#1A1410] shadow-xs' : 'text-[#5C5148] hover:text-[#1A1410]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setAuthTab('signup')}
              className={`flex-1 rounded-lg py-2 text-sm font-bold transition ${
                authTab === 'signup' ? 'bg-white text-[#1A1410] shadow-xs' : 'text-[#5C5148] hover:text-[#1A1410]'
              }`}
            >
              Sign Up
            </button>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-xl border border-[#F7BABA] bg-[#FDECEC] px-3.5 py-2.5 text-sm font-medium text-[#B91C1C]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'auth' && (
            <>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#5C5148] mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3.5 py-2.5 text-sm focus:border-[#E84C1E] focus:outline-none focus:bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#5C5148] mb-1">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3.5 py-2.5 text-sm focus:border-[#E84C1E] focus:outline-none focus:bg-white"
                />
              </div>
            </>
          )}

          {(mode === 'profile' || authTab === 'signup') && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#5C5148] mb-1">Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="w-full rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3.5 py-2.5 text-sm focus:border-[#E84C1E] focus:outline-none focus:bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#5C5148] mb-1">Default Budget (₹)</label>
                  <input
                    type="number"
                    min={50}
                    step={50}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3.5 py-2.5 text-sm font-mono-code focus:border-[#E84C1E] focus:outline-none focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#5C5148] mb-1.5">Diet Preference</label>
                <div className="grid grid-cols-2 gap-2">
                  {DIET_OPTIONS.map((opt) => (
                    <button
                      type="button"
                      key={opt.value}
                      onClick={() => setDiet(opt.value)}
                      className={`rounded-xl border p-2.5 text-left transition ${
                        diet === opt.value
                          ? 'border-[#157A4C] bg-[#E6F4EC] text-[#157A4C]'
                          : 'border-[#E6DDD2] bg-[#FAF7F2] text-[#1A1410] hover:border-[#D5C8B8]'
                      }`}
                    >
                      <div className="text-sm font-bold">{opt.label}</div>
                      <div className="text-[11px] opacity-80">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#5C5148] mb-1.5">
                  Allergens to Block (Strictly Enforced in Code)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_ALLERGENS.map((a) => {
                    const active = allergens.includes(a);
                    return (
                      <button
                        type="button"
                        key={a}
                        onClick={() => toggleAllergen(a)}
                        className={`rounded-full border px-3 py-1 text-xs font-bold capitalize transition ${
                          active
                            ? 'border-[#C62828] bg-[#FDECEC] text-[#C62828]'
                            : 'border-[#E6DDD2] bg-white text-[#5C5148] hover:border-[#D5C8B8]'
                        }`}
                      >
                        {active ? '✕ ' : '+ '}
                        {a.replace('_', ' ')}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#5C5148] mb-1">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3.5 py-2.5 text-sm focus:border-[#E84C1E] focus:outline-none focus:bg-white"
                  >
                    {ALL_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-[#5C5148] mb-1">Delivery Address</label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3.5 py-2.5 text-sm focus:border-[#E84C1E] focus:outline-none focus:bg-white"
                  />
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[#E84C1E] py-3 text-sm font-bold text-white shadow-sm hover:bg-[#C93B12] disabled:opacity-60 transition cursor-pointer"
          >
            {loading
              ? 'Saving...'
              : mode === 'profile'
              ? 'Save Safety Profile'
              : authTab === 'login'
              ? 'Sign In'
              : 'Create Account'}
          </button>
        </form>

        {mode === 'auth' && (
          <div className="mt-4 pt-4 border-t border-[#E6DDD2]">
            <button
              type="button"
              onClick={handleDemo}
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] py-2.5 text-sm font-bold text-[#1A1410] hover:bg-[#F3EDE4] transition cursor-pointer"
            >
              <Sparkles className="h-4 w-4 text-[#E84C1E]" />
              One-Click Demo Account (Veg · No Peanut · Bengaluru)
            </button>
          </div>
        )}

        {mode === 'profile' && user && (
          <div className="mt-4 pt-4 border-t border-[#E6DDD2] flex items-center justify-between text-xs text-[#5C5148]">
            <span className="font-mono-code truncate mr-2">{user.email}</span>
            <button
              type="button"
              onClick={onLogout}
              className="font-bold text-[#C62828] hover:underline shrink-0 cursor-pointer"
            >
              Sign out
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
