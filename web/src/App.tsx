import React, { useCallback, useEffect, useState } from 'react';
import {
  Compass,
  MapPin,
  Package,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Terminal,
  User as UserIcon,
  Users,
} from 'lucide-react';
import { api, getStoredToken, setStoredToken, streamGenieChat } from './api';
import type {
  Cart,
  ChatMessage,
  Order,
  OrderPreview,
  PreferencesData,
  ToolTraceEntry,
  User,
} from './types';
import { AuthModal } from './components/AuthModal';
import { GenieChat } from './components/GenieChat';
import { CartPanel } from './components/CartPanel';
import { ExploreView } from './components/ExploreView';
import { OrdersView } from './components/OrdersView';
import { GroupOrderView } from './components/GroupOrderView';
import { McpStudioView } from './components/McpStudioView';

type Tab = 'genie' | 'explore' | 'orders' | 'group' | 'mcp';

export function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [tab, setTab] = useState<Tab>('genie');
  const [cart, setCart] = useState<Cart | null>(null);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [preferences, setPreferences] = useState<PreferencesData | null>(null);
  const [streamingText, setStreamingText] = useState('');
  const [liveTools, setLiveTools] = useState<ToolTraceEntry[]>([]);
  const [isSending, setIsSending] = useState(false);

  const [authModalMode, setAuthModalMode] = useState<'auth' | 'profile' | null>(null);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [groupInitRest, setGroupInitRest] = useState<string | null>(null);
  const [groupInitCode, setGroupInitCode] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const showToast = useCallback((text: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 3600);
  }, []);

  const hydrateUserData = useCallback(async () => {
    const [cartRes, ordersRes, chatRes, prefsRes] = await Promise.all([
      api.cart(),
      api.orders(),
      api.chatHistory(),
      api.preferences(),
    ]);
    setCart(cartRes.cart);
    setOrders(ordersRes.orders);
    setMessages(chatRes.messages);
    setPreferences(prefsRes);
  }, []);

  // Boot: restore session or seamlessly auto-sign-in to the demo account so the app feels alive immediately
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const groupCode = sp.get('group');
    if (groupCode) {
      setGroupInitCode(groupCode.toUpperCase());
      setTab('group');
    }

    const token = getStoredToken();
    const init = async () => {
      try {
        if (token) {
          const me = await api.me();
          setUser(me.user);
          await hydrateUserData();
        } else {
          const demo = await api.demoLogin();
          setStoredToken(demo.token);
          setUser(demo.user);
          await hydrateUserData();
        }
      } catch {
        setStoredToken(null);
        try {
          const demo = await api.demoLogin();
          setStoredToken(demo.token);
          setUser(demo.user);
          await hydrateUserData();
        } catch {
          setAuthModalMode('auth');
        }
      } finally {
        setBooting(false);
      }
    };
    void init();
  }, [hydrateUserData]);

  // G3: Live Order Tracking SSE connection
  useEffect(() => {
    const token = getStoredToken();
    if (!user || !token) return;
    const es = new EventSource(`/api/events/stream?token=${encodeURIComponent(token)}`);
    es.addEventListener('order_update', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as Order;
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === updated.id);
          if (exists) return prev.map((o) => (o.id === updated.id ? updated : o));
          return [updated, ...prev];
        });
        setMessages((prev) =>
          prev.map((m) =>
            m.metadata?.order?.id === updated.id
              ? { ...m, metadata: { ...m.metadata, order: updated } }
              : m
          )
        );
      } catch {
        // ignore
      }
    });
    return () => es.close();
  }, [user]);

  const handleAuthenticated = async (u: User) => {
    setUser(u);
    setAuthModalMode(null);
    setPreview(null);
    await hydrateUserData();
    showToast(`Signed in as ${u.name}`);
  };

  const handleProfileUpdated = async (u: User) => {
    setUser(u);
    const [cartRes, prefsRes] = await Promise.all([api.cart(), api.preferences()]);
    setCart(cartRes.cart);
    setPreferences(prefsRes);
    showToast(`Profile updated: ${u.diet.toUpperCase()} · ${u.city}`);
  };

  const handleLogout = async () => {
    await api.logout().catch(() => {});
    setStoredToken(null);
    setUser(null);
    setCart(null);
    setOrders([]);
    setMessages([]);
    setAuthModalMode('auth');
  };

  const handleSendMessage = async (text: string) => {
    if (!user || isSending) return;
    setTab('genie');
    const tempUserMsg: ChatMessage = {
      id: `tmp_u_${Date.now()}`,
      role: 'user',
      content: text,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    setIsSending(true);
    setStreamingText('');
    setLiveTools([]);

    await streamGenieChat(text, {
      onToolStart: () => {},
      onToolEnd: (trace) => setLiveTools((prev) => [...prev, trace]),
      onToken: (chunk) => setStreamingText((prev) => prev + chunk),
      onCartUpdate: (c) => setCart(c),
      onPreview: (p) => setPreview(p),
      onOrderUpdate: (o) => {
        setOrders((prev) => {
          const exists = prev.some((x) => x.id === o.id);
          return exists ? prev.map((x) => (x.id === o.id ? o : x)) : [o, ...prev];
        });
        setPreview(null);
      },
      onDone: (finalMsg) => {
        setMessages((prev) => [...prev, finalMsg]);
        setStreamingText('');
        setLiveTools([]);
        setIsSending(false);
        void api.preferences().then(setPreferences).catch(() => {});
      },
      onError: (errMsg) => {
        setStreamingText('');
        setLiveTools([]);
        setIsSending(false);
        showToast(errMsg, 'err');
      },
    });
  };

  const handleAddDish = async (dishId: string, label?: string) => {
    try {
      const res = await api.addToCart(dishId, 1, false);
      setCart(res.cart);
      setPreview(null);
      showToast(`Added ${label ? `from ${label}` : dishId} to cart`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not add dish';
      if (msg.includes('replace_cart')) {
        if (window.confirm('Your cart has items from another restaurant. Replace it with this dish?')) {
          const res = await api.addToCart(dishId, 1, true);
          setCart(res.cart);
          setPreview(null);
          showToast('Cart replaced with new dish');
        }
      } else {
        showToast(msg, 'err');
      }
    }
  };

  const handleUpdateQty = async (dishId: string, qty: number) => {
    try {
      const res = await api.updateCartQty(dishId, qty);
      setCart(res.cart);
      setPreview(null);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Update failed', 'err');
    }
  };

  const handleRemoveItem = async (dishId: string) => {
    const res = await api.removeCartItem(dishId);
    setCart(res.cart);
    setPreview(null);
  };

  const handleClearCart = async () => {
    const res = await api.clearCart();
    setCart(res.cart);
    setPreview(null);
    showToast('Cart cleared');
  };

  const handleRequestPreview = async () => {
    try {
      const prev = await api.previewOrder();
      setPreview(prev);
      setCart(prev.cart);
      showToast(`Preview ready (${prev.confirmation_id})`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Preview failed', 'err');
    }
  };

  const handleConfirmOrder = async (confirmationId: string, confirmHighValue: boolean) => {
    try {
      const res = await api.placeOrder(confirmationId, confirmHighValue);
      setOrders((prev) => [res.order, ...prev]);
      setPreview(null);
      const cartRes = await api.cart();
      setCart(cartRes.cart);
      setTab('orders');
      setMobileCartOpen(false);
      showToast(`Order ${res.order.id} placed!`);
      void api.preferences().then(setPreferences).catch(() => {});
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Order failed', 'err');
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      const res = await api.cancelOrder(orderId, 'Cancelled from dashboard');
      setOrders((prev) => prev.map((o) => (o.id === res.order.id ? res.order : o)));
      showToast(`Order ${orderId} cancelled`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Cancel failed', 'err');
    }
  };

  const handleAdvanceOrder = async (orderId: string) => {
    try {
      const res = await api.advanceOrder(orderId);
      if (res.order) setOrders((prev) => prev.map((o) => (o.id === res.order.id ? res.order : o)));
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Advance failed', 'err');
    }
  };

  const handleReorder = async (order: Order) => {
    try {
      await api.clearCart();
      for (const item of order.items) {
        await api.addToCart(item.dish_id, item.quantity, true);
      }
      const cartRes = await api.cart();
      setCart(cartRes.cart);
      setPreview(null);
      setTab('genie');
      showToast(`Loaded ${order.restaurant_name} items into your cart`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not reorder', 'err');
    }
  };

  const activeOrder = orders.find((o) =>
    ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'].includes(o.status)
  ) ?? null;

  if (booting) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#FAF7F2]">
        <div className="text-center space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#E84C1E] text-white shadow-lg">
            <Sparkles className="h-7 w-7 animate-pulse" />
          </div>
          <div className="text-lg font-extrabold tracking-tight text-[#1A1410]">Twiggy Genie</div>
          <div className="text-xs font-medium text-[#5C5148]">Connecting to MCP Server...</div>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: Tab; label: string; icon: React.ReactNode }> = [
    { id: 'genie', label: 'Genie', icon: <Sparkles className="h-4 w-4" /> },
    { id: 'explore', label: 'Explore', icon: <Compass className="h-4 w-4" /> },
    { id: 'orders', label: 'Orders', icon: <Package className="h-4 w-4" /> },
    { id: 'group', label: 'Group', icon: <Users className="h-4 w-4" /> },
    { id: 'mcp', label: 'MCP & Safety', icon: <Terminal className="h-4 w-4" /> },
  ];

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#FAF7F2]">
      {/* Sticky Top Header */}
      <header className="shrink-0 border-b border-[#E6DDD2] bg-white/95 backdrop-blur-xs z-30">
        <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <button onClick={() => setTab('genie')} className="flex items-center gap-2.5 cursor-pointer">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E84C1E] text-white shadow-sm">
                <Sparkles className="h-5 w-5" />
              </div>
              <div className="text-left leading-none">
                <div className="text-base font-extrabold tracking-tight text-[#1A1410]">
                  Twiggy <span className="font-serif-accent italic font-normal text-[#E84C1E]">Genie</span>
                </div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#8C7F73]">
                  AI + MCP Food Platform
                </div>
              </div>
            </button>

            {user && (
              <div className="hidden xl:flex items-center gap-1 rounded-full border border-[#E6DDD2] bg-[#FAF7F2] px-3 py-1 text-xs font-semibold text-[#5C5148]">
                <MapPin className="h-3.5 w-3.5 text-[#E84C1E]" />
                {user.city}
              </div>
            )}
          </div>

          {/* Center Tabs */}
          <nav className="hidden md:flex items-center gap-1 rounded-2xl bg-[#F3EDE4] p-1">
            {navItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  tab === item.id
                    ? 'bg-white text-[#1A1410] shadow-xs'
                    : 'text-[#5C5148] hover:text-[#1A1410]'
                }`}
              >
                {item.icon}
                {item.label}
                {item.id === 'orders' && activeOrder && (
                  <span className="h-2 w-2 rounded-full bg-[#E84C1E] animate-pulse" />
                )}
              </button>
            ))}
          </nav>

          {/* Right Profile & Mobile Cart */}
          <div className="flex items-center gap-2">
            {user && (
              <button
                onClick={() => setAuthModalMode('profile')}
                className="flex items-center gap-2 rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3 py-1.5 text-xs font-bold text-[#1A1410] hover:border-[#157A4C] transition cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#157A4C]" />
                <span className="uppercase">{user.diet}</span>
                {user.allergens.length > 0 && (
                  <span className="hidden sm:inline rounded-full bg-[#FDECEC] px-1.5 py-0.5 text-[10px] text-[#C62828]">
                    -{user.allergens.length}
                  </span>
                )}
                <span className="hidden sm:inline font-mono-code text-[#5C5148]">₹{user.budget}</span>
              </button>
            )}

            <button
              onClick={() => setAuthModalMode(user ? 'profile' : 'auth')}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6DDD2] bg-white text-[#1A1410] hover:bg-[#F3EDE4] transition cursor-pointer sm:hidden"
              aria-label="Profile"
            >
              <UserIcon className="h-4 w-4" />
            </button>

            <button
              onClick={() => setMobileCartOpen(true)}
              className="relative flex h-9 items-center gap-1.5 rounded-xl bg-[#E84C1E] px-3 text-xs font-bold text-white lg:hidden cursor-pointer"
            >
              <ShoppingBag className="h-4 w-4" />
              <span className="font-mono-code">{cart?.item_count ?? 0}</span>
            </button>
          </div>
        </div>

        {/* Mobile Tab Strip */}
        <div className="flex md:hidden gap-1 overflow-x-auto border-t border-[#EFE8DF] px-3 py-1.5 bg-[#FAF7F2]">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                tab === item.id ? 'bg-white text-[#1A1410] shadow-xs' : 'text-[#5C5148]'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <main className="flex-1 min-w-0 h-full overflow-hidden">
          {user && tab === 'genie' && (
            <GenieChat
              user={user}
              messages={messages}
              streamingText={streamingText}
              liveTools={liveTools}
              isSending={isSending}
              preferences={preferences}
              onSendMessage={handleSendMessage}
              onClearChat={async () => {
                await api.clearChat();
                setMessages([]);
                setPreview(null);
              }}
              onQuickAddDish={(id) => handleAddDish(id)}
              onOpenOrdersTab={() => setTab('orders')}
            />
          )}

          {user && tab === 'explore' && (
            <ExploreView
              user={user}
              onAddDish={(dishId, restName) => handleAddDish(dishId, restName)}
              onStartGroupOrder={(restId) => {
                setGroupInitRest(restId);
                setTab('group');
              }}
            />
          )}

          {user && tab === 'orders' && (
            <OrdersView
              orders={orders}
              onCancel={handleCancelOrder}
              onAdvance={handleAdvanceOrder}
              onReorder={handleReorder}
            />
          )}

          {user && tab === 'group' && (
            <GroupOrderView
              user={user}
              initialRestaurantId={groupInitRest}
              initialCode={groupInitCode}
              onImportedToCart={async (msg) => {
                const res = await api.cart();
                setCart(res.cart);
                setTab('genie');
                showToast(msg);
              }}
            />
          )}

          {tab === 'mcp' && <McpStudioView />}
        </main>

        {/* Right Live Cart Panel (Desktop) */}
        <div className="hidden lg:block w-[340px] xl:w-[370px] shrink-0 h-full">
          <CartPanel
            user={user}
            cart={cart}
            activeOrder={activeOrder}
            preview={preview}
            onUpdateQty={handleUpdateQty}
            onRemoveItem={handleRemoveItem}
            onClearCart={handleClearCart}
            onRequestPreview={handleRequestPreview}
            onConfirmOrder={handleConfirmOrder}
            onOpenOrdersTab={() => setTab('orders')}
          />
        </div>
      </div>

      {/* Mobile Cart Drawer */}
      {mobileCartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#1A1410]/40 backdrop-blur-xs lg:hidden">
          <div className="h-full w-full max-w-sm shadow-2xl">
            <CartPanel
              user={user}
              cart={cart}
              activeOrder={activeOrder}
              preview={preview}
              onUpdateQty={handleUpdateQty}
              onRemoveItem={handleRemoveItem}
              onClearCart={handleClearCart}
              onRequestPreview={handleRequestPreview}
              onConfirmOrder={handleConfirmOrder}
              onOpenOrdersTab={() => {
                setMobileCartOpen(false);
                setTab('orders');
              }}
              onCloseMobile={() => setMobileCartOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Auth / Profile Modal */}
      {authModalMode && (
        <AuthModal
          mode={authModalMode}
          user={user}
          onClose={() => setAuthModalMode(null)}
          onAuthenticated={handleAuthenticated}
          onProfileUpdated={handleProfileUpdated}
          onLogout={handleLogout}
        />
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 animate-fade-up">
          <div
            className={`rounded-2xl px-4 py-2.5 text-xs font-bold shadow-lg border ${
              toast.kind === 'err'
                ? 'border-[#F7BABA] bg-[#C62828] text-white'
                : 'border-[#157A4C] bg-[#1A1410] text-white'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
