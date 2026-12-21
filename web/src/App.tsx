import React, { useCallback, useEffect, useState } from 'react';
import { MapPin, ShoppingBag, User as UserIcon, UtensilsCrossed } from 'lucide-react';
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
    setTimeout(() => setToast(null), 3200);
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

  useEffect(() => {
    const token = getStoredToken();
    if (!user || !token) return;
    const es = new EventSource(`/api/events/stream?token=${encodeURIComponent(token)}`);
    es.addEventListener('order_update', (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as Order;
        setOrders((prev) => {
          const exists = prev.some((o) => o.id === updated.id);
          return exists ? prev.map((o) => (o.id === updated.id ? updated : o)) : [updated, ...prev];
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
    showToast(`Welcome, ${u.name.split(' ')[0]}`);
  };

  const handleProfileUpdated = async (u: User) => {
    setUser(u);
    const [cartRes, prefsRes] = await Promise.all([api.cart(), api.preferences()]);
    setCart(cartRes.cart);
    setPreferences(prefsRes);
    showToast('Preferences saved');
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
      showToast(label ? `Added from ${label}` : 'Added to bag');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not add dish';
      if (msg.includes('replace_cart')) {
        if (window.confirm('Your bag has items from another restaurant. Start a new bag?')) {
          const res = await api.addToCart(dishId, 1, true);
          setCart(res.cart);
          setPreview(null);
          showToast('Started new bag');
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
    showToast('Bag cleared');
  };

  const handleRequestPreview = async () => {
    try {
      const prev = await api.previewOrder();
      setPreview(prev);
      setCart(prev.cart);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not review order', 'err');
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
      showToast(`Order placed · ${res.order.id}`);
      void api.preferences().then(setPreferences).catch(() => {});
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Order failed', 'err');
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      const res = await api.cancelOrder(orderId, 'Cancelled by user');
      setOrders((prev) => prev.map((o) => (o.id === res.order.id ? res.order : o)));
      showToast('Order cancelled');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Cancel failed', 'err');
    }
  };

  const handleAdvanceOrder = async (orderId: string) => {
    try {
      const res = await api.advanceOrder(orderId);
      if (res.order) setOrders((prev) => prev.map((o) => (o.id === res.order.id ? res.order : o)));
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Update failed', 'err');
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
      showToast(`Added ${order.restaurant_name} to bag`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not reorder', 'err');
    }
  };

  const activeOrder =
    orders.find((o) => ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY'].includes(o.status)) ?? null;

  if (booting) {
    return (
      <div className="flex h-screen items-center justify-center bg-white">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-[#525252]">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FC4C02] text-white">
            <UtensilsCrossed className="h-4 w-4" />
          </div>
          Loading Twiggy...
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: Tab; label: string }> = [
    { id: 'genie', label: 'Genie' },
    { id: 'explore', label: 'Restaurants' },
    { id: 'orders', label: 'Orders' },
    { id: 'group', label: 'Group' },
    { id: 'mcp', label: 'Developers' },
  ];

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-white">
      {/* Crisp Minimal Header */}
      <header className="shrink-0 border-b border-[#EAEAEA] bg-white z-30">
        <div className="flex h-14 items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <button onClick={() => setTab('genie')} className="flex items-center gap-2 cursor-pointer">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FC4C02] text-white">
                <UtensilsCrossed className="h-4 w-4" />
              </div>
              <span className="text-base font-extrabold tracking-tight text-[#171717]">twiggy</span>
            </button>

            <nav className="hidden md:flex items-center gap-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setTab(item.id)}
                  className={`relative px-3 py-1.5 text-[13px] font-medium rounded-lg transition cursor-pointer ${
                    tab === item.id
                      ? 'text-[#171717] bg-[#F5F5F5] font-semibold'
                      : 'text-[#737373] hover:text-[#171717]'
                  }`}
                >
                  {item.label}
                  {item.id === 'orders' && activeOrder && (
                    <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[#FC4C02] align-middle" />
                  )}
                </button>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {user && (
              <button
                onClick={() => setAuthModalMode('profile')}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#E5E5E5] px-2.5 py-1.5 text-xs font-medium text-[#404040] hover:bg-[#F5F5F5] transition cursor-pointer"
              >
                <MapPin className="h-3.5 w-3.5 text-[#FC4C02]" />
                <span>{user.city}</span>
                <span className="text-[#D4D4D4]">·</span>
                <span className="capitalize">{user.diet}</span>
              </button>
            )}

            <button
              onClick={() => setAuthModalMode(user ? 'profile' : 'auth')}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E5E5] text-[#404040] hover:bg-[#F5F5F5] transition cursor-pointer sm:hidden"
              aria-label="Account"
            >
              <UserIcon className="h-4 w-4" />
            </button>

            <button
              onClick={() => setMobileCartOpen(true)}
              className="flex h-8 items-center gap-1.5 rounded-lg bg-[#FC4C02] px-3 text-xs font-semibold text-white lg:hidden cursor-pointer"
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span className="tabular-nums">{cart?.item_count ?? 0}</span>
            </button>
          </div>
        </div>

        {/* Mobile Nav */}
        <div className="flex md:hidden gap-1 overflow-x-auto border-t border-[#F0F0F0] px-3 py-1.5">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium ${
                tab === item.id ? 'bg-[#F5F5F5] text-[#171717] font-semibold' : 'text-[#737373]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Split */}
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

        <div className="hidden lg:block w-[320px] xl:w-[350px] shrink-0 h-full">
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

      {mobileCartOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 lg:hidden">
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

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 animate-fade-up">
          <div
            className={`rounded-lg px-4 py-2 text-xs font-semibold shadow-lg ${
              toast.kind === 'err' ? 'bg-[#DC2626] text-white' : 'bg-[#171717] text-white'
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
