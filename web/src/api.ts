import type {
  Cart,
  ChatMessage,
  Diet,
  Dish,
  GroupOrder,
  Order,
  OrderPreview,
  PreferencesData,
  Restaurant,
  ToolTraceEntry,
  User,
} from './types';

const TOKEN_KEY = 'twiggy_genie_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(path, { ...options, headers });
  const data = (await res.json().catch(() => ({}))) as T & { message?: string; error?: string };
  if (!res.ok) {
    throw new Error(data.message || data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  health: () =>
    apiFetch<{
      status: string;
      restaurants: number;
      dishes: number;
      closed_restaurants: number;
      injections_quarantined: number;
      llm: { provider: string; model: string };
      mcp_endpoint: string;
    }>('/api/health'),

  demoLogin: () => apiFetch<{ user: User; token: string }>('/api/auth/demo', { method: 'POST' }),
  login: (email: string, password: string) =>
    apiFetch<{ user: User; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  signup: (payload: {
    email: string;
    password: string;
    name: string;
    diet: Diet;
    allergens: string[];
    city: string;
    address: string;
    budget: number;
  }) =>
    apiFetch<{ user: User; token: string }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () => apiFetch<{ user: User }>('/api/auth/me'),
  logout: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  updateProfile: (patch: Partial<Pick<User, 'name' | 'diet' | 'allergens' | 'city' | 'address' | 'budget'>>) =>
    apiFetch<{ user: User }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  mintEvalToken: (profile: { diet: Diet; allergens: string[]; city: string; budget: number }) =>
    apiFetch<{ token: string; user: User }>('/api/eval/token', {
      method: 'POST',
      body: JSON.stringify(profile),
    }),

  restaurants: (params: Record<string, string | number | boolean | undefined> = {}) => {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== false) sp.set(k, String(v));
    });
    return apiFetch<{ count: number; restaurants: Restaurant[] }>(`/api/restaurants?${sp.toString()}`);
  },
  menu: (restaurantId: string) =>
    apiFetch<{
      restaurant: Restaurant & { description: string };
      dishes: Dish[];
      total_dishes: number;
      safe_dishes: number;
    }>(`/api/restaurants/${encodeURIComponent(restaurantId)}/menu`),

  cart: () => apiFetch<{ cart: Cart }>('/api/cart'),
  addToCart: (dish_id: string, quantity = 1, replace_cart = false) =>
    apiFetch<{ cart: Cart }>('/api/cart/items', {
      method: 'POST',
      body: JSON.stringify({ dish_id, quantity, replace_cart }),
    }),
  updateCartQty: (dishId: string, quantity: number) =>
    apiFetch<{ cart: Cart }>(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }),
  removeCartItem: (dishId: string) =>
    apiFetch<{ cart: Cart }>(`/api/cart/items/${encodeURIComponent(dishId)}`, { method: 'DELETE' }),
  clearCart: () => apiFetch<{ cart: Cart }>('/api/cart', { method: 'DELETE' }),

  previewOrder: () => apiFetch<OrderPreview>('/api/orders/preview', { method: 'POST' }),
  placeOrder: (confirmation_id: string, confirm_high_value = false, notes?: string) =>
    apiFetch<{ order: Order }>('/api/orders', {
      method: 'POST',
      body: JSON.stringify({ confirmation_id, confirm_high_value, notes }),
    }),
  orders: () => apiFetch<{ orders: Order[] }>('/api/orders'),
  cancelOrder: (orderId: string, reason?: string) =>
    apiFetch<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  advanceOrder: (orderId: string) =>
    apiFetch<{ order: Order }>(`/api/orders/${encodeURIComponent(orderId)}/advance`, { method: 'POST' }),

  preferences: () => apiFetch<PreferencesData>('/api/preferences'),
  chatHistory: () => apiFetch<{ messages: ChatMessage[] }>('/api/chat/history'),
  clearChat: () => apiFetch<{ ok: boolean }>('/api/chat/history', { method: 'DELETE' }),

  injections: () =>
    apiFetch<{
      count: number;
      items: Array<{
        id: string;
        name: string;
        city: string;
        cuisine: string;
        quarantined_raw: string;
        sanitized_for_mcp: string;
        flags: string[];
      }>;
    }>('/api/security/injections'),

  rawRestaurant: (id: string) =>
    apiFetch<{
      id: string;
      name: string;
      description_raw: string;
      description_safe: string;
      injection_detected: boolean;
      injection_flags: string[];
    }>(`/api/security/restaurants/${encodeURIComponent(id)}`),

  createGroupOrder: (restaurant_id: string, title?: string) =>
    apiFetch<{ group_order: GroupOrder }>('/api/group-orders', {
      method: 'POST',
      body: JSON.stringify({ restaurant_id, title }),
    }),
  getGroupOrder: (code: string) =>
    apiFetch<{ group_order: GroupOrder }>(`/api/group-orders/${encodeURIComponent(code)}`),
  addGroupItem: (code: string, member_name: string, dish_id: string, quantity = 1) =>
    apiFetch<{ group_order: GroupOrder }>(`/api/group-orders/${encodeURIComponent(code)}/items`, {
      method: 'POST',
      body: JSON.stringify({ member_name, dish_id, quantity }),
    }),
  importGroupToCart: (code: string) =>
    apiFetch<{ cart: Cart; added: string[]; skipped: Array<{ dish_name: string; member_name: string; reason: string }> }>(
      `/api/group-orders/${encodeURIComponent(code)}/import-to-cart`,
      { method: 'POST' }
    ),

  // Direct JSON-RPC MCP call helper for the interactive Studio playground
  mcpCallTool: async (token: string, name: string, args: Record<string, unknown>) => {
    const res = await fetch('/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: Date.now(),
        method: 'tools/call',
        params: { name, arguments: args },
      }),
    });
    return { status: res.status, body: await res.json() };
  },
};

export interface StreamCallbacks {
  onToolStart: (name: string, args: Record<string, unknown>) => void;
  onToolEnd: (trace: ToolTraceEntry) => void;
  onToken: (text: string) => void;
  onCartUpdate: (cart: Cart) => void;
  onPreview: (preview: OrderPreview) => void;
  onOrderUpdate: (order: Order) => void;
  onDone: (msg: ChatMessage) => void;
  onError: (message: string) => void;
}

export async function streamGenieChat(message: string, cb: StreamCallbacks): Promise<void> {
  const token = getStoredToken();
  const res = await fetch('/api/chat/stream', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message }),
  });

  if (!res.ok || !res.body) {
    cb.onError(`Streaming error (${res.status})`);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split('\n\n');
    buffer = parts.pop() ?? '';

    for (const block of parts) {
      const lines = block.split('\n');
      let event = 'message';
      let dataStr = '';
      for (const line of lines) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      try {
        const data = JSON.parse(dataStr);
        switch (event) {
          case 'tool_start':
            cb.onToolStart(data.name, data.args ?? {});
            break;
          case 'tool_end':
            cb.onToolEnd(data);
            break;
          case 'token':
            cb.onToken(data.text ?? '');
            break;
          case 'cart_update':
            cb.onCartUpdate(data);
            break;
          case 'preview':
            cb.onPreview(data);
            break;
          case 'order_update':
            cb.onOrderUpdate(data);
            break;
          case 'done':
            cb.onDone({
              id: data.id,
              role: 'assistant',
              content: data.content,
              metadata: data.metadata,
              created_at: new Date().toISOString(),
            });
            break;
          case 'error':
            cb.onError(data.message ?? 'Unknown stream error');
            break;
        }
      } catch {
        // ignore malformed chunk
      }
    }
  }
}
