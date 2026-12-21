import React, { useState } from 'react';
import { X } from 'lucide-react';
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
  { value: 'jain', label: 'Jain', desc: 'No onion, garlic, or root veg' },
  { value: 'eggetarian', label: 'Eggetarian', desc: 'Veg and egg dishes' },
  { value: 'nonveg', label: 'Non-veg', desc: 'All menu items' },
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
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]">
      <div className="relative w-full max-w-md rounded-2xl border border-[#EAEAEA] bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto animate-fade-up">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-lg p-1.5 text-[#737373] hover:bg-[#F5F5F5] hover:text-[#171717] transition cursor-pointer"
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </button>

        <h2 className="text-xl font-bold tracking-tight text-[#171717]">
          {mode === 'profile' ? 'Preferences & address' : authTab === 'login' ? 'Sign in to Twiggy' : 'Create an account'}
        </h2>
        <p className="mt-1 text-xs text-[#737373]">
          {mode === 'profile'
            ? 'Your diet and allergy settings block unsafe dishes across web and API.'
            : 'Keep your delivery address, allergies, and order history in one place.'}
        </p>

        {mode === 'auth' && (
          <div className="mt-4 flex gap-1 rounded-lg bg-[#F5F5F5] p-1">
            <button
              type="button"
              onClick={() => setAuthTab('login')}
              className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition cursor-pointer ${
                authTab === 'login' ? 'bg-white text-[#171717] shadow-xs' : 'text-[#737373]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => setAuthTab('signup')}
              className={`flex-1 rounded-md py-1.5 text-xs font-semibold transition cursor-pointer ${
                authTab === 'signup' ? 'bg-white text-[#171717] shadow-xs' : 'text-[#737373]'
              }`}
            >
              Sign up
            </button>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-medium text-[#B91C1C]">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {mode === 'auth' && (
            <>
              <div>
                <label className="block text-xs font-medium text-[#404040] mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-sm focus:border-[#171717] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#404040] mb-1">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-sm focus:border-[#171717] focus:outline-none"
                />
              </div>
            </>
          )}

          {(mode === 'profile' || authTab === 'signup') && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#404040] mb-1">Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    className="w-full rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-sm focus:border-[#171717] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#404040] mb-1">Budget (₹)</label>
                  <input
                    type="number"
                    min={50}
                    step={50}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="w-full rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-sm font-mono-code focus:border-[#171717] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#404040] mb-1.5">Diet</label>
                <div className="grid grid-cols-2 gap-2">
                  {DIET_OPTIONS.map((opt) => (
                    <button
                      type="button"
                      key={opt.value}
                      onClick={() => setDiet(opt.value)}
                      className={`rounded-lg border p-2.5 text-left transition cursor-pointer ${
                        diet === opt.value
                          ? 'border-[#15803D] bg-[#ECFDF3] text-[#15803D]'
                          : 'border-[#E5E5E5] bg-white text-[#171717] hover:bg-[#FAFAFA]'
                      }`}
                    >
                      <div className="text-xs font-semibold">{opt.label}</div>
                      <div className="text-[11px] opacity-75">{opt.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#404040] mb-1.5">Allergies to avoid</label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_ALLERGENS.map((a) => {
                    const active = allergens.includes(a);
                    return (
                      <button
                        type="button"
                        key={a}
                        onClick={() => toggleAllergen(a)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-medium capitalize transition cursor-pointer ${
                          active
                            ? 'border-[#DC2626] bg-[#FEF2F2] text-[#DC2626]'
                            : 'border-[#E5E5E5] bg-white text-[#525252] hover:bg-[#F5F5F5]'
                        }`}
                      >
                        {a.replace('_', ' ')}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#404040] mb-1">City</label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-sm focus:border-[#171717] focus:outline-none"
                  >
                    {ALL_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#404040] mb-1">Delivery address</label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full rounded-lg border border-[#E5E5E5] bg-white px-3 py-2 text-sm focus:border-[#171717] focus:outline-none"
                  />
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-[#FC4C02] py-2.5 text-sm font-semibold text-white hover:bg-[#E04300] disabled:opacity-60 transition cursor-pointer"
          >
            {loading
              ? 'Saving...'
              : mode === 'profile'
              ? 'Save changes'
              : authTab === 'login'
              ? 'Sign in'
              : 'Create account'}
          </button>
        </form>

        {mode === 'auth' && (
          <button
            type="button"
            onClick={handleDemo}
            disabled={loading}
            className="mt-3 w-full rounded-lg border border-[#E5E5E5] bg-white py-2 text-xs font-semibold text-[#171717] hover:bg-[#F5F5F5] transition cursor-pointer"
          >
            Continue with demo account
          </button>
        )}

        {mode === 'profile' && user && (
          <div className="mt-4 pt-3.5 border-t border-[#EAEAEA] flex items-center justify-between text-xs text-[#737373]">
            <span className="truncate mr-2">{user.email}</span>
            <button
              type="button"
              onClick={onLogout}
              className="font-semibold text-[#DC2626] hover:underline shrink-0 cursor-pointer"
            >
              Sign out
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
