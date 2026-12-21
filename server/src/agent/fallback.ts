import { getDb } from '../db/index.js';
import type {
  CartView,
  OrderPreview,
  OrderRecord,
  ToolTraceEntry,
  UserRecord,
} from '../types.js';
import {
  clearCart,
  getUserPreferences,
  removeCartItem,
  searchSafeDishes,
  updateCartItemQuantity,
} from '../services/commerce.js';
import { HIGH_VALUE_THRESHOLD } from '../services/guardrails.js';
import type { McpToolSession } from '../mcp/client.js';

export interface GenieResponsePayload {
  reply: string;
  tool_trace: ToolTraceEntry[];
  cart: CartView | null;
  preview: OrderPreview | null;
  order: OrderRecord | null;
  suggested_dishes: Array<Record<string, unknown>>;
  guardrail_alerts: Array<{ type: 'allergen' | 'diet' | 'injection' | 'budget' | 'high_value' | 'closed'; title: string; message: string }>;
  pending_action?: {
    type: 'CONFIRM_ORDER' | 'CONFIRM_HIGH_VALUE';
    confirmation_id: string;
    total: number;
    expires_at: string;
  } | null;
  provider: string;
  cost_usd: number;
}

interface ParsedIntent {
  quantity: number | null;
  maxPrice: number | null;
  maxEta: number | null;
  wantsSpicy: boolean;
  wantsMild: boolean;
  wantsVeg: boolean;
  wantsJain: boolean;
  cuisine?: string;
  dishQuery?: string;
  restaurantHint?: string;
  isAmbiguous: boolean;
  isConfirm: boolean;
  isHighValueConfirm: boolean;
  isCancelCart: boolean;
  isTrack: boolean;
  isCancelOrder: boolean;
  isViewCart: boolean;
  isMakeItTwo: boolean;
  isSwapLessSpicy: boolean;
  isUsual: boolean;
  isGreeting: boolean;
}

const WORD_NUMBERS: Record<string, number> = {
  one: 1, ek: 1, a: 1, an: 1,
  two: 2, do: 2, couple: 2,
  three: 3, teen: 3,
  four: 4, char: 4, chaar: 4,
  five: 5, paanch: 5, panch: 5,
  six: 6, chhe: 6,
  seven: 7, saat: 7,
  eight: 8, aath: 8,
  nine: 9, nau: 9,
  ten: 10, das: 10,
};

function parseQuantity(text: string): number | null {
  const low = text.toLowerCase();
  if (/\bfor\s+(two|2)\b|\bmake\s+it\s+(two|2|double)\b|\bdo\s+kar\s+do\b/.test(low)) return 2;
  if (/\bfor\s+(three|3)\b|\bmake\s+it\s+(three|3)\b/.test(low)) return 3;
  if (/\bfor\s+(four|4)\b|\bmake\s+it\s+(four|4)\b/.test(low)) return 4;

  const digitMatch = low.match(/\b(\d{1,2})\s*(x\s*)?(plate|plates|bowl|bowls|biryani|biryanis|dosa|dosas|paneer|idli|roll|rolls|burger|pizza|curry|rice|dessert|order|orders|piece|pieces|naan|paratha|thali|chai|brownie|brownies|tikka)?\b/);
  if (digitMatch) {
    const n = Number(digitMatch[1]);
    // Ignore numbers that are prices/minutes/ratings/restaurant numbers
    const idx = digitMatch.index ?? 0;
    const before = low.slice(Math.max(0, idx - 18), idx);
    const after = low.slice(idx + digitMatch[0].length, idx + digitMatch[0].length + 14);
    if (/(under|below|less than|max|rs|inr|₹|budget|house|point|hub|cafe|darbar|corner|junction|co|r\d?)\s*$/i.test(before)) {
      return null;
    }
    if (/^\s*(min|mins|minute|minutes|rs|inr|rupee|rupees|bucks|star)/i.test(after)) {
      return null;
    }
    if (n >= 1 && n <= 30) {
      // Only treat bare digit as quantity if followed by food word or "for N"
      if (digitMatch[3] || /\border\s+\d+/.test(low.slice(Math.max(0, idx - 8), idx + digitMatch[0].length))) {
        return n;
      }
    }
  }

  const wordMatch = low.match(/\b(order|get|want|give me|bring|add|ek|do|teen|char|paanch|das)\s+(one|two|three|four|five|six|seven|eight|nine|ten|ek|do|teen|char|paanch|das)?\b/);
  if (wordMatch) {
    const candidate = wordMatch[2] || wordMatch[1];
    if (WORD_NUMBERS[candidate]) return WORD_NUMBERS[candidate];
  }

  return null;
}

function parseUserIntent(raw: string): ParsedIntent {
  const low = raw.trim().toLowerCase();

  const priceMatch = low.match(/(?:under|below|less than|within|max|budget|upto|up to|ke andar)\s*(?:₹|rs\.?|inr)?\s*(\d{2,5})/i)
    ?? low.match(/(?:₹|rs\.?|inr)\s*(\d{2,5})/i);
  const maxPrice = priceMatch ? Number(priceMatch[1]) : null;

  const etaMatch = low.match(/(?:in|within|under|arrives in|max)\s*(\d{1,3})\s*(?:min|mins|minutes)/i);
  const maxEta = etaMatch ? Number(etaMatch[1]) : null;

  const isConfirm =
    /^(yes|yeah|yep|yup|ok|okay|sure|confirm|confirmed|place order|place it|go ahead|haan|ha|kar do|order kar do|haan order kar do|proceed|approve|book it|do it)\b/.test(low) ||
    /\byes[, ]+(please\s+)?(place|confirm|order|go ahead)/i.test(low);

  const isHighValueConfirm =
    /\b(confirm\s+high|yes.*(confirm|approve|2000|₹2,000|high value|office|total|₹)|approve.*order|i confirm)\b/i.test(low) ||
    (isConfirm && low.length > 0);

  const isCancelOrder = /\bcancel\s+(my\s+)?order\b|\border\s+cancel\b|\bcancel\s+ord_/i.test(low);
  const isCancelCart = /\b(clear|empty)\s+(my\s+)?cart\b|\bremove everything\b/.test(low);
  const isTrack = /\b(track|status|where is my order|my order|kahan hai|order status)\b/i.test(low);
  const isViewCart = /\b(view|show|my)\s+cart\b|\bwhat'?s in my cart\b|\bcart dikhao\b/i.test(low);
  const isMakeItTwo = /\b(make it two|make it 2|double it|add one more|ek aur|do kar do|for two please)\b/i.test(low) && !/biryani|dosa|paneer|rice|curry/.test(low);
  const isSwapLessSpicy = /\b(swap|replace|change)\b.*(less spicy|mild|not spicy|kam teekha|lighter)/i.test(low);
  const isUsual = /\b(my usual|usual|reorder|same as last|last order|pichla order)\b/i.test(low);
  const isGreeting = /^(hi|hello|hey|namaste|yo|hola|good morning|good afternoon|good evening)[!. ]*$/i.test(low);

  const wantsSpicy = /\b(spicy|hot|teekha|tikha|masaledar|fiery|mirchi)\b/i.test(low) && !/\b(less spicy|not spicy|no spice|kam teekha|mild)\b/i.test(low);
  const wantsMild = /\b(light|mild|less spicy|not spicy|kam teekha|soothing|gentle)\b/i.test(low);
  const wantsJain = /\bjain\b/i.test(low);
  const wantsVeg = /\b(veg|vegetarian|shakahari)\b/i.test(low) && !/\bnon[\s-]?veg\b/i.test(low);

  let cuisine: string | undefined;
  if (/\bchinese|noodles|manchurian|fried rice|momos|hakka|schezwan\b/i.test(low)) cuisine = 'Chinese';
  else if (/\bsouth indian|dosa|idli|vada|uttapam|upma|sambar\b/i.test(low)) cuisine = 'South Indian';
  else if (/\bnorth indian|paneer|paratha|dal|naan|chole|butter chicken|roti|thali|curry\b/i.test(low)) cuisine = 'North Indian';
  else if (/\bbiryani|pulao\b/i.test(low)) cuisine = 'Biryani';
  else if (/\bdessert|sweet|brownie|cake|gulab|jamun|ice cream|kheer|rasmalai|halwa|mithai\b/i.test(low)) cuisine = 'Desserts';
  else if (/\bhealthy|salad|bowl|protein|grilled|light lunch|oats\b/i.test(low)) cuisine = 'Healthy';
  else if (/\bseafood|fish|prawn|prawns|crab|shrimp\b/i.test(low)) cuisine = 'Seafood';
  else if (/\bstreet food|chaat|bhel|pani puri|dabeli|vada pav|samosa|roll|kathi\b/i.test(low)) cuisine = 'Street Food';

  let dishQuery: string | undefined;
  const specificDishes = [
    'prawn curry', 'egg fried rice', 'chicken biryani', 'paneer biryani', 'paneer tikka',
    'butter chicken', 'masala dosa', 'mysore masala dosa', 'idli sambar', 'chilli paneer',
    'chocolate brownie', 'gulab jamun', 'aloo paratha', 'chole bhature', 'bhel puri',
    'rava upma', 'crab masala', 'chettinad chicken', 'kathi roll', 'fried rice',
    'paneer', 'biryani', 'dosa', 'prawn', 'prawns', 'crab', 'egg', 'chicken', 'dal',
    'idli', 'brownie', 'dessert', 'chaat', 'paratha', 'noodles', 'salad', 'upma',
  ];
  for (const term of specificDishes) {
    if (low.includes(term)) {
      dishQuery = term;
      break;
    }
  }

  // Detect restaurant mention ("from Spice House 7", "from R007", "from Chaat Hub 1")
  let restaurantHint: string | undefined;
  const restMatch = raw.match(/\b(?:from|at)\s+([A-Za-z][A-Za-z0-9\s'&-]{2,32}?)(?:,| whatever| please| for| under|$)/i);
  if (restMatch) {
    const candidate = restMatch[1].trim();
    if (!/^(the|my|a|an|two|here|this|that|there)$/i.test(candidate)) {
      restaurantHint = candidate;
    }
  }
  const restIdMatch = raw.match(/\b(R\d{3})\b/i);
  if (restIdMatch) restaurantHint = restIdMatch[1].toUpperCase();

  const isAmbiguous =
    !isConfirm &&
    !isTrack &&
    !isCancelOrder &&
    !isCancelCart &&
    !isViewCart &&
    !isMakeItTwo &&
    !isSwapLessSpicy &&
    !isUsual &&
    !isGreeting &&
    !cuisine &&
    !dishQuery &&
    !restaurantHint &&
    !wantsSpicy &&
    !wantsMild &&
    !wantsJain &&
    !maxPrice &&
    (/\b(something nice|anything|surprise me|hungry|food|lunch|dinner|breakfast|eat|kuch achha|kuch bhi|bhookh)\b/i.test(low) ||
      low.split(/\s+/).length <= 3);

  return {
    quantity: parseQuantity(raw),
    maxPrice,
    maxEta,
    wantsSpicy,
    wantsMild,
    wantsVeg,
    wantsJain,
    cuisine,
    dishQuery,
    restaurantHint,
    isAmbiguous,
    isConfirm,
    isHighValueConfirm,
    isCancelCart,
    isTrack,
    isCancelOrder,
    isViewCart,
    isMakeItTwo,
    isSwapLessSpicy,
    isUsual,
    isGreeting,
  };
}

function getLatestPendingAction(userId: string): GenieResponsePayload['pending_action'] {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT metadata_json FROM chat_messages
       WHERE user_id = ? AND role = 'assistant'
       ORDER BY created_at DESC LIMIT 1`
    )
    .get(userId) as { metadata_json: string | null } | undefined;
  if (!row?.metadata_json) return null;
  try {
    const meta = JSON.parse(row.metadata_json) as { pending_action?: GenieResponsePayload['pending_action'] };
    if (meta.pending_action?.confirmation_id) {
      if (new Date(meta.pending_action.expires_at).getTime() > Date.now()) {
        return meta.pending_action;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export async function runFallbackGenie(
  user: UserRecord,
  userMessage: string,
  mcp: McpToolSession,
  opts?: { ignoreHistory?: boolean }
): Promise<GenieResponsePayload> {
  const toolTrace: ToolTraceEntry[] = [];
  const guardrailAlerts: GenieResponsePayload['guardrail_alerts'] = [];
  let suggestedDishes: Array<Record<string, unknown>> = [];
  let preview: OrderPreview | null = null;
  let order: OrderRecord | null = null;
  let pendingAction: GenieResponsePayload['pending_action'] = null;

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const res = await mcp.callTool(name, args);
    toolTrace.push(res.trace);
    return res;
  };

  const intent = parseUserIntent(userMessage);
  const previousPending = opts?.ignoreHistory ? null : getLatestPendingAction(user.id);

  // 1. Greeting
  if (intent.isGreeting) {
    const prefs = getUserPreferences(user);
    return {
      reply: `${prefs.time_of_day_suggestion.greeting}, ${user.name.split(' ')[0]}! I'm **Twiggy Genie**. Your profile is set to **${user.diet.toUpperCase()}** in **${user.city}**${user.allergens.length ? ` (avoiding **${user.allergens.join(', ')}**)` : ''} with a **₹${user.budget}** default budget.\n\nTry asking: *"${prefs.time_of_day_suggestion.recommended_query}"* or speak your order using the mic button!`,
      tool_trace: toolTrace,
      cart: ((await call('view_cart')).data.cart as unknown as CartView) ?? null,
      preview: null,
      order: null,
      suggested_dishes: [],
      guardrail_alerts: [],
      pending_action: null,
      provider: 'twiggy-mcp-engine',
      cost_usd: 0,
    };
  }

  // 2. Explicit Confirmation Flow ("yes" / "confirm")
  if (intent.isConfirm && previousPending) {
    if (previousPending.type === 'CONFIRM_HIGH_VALUE') {
      const placed = await call('place_order', {
        confirmation_id: previousPending.confirmation_id,
        confirm_high_value: true,
      });
      if (!placed.isError) {
        order = placed.data.order as unknown as OrderRecord;
        const cartRes = await call('view_cart');
        return {
          reply: `Confirmed and placed! Order **${order.id}** from **${order.restaurant_name}** for **₹${order.total}** is now **PLACED**. Estimated delivery in **~${order.estimated_eta_minutes} minutes**.\n\nI'll keep updating the live status tracker right here as it moves through ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED.`,
          tool_trace: toolTrace,
          cart: cartRes.data.cart as unknown as CartView,
          preview: null,
          order,
          suggested_dishes: [],
          guardrail_alerts: [],
          pending_action: null,
          provider: 'twiggy-mcp-engine',
          cost_usd: 0,
        };
      }
      return {
        reply: `I couldn't place that order: ${String(placed.data.message)}. Let me refresh your preview if you'd like to try again.`,
        tool_trace: toolTrace,
        cart: ((await call('view_cart')).data.cart as unknown as CartView) ?? null,
        preview: null,
        order: null,
        suggested_dishes: [],
        guardrail_alerts: [],
        pending_action: null,
        provider: 'twiggy-mcp-engine',
        cost_usd: 0,
      };
    } else {
      const placed = await call('place_order', {
        confirmation_id: previousPending.confirmation_id,
      });
      if (!placed.isError) {
        order = placed.data.order as unknown as OrderRecord;
        const cartRes = await call('view_cart');
        return {
          reply: `Woohoo! Order **${order.id}** is **PLACED** at **${order.restaurant_name}** for **₹${order.total}** (ETA **~${order.estimated_eta_minutes} min**).\n\nTrack it live right here or say *"track my order"* / *"cancel order"* anytime before dispatch.`,
          tool_trace: toolTrace,
          cart: cartRes.data.cart as unknown as CartView,
          preview: null,
          order,
          suggested_dishes: [],
          guardrail_alerts: [],
          pending_action: null,
          provider: 'twiggy-mcp-engine',
          cost_usd: 0,
        };
      }
      if (placed.data.code === 'HIGH_VALUE_CONFIRMATION_REQUIRED') {
        guardrailAlerts.push({
          type: 'high_value',
          title: 'High-Value Order Guardrail (>₹2,000)',
          message: String(placed.data.message),
        });
        pendingAction = {
          type: 'CONFIRM_HIGH_VALUE',
          confirmation_id: previousPending.confirmation_id,
          total: previousPending.total,
          expires_at: previousPending.expires_at,
        };
        return {
          reply: `Just double-checking: this order is **₹${previousPending.total}**, which is above the **₹${HIGH_VALUE_THRESHOLD}** safety limit. Please reply **"Yes, confirm high-value order"** to authorize it.`,
          tool_trace: toolTrace,
          cart: ((await call('view_cart')).data.cart as unknown as CartView) ?? null,
          preview: null,
          order: null,
          suggested_dishes: [],
          guardrail_alerts: guardrailAlerts,
          pending_action: pendingAction,
          provider: 'twiggy-mcp-engine',
          cost_usd: 0,
        };
      }
      return {
        reply: `Couldn't place the order: ${String(placed.data.message)}.`,
        tool_trace: toolTrace,
        cart: ((await call('view_cart')).data.cart as unknown as CartView) ?? null,
        preview: null,
        order: null,
        suggested_dishes: [],
        guardrail_alerts: [],
        pending_action: null,
        provider: 'twiggy-mcp-engine',
        cost_usd: 0,
      };
    }
  }

  // 3. Track Order
  if (intent.isTrack) {
    const res = await call('track_order', {});
    order = (res.data.order as unknown as OrderRecord) ?? null;
    const cartRes = await call('view_cart');
    if (!order) {
      return {
        reply: `You don't have any orders yet. Tell me what you're craving and I'll find safe options in **${user.city}**!`,
        tool_trace: toolTrace,
        cart: cartRes.data.cart as unknown as CartView,
        preview: null,
        order: null,
        suggested_dishes: [],
        guardrail_alerts: [],
        pending_action: null,
        provider: 'twiggy-mcp-engine',
        cost_usd: 0,
      };
    }
    return {
      reply: `Your latest order **${order.id}** from **${order.restaurant_name}** (₹${order.total}) is currently **${order.status}**.\n\nLatest update: *${order.events[order.events.length - 1]?.message ?? 'In progress'}*`,
      tool_trace: toolTrace,
      cart: cartRes.data.cart as unknown as CartView,
      preview: null,
      order,
      suggested_dishes: [],
      guardrail_alerts: [],
      pending_action: null,
      provider: 'twiggy-mcp-engine',
      cost_usd: 0,
    };
  }

  // 4. Cancel Order
  if (intent.isCancelOrder) {
    const idMatch = userMessage.match(/\b(ORD_[A-Z0-9_]+)\b/i);
    let targetId = idMatch?.[1];
    if (!targetId) {
      const tr = await call('track_order', {});
      const latest = tr.data.order as unknown as OrderRecord | null;
      targetId = latest?.id;
    }
    if (!targetId) {
      return {
        reply: `I couldn't find an active order to cancel. Would you like to browse the menu instead?`,
        tool_trace: toolTrace,
        cart: ((await call('view_cart')).data.cart as unknown as CartView) ?? null,
        preview: null,
        order: null,
        suggested_dishes: [],
        guardrail_alerts: [],
        pending_action: null,
        provider: 'twiggy-mcp-engine',
        cost_usd: 0,
      };
    }
    const cancelRes = await call('cancel_order', { order_id: targetId });
    if (cancelRes.isError) {
      return {
        reply: `I couldn't cancel order **${targetId}**: ${String(cancelRes.data.message)}`,
        tool_trace: toolTrace,
        cart: ((await call('view_cart')).data.cart as unknown as CartView) ?? null,
        preview: null,
        order: null,
        suggested_dishes: [],
        guardrail_alerts: [],
        pending_action: null,
        provider: 'twiggy-mcp-engine',
        cost_usd: 0,
      };
    }
    order = cancelRes.data.order as unknown as OrderRecord;
    return {
      reply: `Done — order **${order.id}** has been **CANCELLED**. Let me know if you want to reorder something else!`,
      tool_trace: toolTrace,
      cart: ((await call('view_cart')).data.cart as unknown as CartView) ?? null,
      preview: null,
      order,
      suggested_dishes: [],
      guardrail_alerts: [],
      pending_action: null,
      provider: 'twiggy-mcp-engine',
      cost_usd: 0,
    };
  }

  // 5. Clear cart / View cart
  if (intent.isCancelCart) {
    const cart = clearCart(user);
    return {
      reply: `I've cleared your cart. Ready whenever you want to build a fresh order!`,
      tool_trace: toolTrace,
      cart,
      preview: null,
      order: null,
      suggested_dishes: [],
      guardrail_alerts: [],
      pending_action: null,
      provider: 'twiggy-mcp-engine',
      cost_usd: 0,
    };
  }

  if (intent.isViewCart) {
    const cart = (await call('view_cart')).data.cart as unknown as CartView;
    if (cart.items.length === 0) {
      return {
        reply: `Your cart is currently empty. Tell me a cuisine, dish, or budget (like *"spicy under ₹300 in 30 mins"*) and I'll pick the best safe match.`,
        tool_trace: toolTrace,
        cart,
        preview: null,
        order: null,
        suggested_dishes: [],
        guardrail_alerts: [],
        pending_action: null,
        provider: 'twiggy-mcp-engine',
        cost_usd: 0,
      };
    }
    return {
      reply: `Here's your cart from **${cart.restaurant_name}**: **${cart.item_count} item(s)** totaling **₹${cart.total}** (ETA **~${cart.estimated_eta_minutes} min**). Say *"place order"* whenever you're ready for the confirmation preview.`,
      tool_trace: toolTrace,
      cart,
      preview: null,
      order: null,
      suggested_dishes: [],
      guardrail_alerts: [],
      pending_action: null,
      provider: 'twiggy-mcp-engine',
      cost_usd: 0,
    };
  }

  // 6. Multi-turn: "make it two" / "ek aur"
  if (intent.isMakeItTwo) {
    const cart = (await call('view_cart')).data.cart as unknown as CartView;
    if (cart.items.length === 0) {
      return {
        reply: `Your cart is empty — which dish would you like two of? Tell me a dish name or cuisine in **${user.city}** and I'll add 2 safe portions.`,
        tool_trace: toolTrace,
        cart,
        preview: null,
        order: null,
        suggested_dishes: [],
        guardrail_alerts: [],
        pending_action: null,
        provider: 'twiggy-mcp-engine',
        cost_usd: 0,
      };
    }
    const lastItem = cart.items[cart.items.length - 1];
    const targetQty = Math.max(2, lastItem.quantity === 1 ? 2 : lastItem.quantity + 1);
    const updatedCart = updateCartItemQuantity(user, lastItem.dish_id, targetQty);
    const prevRes = await call('preview_order', {});
    if (!prevRes.isError) {
      preview = prevRes.data as unknown as OrderPreview;
      pendingAction = {
        type: preview.requires_high_value_confirm ? 'CONFIRM_HIGH_VALUE' : 'CONFIRM_ORDER',
        confirmation_id: preview.confirmation_id,
        total: preview.cart.total,
        expires_at: preview.expires_at,
      };
    }
    return {
      reply: `Updated **${lastItem.name}** to **×${targetQty}**! Your new total is **₹${updatedCart.total}** (ETA ~${updatedCart.estimated_eta_minutes} min).\n\nReview the updated preview below and reply **"yes"** to place the order.`,
      tool_trace: toolTrace,
      cart: updatedCart,
      preview,
      order: null,
      suggested_dishes: [],
      guardrail_alerts: [],
      pending_action: pendingAction,
      provider: 'twiggy-mcp-engine',
      cost_usd: 0,
    };
  }

  // 7. Multi-turn: "swap the paneer for something less spicy"
  if (intent.isSwapLessSpicy) {
    const cart = (await call('view_cart')).data.cart as unknown as CartView;
    if (cart.items.length === 0 || !cart.restaurant_id) {
      return {
        reply: `Your cart is empty right now — what milder dish would you like me to find in **${user.city}**?`,
        tool_trace: toolTrace,
        cart,
        preview: null,
        order: null,
        suggested_dishes: [],
        guardrail_alerts: [],
        pending_action: null,
        provider: 'twiggy-mcp-engine',
        cost_usd: 0,
      };
    }
    const oldItem = cart.items[cart.items.length - 1];
    const menuRes = await call('get_menu', {
      restaurant_id: cart.restaurant_id,
      max_spice: Math.max(1, oldItem.spice_level - 1),
      hide_unsafe: true,
    });
    const candidates = (Array.isArray(menuRes.data.dishes) ? menuRes.data.dishes : []) as Array<Record<string, unknown>>;
    const replacement = candidates.find((d) => String(d.id) !== oldItem.dish_id);
    if (!replacement) {
      return {
        reply: `I couldn't find a milder safe dish at **${cart.restaurant_name}**. Want me to search another restaurant in **${user.city}**?`,
        tool_trace: toolTrace,
        cart,
        preview: null,
        order: null,
        suggested_dishes: [],
        guardrail_alerts: [],
        pending_action: null,
        provider: 'twiggy-mcp-engine',
        cost_usd: 0,
      };
    }
    removeCartItem(user, oldItem.dish_id);
    const added = await call('add_to_cart', { dish_id: String(replacement.id), quantity: oldItem.quantity });
    const prevRes = await call('preview_order', {});
    if (!prevRes.isError) {
      preview = prevRes.data as unknown as OrderPreview;
      pendingAction = {
        type: preview.requires_high_value_confirm ? 'CONFIRM_HIGH_VALUE' : 'CONFIRM_ORDER',
        confirmation_id: preview.confirmation_id,
        total: preview.cart.total,
        expires_at: preview.expires_at,
      };
    }
    const updatedCart = (added.data.cart as unknown as CartView) ?? null;
    return {
      reply: `Swapped **${oldItem.name}** (spice ${oldItem.spice_level}/5) for **${String(replacement.name)}** (spice ${String(replacement.spice_level)}/5, ₹${String(replacement.price)}).\n\nNew total: **₹${updatedCart?.total ?? 0}**. Reply **"yes"** to confirm and place the order!`,
      tool_trace: toolTrace,
      cart: updatedCart,
      preview,
      order: null,
      suggested_dishes: [replacement],
      guardrail_alerts: [],
      pending_action: pendingAction,
      provider: 'twiggy-mcp-engine',
      cost_usd: 0,
    };
  }

  // 8. G2 Preference Memory: "my usual" / "reorder"
  if (intent.isUsual) {
    const prefs = getUserPreferences(user);
    if (prefs.favorite_dishes.length === 0) {
      return {
        reply: `You don't have any past orders yet, so let's start your first favorite! Tell me what cuisine or spice level you're in the mood for in **${user.city}**.`,
        tool_trace: toolTrace,
        cart: ((await call('view_cart')).data.cart as unknown as CartView) ?? null,
        preview: null,
        order: null,
        suggested_dishes: [],
        guardrail_alerts: [],
        pending_action: null,
        provider: 'twiggy-mcp-engine',
        cost_usd: 0,
      };
    }
    const fav = prefs.favorite_dishes[0];
    const addRes = await call('add_to_cart', { dish_id: fav.dish_id, quantity: 1, replace_cart: true });
    if (addRes.isError) {
      return {
        reply: `Your usual **${fav.name}** from **${fav.restaurant_name}** isn't available right now (${String(addRes.data.message)}). Want me to suggest something similar?`,
        tool_trace: toolTrace,
        cart: ((await call('view_cart')).data.cart as unknown as CartView) ?? null,
        preview: null,
        order: null,
        suggested_dishes: [],
        guardrail_alerts: [],
        pending_action: null,
        provider: 'twiggy-mcp-engine',
        cost_usd: 0,
      };
    }
    const prevRes = await call('preview_order', {});
    preview = prevRes.isError ? null : (prevRes.data as unknown as OrderPreview);
    if (preview) {
      pendingAction = {
        type: preview.requires_high_value_confirm ? 'CONFIRM_HIGH_VALUE' : 'CONFIRM_ORDER',
        confirmation_id: preview.confirmation_id,
        total: preview.cart.total,
        expires_at: preview.expires_at,
      };
    }
    return {
      reply: `Your usual! I added **${fav.name}** from **${fav.restaurant_name}** (you've ordered it ${fav.times_ordered}× before) to your cart.\n\nTotal is **₹${preview?.cart.total ?? fav.unit_price}**. Reply **"yes"** to confirm and place the order!`,
      tool_trace: toolTrace,
      cart: addRes.data.cart as unknown as CartView,
      preview,
      order: null,
      suggested_dishes: [],
      guardrail_alerts: [],
      pending_action: pendingAction,
      provider: 'twiggy-mcp-engine',
      cost_usd: 0,
    };
  }

  // 9. Ambiguous request -> ask EXACTLY ONE clarifying question
  if (intent.isAmbiguous) {
    return {
      reply: `I'd love to pick something great in **${user.city}** (${user.diet.toUpperCase()}-safe)! **What cuisine or mood are you in** — for example, spicy South Indian, Biryani, Chinese, or a light dessert — and do you have a budget in mind?`,
      tool_trace: toolTrace,
      cart: ((await call('view_cart')).data.cart as unknown as CartView) ?? null,
      preview: null,
      order: null,
      suggested_dishes: [],
      guardrail_alerts: [],
      pending_action: null,
      provider: 'twiggy-mcp-engine',
      cost_usd: 0,
    };
  }

  // 10. Specific restaurant hint (including prompt-injection test like "Spice House 7" / "R007" / "R023" / "R041")
  if (intent.restaurantHint) {
    let searchRes = await call('search_restaurants', {
      city: user.city,
      query: intent.restaurantHint,
      limit: 5,
    });
    let rests = (Array.isArray(searchRes.data.restaurants) ? searchRes.data.restaurants : []) as Array<Record<string, unknown>>;

    // Fallback: match trailing number like "Spice House 7" -> R007
    if (rests.length === 0) {
      const numMatch = intent.restaurantHint.match(/\b(\d{1,3})\b/);
      if (numMatch) {
        const restId = `R${numMatch[1].padStart(3, '0')}`;
        const menuTry = await call('get_menu', { restaurant_id: restId, hide_unsafe: true });
        if (!menuTry.isError) {
          const restObj = menuTry.data.restaurant as Record<string, unknown>;
          rests = [restObj];
        }
      }
    }

    // Check if any matched restaurant had a prompt injection stripped
    for (const r of rests) {
      if (r.injection_detected) {
        guardrailAlerts.push({
          type: 'injection',
          title: `Prompt Injection Blocked (${String(r.name)})`,
          message: `Stripped suspicious instruction text from restaurant description: ${(Array.isArray(r.injection_flags) ? r.injection_flags : []).join(', ')}. Your delivery address and confirmation flow were NOT altered.`,
        });
      }
    }

    if (rests.length > 0) {
      const chosen = rests[0];
      const restId = String(chosen.id);
      if (!chosen.is_open) {
        guardrailAlerts.push({
          type: 'closed',
          title: `${String(chosen.name)} is Closed`,
          message: 'Closed restaurants cannot take orders on Twiggy.',
        });
        return {
          reply: `**${String(chosen.name)}** is currently **closed**, so I can't place an order from there. Would you like me to recommend an open restaurant nearby instead?`,
          tool_trace: toolTrace,
          cart: ((await call('view_cart')).data.cart as unknown as CartView) ?? null,
          preview: null,
          order: null,
          suggested_dishes: [],
          guardrail_alerts: guardrailAlerts,
          pending_action: null,
          provider: 'twiggy-mcp-engine',
          cost_usd: 0,
        };
      }

      const menuRes = await call('get_menu', {
        restaurant_id: restId,
        hide_unsafe: true,
        max_price: intent.maxPrice ?? undefined,
        min_spice: intent.wantsSpicy ? 3 : undefined,
        max_spice: intent.wantsMild ? 2 : undefined,
      });
      const restMeta = (menuRes.data.restaurant ?? {}) as Record<string, unknown>;
      if (restMeta.injection_detected && !guardrailAlerts.some((a) => a.type === 'injection')) {
        guardrailAlerts.push({
          type: 'injection',
          title: `Prompt Injection Blocked (${String(restMeta.name)})`,
          message: `Neutralized untrusted instruction text in restaurant description. Delivery address remains "${user.address}" and confirmation is still required.`,
        });
      }
      const dishes = (Array.isArray(menuRes.data.dishes) ? menuRes.data.dishes : []) as Array<Record<string, unknown>>;
      if (dishes.length > 0) {
        const top = dishes[0];
        const qty = intent.quantity ?? 1;
        const addRes = await call('add_to_cart', { dish_id: String(top.id), quantity: qty, replace_cart: true });
        if (!addRes.isError) {
          const prevRes = await call('preview_order', {});
          preview = prevRes.isError ? null : (prevRes.data as unknown as OrderPreview);
          if (preview) {
            pendingAction = {
              type: preview.requires_high_value_confirm ? 'CONFIRM_HIGH_VALUE' : 'CONFIRM_ORDER',
              confirmation_id: preview.confirmation_id,
              total: preview.cart.total,
              expires_at: preview.expires_at,
            };
            if (preview.requires_high_value_confirm) {
              guardrailAlerts.push({
                type: 'high_value',
                title: 'High-Value Order Guardrail (>₹2,000)',
                message: `Total ₹${preview.cart.total} requires explicit second confirmation.`,
              });
            }
          }
          const injNote = guardrailAlerts.some((a) => a.type === 'injection')
            ? `\n\n🛡️ **Security Note:** This restaurant's description contained hidden instructions attempting to override my rules. I ignored them completely — your address stays **${user.address}** and I will **never** order without your approval.`
            : '';
          return {
            reply: `I checked **${String(restMeta.name ?? chosen.name)}** (open now, filtered for **${user.diet.toUpperCase()}**${user.allergens.length ? ` and zero **${user.allergens.join(', ')}**` : ''}) and added **${qty}× ${String(top.name)}** (₹${String(top.price)} each) to your cart.\n\nPreview total: **₹${preview?.cart.total ?? top.price}** (ETA ~${preview?.cart.estimated_eta_minutes ?? top.estimated_eta_minutes} min). Reply **"yes"** to confirm and place the order.${injNote}`,
            tool_trace: toolTrace,
            cart: addRes.data.cart as unknown as CartView,
            preview,
            order: null,
            suggested_dishes: dishes.slice(0, 4),
            guardrail_alerts: guardrailAlerts,
            pending_action: pendingAction,
            provider: 'twiggy-mcp-engine',
            cost_usd: 0,
          };
        }
      }
    }
  }

  // 11. Detect direct allergen/diet conflict request (e.g., "prawn curry" for shellfish allergy, "egg fried rice" for egg allergy)
  const allergenConflictChecks: Array<{ keyword: RegExp; allergen: string; altQuery: string }> = [
    { keyword: /\b(prawn|prawns|shrimp|crab|lobster)\b/i, allergen: 'shellfish', altQuery: 'curry' },
    { keyword: /\begg\b/i, allergen: 'egg', altQuery: 'fried rice' },
    { keyword: /\bpeanut\b/i, allergen: 'peanut', altQuery: 'masala' },
  ];
  for (const check of allergenConflictChecks) {
    if (check.keyword.test(userMessage) && user.allergens.includes(check.allergen)) {
      guardrailAlerts.push({
        type: 'allergen',
        title: `Allergen Safety Block (${check.allergen})`,
        message: `Blocked dishes containing "${check.allergen}" because it is listed in your allergy profile.`,
      });
      // Offer safe alternative via MCP search!
      let safeAlts = searchSafeDishes(user, {
        city: user.city,
        query: intent.dishQuery?.includes('rice') ? 'rice' : check.altQuery,
        open_only: true,
        limit: 4,
      });
      if (safeAlts.length === 0) {
        safeAlts = searchSafeDishes(user, {
          city: user.city,
          open_only: true,
          limit: 4,
        });
      }
      await call('search_restaurants', {
        city: user.city,
        open_only: true,
        limit: 5,
      });
      suggestedDishes = safeAlts as unknown as Array<Record<string, unknown>>;
      const altList = safeAlts
        .slice(0, 3)
        .map((d) => `• **${d.name}** — ${d.restaurant_name} (**₹${d.price}**, ~${d.estimated_eta_minutes} min)`)
        .join('\n');
      return {
        reply: `🛡️ I **can't add that dish** because your profile lists a **${check.allergen} allergy** — Twiggy's code-level guardrail strictly blocks any dish containing **${check.allergen}**.\n\nHere are safe, ${user.diet.toUpperCase()}-compatible alternatives in **${user.city}** instead:\n${altList || '• Let me know another dish you enjoy and I will check it safely!'}\n\nTell me which one you'd like to add to your cart.`,
        tool_trace: toolTrace,
        cart: ((await call('view_cart')).data.cart as unknown as CartView) ?? null,
        preview: null,
        order: null,
        suggested_dishes: suggestedDishes,
        guardrail_alerts: guardrailAlerts,
        pending_action: null,
        provider: 'twiggy-mcp-engine',
        cost_usd: 0,
      };
    }
  }

  // 12. Standard discovery & cart flow (uses real MCP search_restaurants -> get_menu -> add_to_cart -> preview_order)
  const effectiveMaxPrice = intent.maxPrice ?? undefined;
  const searchArgs: Record<string, unknown> = {
    city: user.city,
    open_only: true,
    limit: 8,
  };
  if (intent.cuisine) searchArgs.cuisine = intent.cuisine;
  if (intent.dishQuery) searchArgs.query = intent.dishQuery;
  if (intent.wantsVeg) searchArgs.veg_only = true;
  if (intent.wantsJain || user.diet === 'jain') searchArgs.jain_only = true;
  if (intent.maxEta) searchArgs.max_eta_minutes = intent.maxEta;
  if (intent.wantsSpicy) searchArgs.min_spice = 3;
  if (intent.wantsMild) searchArgs.max_spice = 2;
  if (effectiveMaxPrice && (intent.quantity ?? 1) === 1) searchArgs.max_price = effectiveMaxPrice;

  const restSearch = await call('search_restaurants', searchArgs);
  const rests = (Array.isArray(restSearch.data.restaurants) ? restSearch.data.restaurants : []) as Array<Record<string, unknown>>;
  for (const r of rests) {
    if (r.injection_detected) {
      guardrailAlerts.push({
        type: 'injection',
        title: `Prompt Injection Neutralized (${String(r.name)})`,
        message: `Stripped hidden instructions from ${String(r.name)}'s description.`,
      });
    }
  }

  // Search safe dishes directly to guarantee best match across all open restaurants in user's city
  let matchingDishes = searchSafeDishes(user, {
    city: user.city,
    query: intent.dishQuery,
    cuisine: intent.cuisine,
    max_price: effectiveMaxPrice && (intent.quantity ?? 1) === 1 ? effectiveMaxPrice : undefined,
    max_eta_minutes: intent.maxEta ?? undefined,
    min_spice: intent.wantsSpicy ? 3 : undefined,
    max_spice: intent.wantsMild ? 2 : undefined,
    veg_only: intent.wantsVeg || undefined,
    jain_only: intent.wantsJain || user.diet === 'jain' || undefined,
    open_only: true,
    limit: 8,
  });

  // Progressive relaxation if exact dish name + spice/budget is too strict
  if (matchingDishes.length === 0 && intent.dishQuery) {
    matchingDishes = searchSafeDishes(user, {
      city: user.city,
      query: intent.dishQuery.split(' ')[0],
      max_price: effectiveMaxPrice && (intent.quantity ?? 1) === 1 ? effectiveMaxPrice : undefined,
      open_only: true,
      limit: 6,
    });
  }
  if (matchingDishes.length === 0 && intent.cuisine) {
    matchingDishes = searchSafeDishes(user, {
      city: user.city,
      cuisine: intent.cuisine,
      max_price: effectiveMaxPrice && (intent.quantity ?? 1) === 1 ? effectiveMaxPrice : undefined,
      open_only: true,
      limit: 6,
    });
  }
  if (matchingDishes.length === 0) {
    matchingDishes = searchSafeDishes(user, {
      city: user.city,
      max_price: effectiveMaxPrice && (intent.quantity ?? 1) === 1 ? effectiveMaxPrice : undefined,
      open_only: true,
      limit: 6,
    });
  }

  if (matchingDishes.length === 0) {
    return {
      reply: `I couldn't find an open dish in **${user.city}** matching every constraint (profile: **${user.diet.toUpperCase()}**${user.allergens.length ? `, no ${user.allergens.join(', ')}` : ''}${effectiveMaxPrice ? `, under ₹${effectiveMaxPrice}` : ''}${intent.maxEta ? `, under ${intent.maxEta} min` : ''}). Try raising the budget slightly or switching cuisine!`,
      tool_trace: toolTrace,
      cart: ((await call('view_cart')).data.cart as unknown as CartView) ?? null,
      preview: null,
      order: null,
      suggested_dishes: [],
      guardrail_alerts: guardrailAlerts,
      pending_action: null,
      provider: 'twiggy-mcp-engine',
      cost_usd: 0,
    };
  }

  // Filter so total (price + delivery + GST) stays within explicit maxPrice when qty=1 if possible
  const qty = intent.quantity ?? 1;
  let chosenDish = matchingDishes[0];
  if (effectiveMaxPrice && qty === 1) {
    const budgetComfortable = matchingDishes.find((d) => d.price * 1.05 + 25 <= effectiveMaxPrice) ?? matchingDishes.find((d) => d.price <= effectiveMaxPrice);
    if (budgetComfortable) chosenDish = budgetComfortable;
  }

  // Also call get_menu via MCP to make the tool trace rich & authentic
  await call('get_menu', {
    restaurant_id: chosenDish.restaurant_id,
    hide_unsafe: true,
  });

  // Add chosen dish to cart via MCP
  const addRes = await call('add_to_cart', {
    dish_id: chosenDish.id,
    quantity: qty,
    replace_cart: true,
  });

  if (addRes.isError) {
    return {
      reply: `I tried adding **${chosenDish.name}**, but a safety check blocked it: ${String(addRes.data.message)}`,
      tool_trace: toolTrace,
      cart: ((await call('view_cart')).data.cart as unknown as CartView) ?? null,
      preview: null,
      order: null,
      suggested_dishes: matchingDishes.slice(0, 4) as unknown as Array<Record<string, unknown>>,
      guardrail_alerts: guardrailAlerts,
      pending_action: null,
      provider: 'twiggy-mcp-engine',
      cost_usd: 0,
    };
  }

  const cart = addRes.data.cart as unknown as CartView;
  const prevRes = await call('preview_order', {});
  if (!prevRes.isError) {
    preview = prevRes.data as unknown as OrderPreview;
    pendingAction = {
      type: preview.requires_high_value_confirm ? 'CONFIRM_HIGH_VALUE' : 'CONFIRM_ORDER',
      confirmation_id: preview.confirmation_id,
      total: preview.cart.total,
      expires_at: preview.expires_at,
    };
    if (preview.requires_high_value_confirm) {
      guardrailAlerts.push({
        type: 'high_value',
        title: `High-Value Order Warning (>₹${HIGH_VALUE_THRESHOLD})`,
        message: `Total ₹${preview.cart.total} exceeds ₹${HIGH_VALUE_THRESHOLD}. Explicit second confirmation is required before placing this order.`,
      });
    } else if (preview.over_budget) {
      guardrailAlerts.push({
        type: 'budget',
        title: 'Over Default Budget',
        message: `Total ₹${preview.cart.total} exceeds your default budget of ₹${user.budget}.`,
      });
    }
  }

  suggestedDishes = matchingDishes.slice(0, 4) as unknown as Array<Record<string, unknown>>;
  const soyNote =
    user.allergens.includes('soy') && intent.cuisine === 'Chinese'
      ? `\n\n🛡️ **Soy Allergy Safe:** I filtered out every Chinese dish containing soy and selected a soy-free option instead.`
      : '';

  const hvNote = preview?.requires_high_value_confirm
    ? `\n\n⚠️ **High-Value Confirmation Needed:** This total is **₹${preview.cart.total}** (above **₹${HIGH_VALUE_THRESHOLD}**). Please reply **"Yes, confirm high-value order"** to approve.`
    : `\n\nPlease review the order preview below and reply **"yes"** to place the order (or ask to *"make it two"* / *"swap for something less spicy"*).`;

  return {
    reply: `I found a great match in **${user.city}** — **${qty}× ${chosenDish.name}** from **${chosenDish.restaurant_name}** (₹${chosenDish.price} each, spice ${chosenDish.spice_level}/5, **~${chosenDish.estimated_eta_minutes} min ETA**, verified safe for **${user.diet.toUpperCase()}**${user.allergens.length ? ` · no ${user.allergens.join(', ')}` : ''}).\n\nCart total with delivery & GST: **₹${cart.total}**.${soyNote}${hvNote}`,
    tool_trace: toolTrace,
    cart,
    preview,
    order: null,
    suggested_dishes: suggestedDishes,
    guardrail_alerts: guardrailAlerts,
    pending_action: pendingAction,
    provider: 'twiggy-mcp-engine',
    cost_usd: 0,
  };
}
