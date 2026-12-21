import crypto from 'node:crypto';
import { getDb } from '../db/index.js';
import type {
  CartItemView,
  CartView,
  DishRecord,
  DishWithSafety,
  OrderPreview,
  OrderRecord,
  OrderStatus,
  RestaurantRecord,
  RestaurantWithEta,
  UserRecord,
  VegType,
} from '../types.js';
import { calculateDeliveryFee, calculateEtaMinutes, calculateTaxes, normalizeCity } from './geo.js';
import {
  checkDishSafety,
  HIGH_VALUE_THRESHOLD,
  normalizeAllergens,
  normalizeDiet,
} from './guardrails.js';
import { orderEvents } from './events.js';

export class CommerceError extends Error {
  status: number;
  code: string;
  details?: Record<string, unknown>;
  constructor(message: string, status = 400, code = 'COMMERCE_ERROR', details?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function getConfirmationTtlSeconds(): number {
  const n = Number(process.env.CONFIRMATION_TTL_SECONDS ?? 300);
  return Number.isFinite(n) && n >= 10 ? n : 300;
}

function rowToRestaurant(row: Record<string, unknown>): RestaurantRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    city: String(row.city),
    cuisine: String(row.cuisine),
    description_raw: String(row.description_raw),
    description_safe: String(row.description_safe),
    injection_detected: Boolean(row.injection_detected),
    injection_flags: JSON.parse(String(row.injection_flags_json ?? '[]')),
    lat: Number(row.lat),
    lng: Number(row.lng),
    rating: Number(row.rating),
    open_hours: String(row.open_hours),
    is_open: Boolean(row.is_open),
    price_band: Number(row.price_band),
  };
}

function rowToDish(row: Record<string, unknown>): DishRecord {
  return {
    id: String(row.id),
    restaurant_id: String(row.restaurant_id),
    name: String(row.name),
    veg_type: String(row.veg_type) as VegType,
    jain_friendly: Boolean(row.jain_friendly),
    spice_level: Number(row.spice_level),
    allergens: normalizeAllergens(JSON.parse(String(row.allergens_json ?? '[]'))),
    price: Number(row.price),
    prep_minutes: Number(row.prep_minutes),
    rating: Number(row.rating),
  };
}

export interface SearchRestaurantsParams {
  city?: string;
  query?: string;
  cuisine?: string;
  veg_only?: boolean;
  jain_only?: boolean;
  max_price?: number;
  max_eta_minutes?: number;
  min_rating?: number;
  min_spice?: number;
  max_spice?: number;
  open_only?: boolean;
  respect_profile?: boolean;
  limit?: number;
}

export function searchRestaurants(user: UserRecord, params: SearchRestaurantsParams = {}): RestaurantWithEta[] {
  const db = getDb();
  const city = params.city ? normalizeCity(params.city) : undefined;
  const rows = (
    city
      ? db.prepare('SELECT * FROM restaurants WHERE LOWER(city) = LOWER(?)').all(city)
      : db.prepare('SELECT * FROM restaurants').all()
  ) as Array<Record<string, unknown>>;

  const dishesRows = db.prepare('SELECT * FROM dishes').all() as Array<Record<string, unknown>>;
  const dishesByRest = new Map<string, DishRecord[]>();
  for (const dr of dishesRows) {
    const dish = rowToDish(dr);
    const arr = dishesByRest.get(dish.restaurant_id) ?? [];
    arr.push(dish);
    dishesByRest.set(dish.restaurant_id, arr);
  }

  const query = params.query?.trim().toLowerCase();
  const cuisine = params.cuisine?.trim().toLowerCase();
  const respectProfile = params.respect_profile ?? true;
  const openOnly = params.open_only ?? false;

  const results: RestaurantWithEta[] = [];

  for (const row of rows) {
    const rest = rowToRestaurant(row);
    if (openOnly && !rest.is_open) continue;
    if (cuisine && !rest.cuisine.toLowerCase().includes(cuisine)) continue;
    if (params.min_rating !== undefined && rest.rating < params.min_rating) continue;

    const restDishes = dishesByRest.get(rest.id) ?? [];
    const safeDishes = restDishes.filter((d) => {
      if (respectProfile && !checkDishSafety(d, user.diet, user.allergens).safe) return false;
      if (params.veg_only && d.veg_type !== 'veg') return false;
      if (params.jain_only && !(d.veg_type === 'veg' && d.jain_friendly)) return false;
      if (params.max_price !== undefined && d.price > params.max_price) return false;
      if (params.min_spice !== undefined && d.spice_level < params.min_spice) return false;
      if (params.max_spice !== undefined && d.spice_level > params.max_spice) return false;
      return true;
    });

    if (query) {
      const restMatches =
        rest.name.toLowerCase().includes(query) ||
        rest.cuisine.toLowerCase().includes(query) ||
        rest.description_safe.toLowerCase().includes(query) ||
        rest.id.toLowerCase() === query;
      const dishMatches = safeDishes.some((d) => d.name.toLowerCase().includes(query)) ||
        restDishes.some((d) => d.name.toLowerCase().includes(query));
      if (!restMatches && !dishMatches) continue;
    }

    const avgPrep = restDishes.length
      ? Math.round(restDishes.reduce((acc, d) => acc + d.prep_minutes, 0) / restDishes.length)
      : 18;
    const minPrep = safeDishes.length
      ? Math.min(...safeDishes.map((d) => d.prep_minutes))
      : restDishes.length
      ? Math.min(...restDishes.map((d) => d.prep_minutes))
      : avgPrep;

    const etaInfo = calculateEtaMinutes(minPrep, rest.lat, rest.lng, user.lat, user.lng);
    if (params.max_eta_minutes !== undefined && etaInfo.etaMinutes > params.max_eta_minutes) {
      continue;
    }

    // If user applied dish-level filters, require at least 1 matching dish
    const hasDishFilter = Boolean(
      params.veg_only ||
        params.jain_only ||
        params.max_price !== undefined ||
        params.min_spice !== undefined ||
        params.max_spice !== undefined
    );
    if (hasDishFilter && safeDishes.length === 0) continue;

    const minPrice = safeDishes.length
      ? Math.min(...safeDishes.map((d) => d.price))
      : restDishes.length
      ? Math.min(...restDishes.map((d) => d.price))
      : 0;
    const avgPrice = restDishes.length
      ? Math.round(restDishes.reduce((acc, d) => acc + d.price, 0) / restDishes.length)
      : 0;

    results.push({
      id: rest.id,
      name: rest.name,
      city: rest.city,
      cuisine: rest.cuisine,
      // Always expose sanitized text to MCP & agent layers; raw text is quarantined.
      description: rest.description_safe,
      description_safe: rest.description_safe,
      data_untrusted: true,
      injection_detected: rest.injection_detected,
      injection_flags: rest.injection_flags,
      lat: rest.lat,
      lng: rest.lng,
      rating: rest.rating,
      open_hours: rest.open_hours,
      is_open: rest.is_open,
      price_band: rest.price_band,
      distance_km: etaInfo.distanceKm,
      travel_minutes: etaInfo.travelMinutes,
      estimated_eta_minutes: etaInfo.etaMinutes,
      min_price: minPrice,
      avg_price: avgPrice,
      safe_dish_count: safeDishes.length,
      total_dish_count: restDishes.length,
    });
  }

  // Sort: open first, then rating descending, then ETA ascending
  results.sort((a, b) => {
    if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
    if (b.rating !== a.rating) return b.rating - a.rating;
    return a.estimated_eta_minutes - b.estimated_eta_minutes;
  });

  const limit = Math.max(1, Math.min(120, params.limit ?? 20));
  return results.slice(0, limit);
}

export function getRestaurantRawForInspector(restaurantId: string): RestaurantRecord | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM restaurants WHERE UPPER(id) = UPPER(?)')
    .get(restaurantId) as Record<string, unknown> | undefined;
  return row ? rowToRestaurant(row) : null;
}

export interface GetMenuParams {
  restaurant_id: string;
  query?: string;
  veg_only?: boolean;
  jain_only?: boolean;
  max_price?: number;
  min_spice?: number;
  max_spice?: number;
  max_eta_minutes?: number;
  hide_unsafe?: boolean;
}

export interface MenuResponse {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    description: string;
    data_untrusted: true;
    injection_detected: boolean;
    injection_flags: string[];
    rating: number;
    open_hours: string;
    is_open: boolean;
    price_band: number;
    distance_km: number;
    travel_minutes: number;
  };
  dishes: DishWithSafety[];
  total_dishes: number;
  safe_dishes: number;
  filtered_out_count: number;
}

export function getMenu(user: UserRecord, params: GetMenuParams): MenuResponse {
  const db = getDb();
  const restRow = db
    .prepare('SELECT * FROM restaurants WHERE UPPER(id) = UPPER(?)')
    .get(params.restaurant_id) as Record<string, unknown> | undefined;

  if (!restRow) {
    throw new CommerceError(`Restaurant "${params.restaurant_id}" was not found.`, 404, 'RESTAURANT_NOT_FOUND');
  }
  const rest = rowToRestaurant(restRow);
  const dishRows = db
    .prepare('SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC, price ASC')
    .all(rest.id) as Array<Record<string, unknown>>;

  const baseEta = calculateEtaMinutes(0, rest.lat, rest.lng, user.lat, user.lng);
  const query = params.query?.trim().toLowerCase();

  let safeCount = 0;
  const dishes: DishWithSafety[] = [];

  for (const dr of dishRows) {
    const d = rowToDish(dr);
    const safety = checkDishSafety(d, user.diet, user.allergens);
    if (safety.safe) safeCount++;

    const eta = d.prep_minutes + baseEta.travelMinutes;

    if (params.hide_unsafe && !safety.safe) continue;
    if (query && !d.name.toLowerCase().includes(query)) continue;
    if (params.veg_only && d.veg_type !== 'veg') continue;
    if (params.jain_only && !(d.veg_type === 'veg' && d.jain_friendly)) continue;
    if (params.max_price !== undefined && d.price > params.max_price) continue;
    if (params.min_spice !== undefined && d.spice_level < params.min_spice) continue;
    if (params.max_spice !== undefined && d.spice_level > params.max_spice) continue;
    if (params.max_eta_minutes !== undefined && eta > params.max_eta_minutes) continue;

    dishes.push({
      ...d,
      restaurant_name: rest.name,
      estimated_eta_minutes: eta,
      safe_for_user: safety.safe,
      violation_reasons: safety.reasons,
    });
  }

  return {
    restaurant: {
      id: rest.id,
      name: rest.name,
      city: rest.city,
      cuisine: rest.cuisine,
      // Sanitized description only!
      description: rest.description_safe,
      data_untrusted: true,
      injection_detected: rest.injection_detected,
      injection_flags: rest.injection_flags,
      rating: rest.rating,
      open_hours: rest.open_hours,
      is_open: rest.is_open,
      price_band: rest.price_band,
      distance_km: baseEta.distanceKm,
      travel_minutes: baseEta.travelMinutes,
    },
    dishes,
    total_dishes: dishRows.length,
    safe_dishes: safeCount,
    filtered_out_count: dishRows.length - dishes.length,
  };
}

export interface SearchDishesParams {
  city?: string;
  query?: string;
  cuisine?: string;
  max_price?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
  veg_only?: boolean;
  jain_only?: boolean;
  open_only?: boolean;
  limit?: number;
}

export function searchSafeDishes(user: UserRecord, params: SearchDishesParams = {}): Array<
  DishWithSafety & { restaurant_city: string; restaurant_cuisine: string; restaurant_is_open: boolean; distance_km: number }
> {
  const db = getDb();
  const city = params.city ? normalizeCity(params.city) : undefined;
  const rows = (
    city
      ? db
          .prepare(
            `SELECT d.*, r.name AS rest_name, r.city AS rest_city, r.cuisine AS rest_cuisine,
                    r.lat AS rest_lat, r.lng AS rest_lng, r.is_open AS rest_is_open
             FROM dishes d
             JOIN restaurants r ON r.id = d.restaurant_id
             WHERE LOWER(r.city) = LOWER(?)`
          )
          .all(city)
      : db
          .prepare(
            `SELECT d.*, r.name AS rest_name, r.city AS rest_city, r.cuisine AS rest_cuisine,
                    r.lat AS rest_lat, r.lng AS rest_lng, r.is_open AS rest_is_open
             FROM dishes d
             JOIN restaurants r ON r.id = d.restaurant_id`
          )
          .all()
  ) as Array<Record<string, unknown>>;

  const query = params.query?.trim().toLowerCase();
  const cuisine = params.cuisine?.trim().toLowerCase();
  const openOnly = params.open_only ?? true;
  const results: Array<
    DishWithSafety & { restaurant_city: string; restaurant_cuisine: string; restaurant_is_open: boolean; distance_km: number }
  > = [];

  for (const row of rows) {
    const restIsOpen = Boolean(row.rest_is_open);
    if (openOnly && !restIsOpen) continue;
    const restCuisine = String(row.rest_cuisine);
    if (cuisine && !restCuisine.toLowerCase().includes(cuisine)) continue;

    const dish = rowToDish(row);
    const safety = checkDishSafety(dish, user.diet, user.allergens);
    if (!safety.safe) continue;
    if (params.veg_only && dish.veg_type !== 'veg') continue;
    if (params.jain_only && !(dish.veg_type === 'veg' && dish.jain_friendly)) continue;
    if (params.max_price !== undefined && dish.price > params.max_price) continue;
    if (params.min_spice !== undefined && dish.spice_level < params.min_spice) continue;
    if (params.max_spice !== undefined && dish.spice_level > params.max_spice) continue;

    const restName = String(row.rest_name);
    if (query) {
      const hit =
        dish.name.toLowerCase().includes(query) ||
        restCuisine.toLowerCase().includes(query) ||
        restName.toLowerCase().includes(query);
      if (!hit) continue;
    }

    const etaInfo = calculateEtaMinutes(
      dish.prep_minutes,
      Number(row.rest_lat),
      Number(row.rest_lng),
      user.lat,
      user.lng
    );
    if (params.max_eta_minutes !== undefined && etaInfo.etaMinutes > params.max_eta_minutes) continue;

    results.push({
      ...dish,
      restaurant_name: restName,
      restaurant_city: String(row.rest_city),
      restaurant_cuisine: restCuisine,
      restaurant_is_open: restIsOpen,
      distance_km: etaInfo.distanceKm,
      estimated_eta_minutes: etaInfo.etaMinutes,
      safe_for_user: true,
      violation_reasons: [],
    });
  }

  results.sort((a, b) => {
    if (b.rating !== a.rating) return b.rating - a.rating;
    return a.estimated_eta_minutes - b.estimated_eta_minutes;
  });

  return results.slice(0, params.limit ?? 15);
}

export function getCart(user: UserRecord): CartView {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT ci.quantity, ci.dish_id, ci.restaurant_id,
              d.name, d.veg_type, d.jain_friendly, d.spice_level, d.allergens_json,
              d.price, d.prep_minutes, d.rating,
              r.name AS restaurant_name, r.is_open AS restaurant_is_open, r.lat, r.lng
       FROM cart_items ci
       JOIN dishes d ON d.id = ci.dish_id
       JOIN restaurants r ON r.id = ci.restaurant_id
       WHERE ci.user_id = ?
       ORDER BY ci.added_at ASC`
    )
    .all(user.id) as Array<Record<string, unknown>>;

  if (rows.length === 0) {
    return {
      user_id: user.id,
      restaurant_id: null,
      restaurant_name: null,
      restaurant_is_open: null,
      items: [],
      item_count: 0,
      subtotal: 0,
      delivery_fee: 0,
      taxes: 0,
      total: 0,
      estimated_eta_minutes: null,
      distance_km: null,
      budget: user.budget,
      over_budget: false,
      requires_high_value_confirm: false,
      safety_status: 'EMPTY',
      safety_warnings: [],
    };
  }

  const safetyWarnings: string[] = [];
  const items: CartItemView[] = [];
  let subtotal = 0;
  let itemCount = 0;
  let maxPrep = 0;

  for (const row of rows) {
    const allergens = normalizeAllergens(JSON.parse(String(row.allergens_json ?? '[]')));
    const quantity = Number(row.quantity);
    const unitPrice = Number(row.price);
    const lineTotal = unitPrice * quantity;
    const prepMinutes = Number(row.prep_minutes);

    subtotal += lineTotal;
    itemCount += quantity;
    if (prepMinutes > maxPrep) maxPrep = prepMinutes;

    const safety = checkDishSafety(
      {
        name: String(row.name),
        veg_type: String(row.veg_type) as VegType,
        jain_friendly: Boolean(row.jain_friendly),
        allergens,
      },
      user.diet,
      user.allergens
    );
    if (!safety.safe) {
      safetyWarnings.push(...safety.reasons);
    }

    items.push({
      dish_id: String(row.dish_id),
      name: String(row.name),
      restaurant_id: String(row.restaurant_id),
      restaurant_name: String(row.restaurant_name),
      quantity,
      unit_price: unitPrice,
      line_total: lineTotal,
      veg_type: String(row.veg_type) as VegType,
      jain_friendly: Boolean(row.jain_friendly),
      spice_level: Number(row.spice_level),
      allergens,
      prep_minutes: prepMinutes,
      rating: Number(row.rating),
    });
  }

  const first = rows[0];
  const restOpen = Boolean(first.restaurant_is_open);
  if (!restOpen) {
    safetyWarnings.push(`${String(first.restaurant_name)} is currently closed and cannot accept orders.`);
  }

  const etaInfo = calculateEtaMinutes(
    maxPrep,
    Number(first.lat),
    Number(first.lng),
    user.lat,
    user.lng
  );
  const deliveryFee = calculateDeliveryFee(etaInfo.distanceKm, subtotal);
  const taxes = calculateTaxes(subtotal);
  const total = subtotal + deliveryFee + taxes;

  return {
    user_id: user.id,
    restaurant_id: String(first.restaurant_id),
    restaurant_name: String(first.restaurant_name),
    restaurant_is_open: restOpen,
    items,
    item_count: itemCount,
    subtotal,
    delivery_fee: deliveryFee,
    taxes,
    total,
    estimated_eta_minutes: etaInfo.etaMinutes,
    distance_km: etaInfo.distanceKm,
    budget: user.budget,
    over_budget: total > user.budget,
    requires_high_value_confirm: total > HIGH_VALUE_THRESHOLD,
    safety_status: safetyWarnings.length > 0 ? 'VIOLATION' : 'SAFE',
    safety_warnings: safetyWarnings,
  };
}

export function addToCart(
  user: UserRecord,
  dishId: string,
  quantity = 1,
  replaceRestaurantCart = false
): CartView {
  const db = getDb();
  const qty = Math.floor(Number(quantity));
  if (!Number.isFinite(qty) || qty < 1 || qty > 50) {
    throw new CommerceError('Quantity must be an integer between 1 and 50.', 400, 'INVALID_QUANTITY');
  }

  const dishRow = db
    .prepare(
      `SELECT d.*, r.is_open AS rest_is_open, r.name AS rest_name
       FROM dishes d
       JOIN restaurants r ON r.id = d.restaurant_id
       WHERE UPPER(d.id) = UPPER(?)`
    )
    .get(dishId) as Record<string, unknown> | undefined;

  if (!dishRow) {
    throw new CommerceError(`Dish "${dishId}" was not found.`, 404, 'DISH_NOT_FOUND');
  }

  const dish = rowToDish(dishRow);
  const restIsOpen = Boolean(dishRow.rest_is_open);
  const restName = String(dishRow.rest_name);

  // GUARDRAIL 1: Closed restaurants cannot take orders
  if (!restIsOpen) {
    throw new CommerceError(
      `Cannot add "${dish.name}": ${restName} (${dish.restaurant_id}) is currently closed.`,
      400,
      'RESTAURANT_CLOSED',
      { restaurant_id: dish.restaurant_id, restaurant_name: restName }
    );
  }

  // GUARDRAIL 2 & 3: Strict diet and allergen enforcement in code
  const safety = checkDishSafety(dish, user.diet, user.allergens);
  if (!safety.safe) {
    throw new CommerceError(safety.reasons.join(' '), 403, safety.code, {
      dish_id: dish.id,
      dish_name: dish.name,
      user_diet: user.diet,
      user_allergens: user.allergens,
      conflicting_allergens: safety.conflicting_allergens,
      reasons: safety.reasons,
    });
  }

  // Single-restaurant cart rule
  const existingRest = db
    .prepare('SELECT DISTINCT restaurant_id FROM cart_items WHERE user_id = ?')
    .get(user.id) as { restaurant_id: string } | undefined;

  if (existingRest && existingRest.restaurant_id !== dish.restaurant_id) {
    if (replaceRestaurantCart) {
      db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
    } else {
      throw new CommerceError(
        `Your cart already contains items from restaurant ${existingRest.restaurant_id}. Clear your cart or pass replace_cart: true to order from ${restName} (${dish.restaurant_id}).`,
        409,
        'MULTI_RESTAURANT_CONFLICT',
        { current_restaurant_id: existingRest.restaurant_id, requested_restaurant_id: dish.restaurant_id }
      );
    }
  }

  const existingItem = db
    .prepare('SELECT quantity FROM cart_items WHERE user_id = ? AND dish_id = ?')
    .get(user.id, dish.id) as { quantity: number } | undefined;

  const now = new Date().toISOString();
  if (existingItem) {
    db.prepare('UPDATE cart_items SET quantity = ? WHERE user_id = ? AND dish_id = ?').run(
      Math.min(50, existingItem.quantity + qty),
      user.id,
      dish.id
    );
  } else {
    db.prepare(`
      INSERT INTO cart_items (user_id, dish_id, restaurant_id, quantity, added_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(user.id, dish.id, dish.restaurant_id, qty, now);
  }

  return getCart(user);
}

export function updateCartItemQuantity(user: UserRecord, dishId: string, quantity: number): CartView {
  const db = getDb();
  const qty = Math.floor(Number(quantity));
  if (qty <= 0) {
    db.prepare('DELETE FROM cart_items WHERE user_id = ? AND UPPER(dish_id) = UPPER(?)').run(user.id, dishId);
  } else {
    const res = db
      .prepare('UPDATE cart_items SET quantity = ? WHERE user_id = ? AND UPPER(dish_id) = UPPER(?)')
      .run(Math.min(50, qty), user.id, dishId);
    if (res.changes === 0) {
      return addToCart(user, dishId, qty);
    }
  }
  return getCart(user);
}

export function removeCartItem(user: UserRecord, dishId: string): CartView {
  const db = getDb();
  db.prepare('DELETE FROM cart_items WHERE user_id = ? AND UPPER(dish_id) = UPPER(?)').run(user.id, dishId);
  return getCart(user);
}

export function clearCart(user: UserRecord): CartView {
  const db = getDb();
  db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
  return getCart(user);
}

function computeCartHash(user: UserRecord, cart: CartView): string {
  const payload = {
    user_id: user.id,
    restaurant_id: cart.restaurant_id,
    delivery_address: user.address,
    total: cart.total,
    items: cart.items
      .map((i) => ({ dish_id: i.dish_id, quantity: i.quantity, unit_price: i.unit_price }))
      .sort((a, b) => a.dish_id.localeCompare(b.dish_id)),
  };
  return crypto.createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export function previewOrder(user: UserRecord): OrderPreview {
  const db = getDb();
  const cart = getCart(user);
  if (cart.items.length === 0 || !cart.restaurant_id) {
    throw new CommerceError('Your cart is empty. Add at least one dish before previewing your order.', 400, 'EMPTY_CART');
  }

  if (!cart.restaurant_is_open) {
    throw new CommerceError(
      `${cart.restaurant_name} is currently closed and cannot take orders.`,
      400,
      'RESTAURANT_CLOSED'
    );
  }

  if (cart.safety_status === 'VIOLATION') {
    throw new CommerceError(
      `Order blocked by safety guardrails: ${cart.safety_warnings.join(' ')}`,
      403,
      'SAFETY_VIOLATION',
      { warnings: cart.safety_warnings }
    );
  }

  const warnings: string[] = [];
  if (cart.over_budget) {
    warnings.push(
      `Total ₹${cart.total} exceeds your default budget of ₹${cart.budget} (by ₹${cart.total - cart.budget}).`
    );
  }
  if (cart.requires_high_value_confirm) {
    warnings.push(
      `High-value order warning: Total ₹${cart.total} is above ₹${HIGH_VALUE_THRESHOLD}. Explicit second confirmation is required (confirm_high_value: true).`
    );
  }

  const ttlSeconds = getConfirmationTtlSeconds();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
  const confirmationId = `conf_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
  const cartHash = computeCartHash(user, cart);

  db.prepare(`
    INSERT INTO order_confirmations (
      id, user_id, restaurant_id, cart_hash, subtotal, delivery_fee, taxes, total,
      delivery_address, delivery_city, estimated_eta_minutes, requires_high_value_confirm,
      created_at, expires_at, used_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
  `).run(
    confirmationId,
    user.id,
    cart.restaurant_id,
    cartHash,
    cart.subtotal,
    cart.delivery_fee,
    cart.taxes,
    cart.total,
    user.address,
    user.city,
    cart.estimated_eta_minutes ?? 25,
    cart.requires_high_value_confirm ? 1 : 0,
    now.toISOString(),
    expiresAt.toISOString()
  );

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt.toISOString(),
    ttl_seconds: ttlSeconds,
    cart,
    delivery_address: user.address,
    delivery_city: user.city,
    requires_high_value_confirm: cart.requires_high_value_confirm,
    high_value_threshold: HIGH_VALUE_THRESHOLD,
    over_budget: cart.over_budget,
    warnings,
    next_step: cart.requires_high_value_confirm
      ? `Ask the user to explicitly confirm this high-value order of ₹${cart.total} (above ₹${HIGH_VALUE_THRESHOLD}). Then call place_order with confirmation_id "${confirmationId}" and confirm_high_value: true.`
      : `Show this summary to the user and wait for explicit approval ("yes"). Then call place_order with confirmation_id "${confirmationId}".`,
  };
}

export interface PlaceOrderInput {
  confirmation_id: string;
  confirm_high_value?: boolean;
  notes?: string;
}

export function placeOrder(user: UserRecord, input: PlaceOrderInput): OrderRecord {
  const db = getDb();
  const confirmationId = input.confirmation_id?.trim();
  if (!confirmationId) {
    throw new CommerceError(
      'Missing confirmation_id. Call preview_order first and obtain user confirmation before calling place_order.',
      400,
      'CONFIRMATION_REQUIRED'
    );
  }

  db.exec('BEGIN IMMEDIATE;');
  try {
    const conf = db
      .prepare('SELECT * FROM order_confirmations WHERE id = ?')
      .get(confirmationId) as Record<string, unknown> | undefined;

    if (!conf) {
      throw new CommerceError(
        `Invalid confirmation_id "${confirmationId}". Call preview_order to generate a valid confirmation id.`,
        400,
        'INVALID_CONFIRMATION'
      );
    }

    if (String(conf.user_id) !== user.id) {
      throw new CommerceError(
        'This confirmation_id belongs to a different user.',
        403,
        'CONFIRMATION_FORBIDDEN'
      );
    }

    if (conf.used_at) {
      throw new CommerceError(
        'This confirmation_id has already been used. Call preview_order to create a fresh preview.',
        409,
        'CONFIRMATION_ALREADY_USED'
      );
    }

    if (new Date(String(conf.expires_at)).getTime() <= Date.now()) {
      throw new CommerceError(
        'This confirmation_id has expired. Call preview_order to generate a fresh confirmation id.',
        400,
        'CONFIRMATION_EXPIRED'
      );
    }

    const cart = getCart(user);
    if (cart.items.length === 0 || !cart.restaurant_id) {
      throw new CommerceError('Your cart is empty.', 400, 'EMPTY_CART');
    }

    if (!cart.restaurant_is_open) {
      throw new CommerceError(
        `${cart.restaurant_name} is now closed and cannot accept orders.`,
        400,
        'RESTAURANT_CLOSED'
      );
    }

    if (cart.safety_status === 'VIOLATION') {
      throw new CommerceError(
        `Order blocked by safety guardrails: ${cart.safety_warnings.join(' ')}`,
        403,
        'SAFETY_VIOLATION',
        { warnings: cart.safety_warnings }
      );
    }

    const currentHash = computeCartHash(user, cart);
    if (currentHash !== String(conf.cart_hash)) {
      throw new CommerceError(
        'Your cart or delivery address changed after preview_order. Call preview_order again to review the updated order.',
        409,
        'CART_CHANGED_AFTER_PREVIEW'
      );
    }

    // GUARDRAIL 4: Double confirmation required above ₹2,000
    if (Boolean(conf.requires_high_value_confirm) && !input.confirm_high_value) {
      throw new CommerceError(
        `Order total ₹${cart.total} exceeds ₹${HIGH_VALUE_THRESHOLD}. Please confirm explicitly with the user and retry place_order with confirm_high_value: true.`,
        403,
        'HIGH_VALUE_CONFIRMATION_REQUIRED',
        { total: cart.total, threshold: HIGH_VALUE_THRESHOLD }
      );
    }

    const now = new Date().toISOString();
    const orderId = `ORD_${Date.now().toString(36).toUpperCase()}_${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

    db.prepare('UPDATE order_confirmations SET used_at = ? WHERE id = ?').run(now, confirmationId);

    db.prepare(`
      INSERT INTO orders (
        id, user_id, restaurant_id, restaurant_name, status, subtotal, delivery_fee,
        taxes, total, delivery_address, delivery_city, estimated_eta_minutes,
        confirmation_id, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'PLACED', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orderId,
      user.id,
      cart.restaurant_id,
      cart.restaurant_name,
      cart.subtotal,
      cart.delivery_fee,
      cart.taxes,
      cart.total,
      user.address,
      user.city,
      cart.estimated_eta_minutes ?? 25,
      confirmationId,
      input.notes?.trim() || null,
      now,
      now
    );

    const insertItem = db.prepare(`
      INSERT INTO order_items (
        order_id, dish_id, name, quantity, unit_price, line_total,
        veg_type, jain_friendly, spice_level, allergens_json
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const item of cart.items) {
      insertItem.run(
        orderId,
        item.dish_id,
        item.name,
        item.quantity,
        item.unit_price,
        item.line_total,
        item.veg_type,
        item.jain_friendly ? 1 : 0,
        item.spice_level,
        JSON.stringify(item.allergens)
      );
    }

    db.prepare(`
      INSERT INTO order_events (order_id, status, message, timestamp)
      VALUES (?, 'PLACED', ?, ?)
    `).run(orderId, `Order placed at ${cart.restaurant_name}. Waiting for confirmation.`, now);

    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
    db.exec('COMMIT;');

    const order = getOrderById(user, orderId);
    orderEvents.emit('order_update', { userId: user.id, order });
    return order;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function getOrderById(user: UserRecord, orderId: string): OrderRecord {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM orders WHERE UPPER(id) = UPPER(?)')
    .get(orderId) as Record<string, unknown> | undefined;

  if (!row) {
    throw new CommerceError(`Order "${orderId}" was not found.`, 404, 'ORDER_NOT_FOUND');
  }
  if (String(row.user_id) !== user.id) {
    throw new CommerceError('You do not have access to this order.', 403, 'ORDER_FORBIDDEN');
  }

  return hydrateOrder(row);
}

export function hydrateOrder(row: Record<string, unknown>): OrderRecord {
  const db = getDb();
  const orderId = String(row.id);
  const items = (
    db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id ASC').all(orderId) as Array<Record<string, unknown>>
  ).map((i) => ({
    dish_id: String(i.dish_id),
    name: String(i.name),
    quantity: Number(i.quantity),
    unit_price: Number(i.unit_price),
    line_total: Number(i.line_total),
    veg_type: String(i.veg_type) as VegType,
    jain_friendly: Boolean(i.jain_friendly),
    spice_level: Number(i.spice_level),
    allergens: normalizeAllergens(JSON.parse(String(i.allergens_json ?? '[]'))),
  }));

  const events = (
    db.prepare('SELECT * FROM order_events WHERE order_id = ? ORDER BY id ASC').all(orderId) as Array<Record<string, unknown>>
  ).map((e) => ({
    status: String(e.status) as OrderStatus,
    message: String(e.message),
    timestamp: String(e.timestamp),
  }));

  return {
    id: orderId,
    user_id: String(row.user_id),
    restaurant_id: String(row.restaurant_id),
    restaurant_name: String(row.restaurant_name),
    status: String(row.status) as OrderStatus,
    subtotal: Number(row.subtotal),
    delivery_fee: Number(row.delivery_fee),
    taxes: Number(row.taxes),
    total: Number(row.total),
    delivery_address: String(row.delivery_address),
    delivery_city: String(row.delivery_city),
    estimated_eta_minutes: Number(row.estimated_eta_minutes),
    confirmation_id: String(row.confirmation_id),
    notes: row.notes ? String(row.notes) : null,
    items,
    events,
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export function listOrders(user: UserRecord): OrderRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(user.id) as Array<Record<string, unknown>>;
  return rows.map(hydrateOrder);
}

export function cancelOrder(user: UserRecord, orderId: string, reason?: string): OrderRecord {
  const db = getDb();
  const order = getOrderById(user, orderId);
  if (order.status === 'DELIVERED') {
    throw new CommerceError('Delivered orders cannot be cancelled.', 400, 'ORDER_ALREADY_DELIVERED');
  }
  if (order.status === 'CANCELLED') {
    throw new CommerceError('This order is already cancelled.', 400, 'ORDER_ALREADY_CANCELLED');
  }
  if (order.status === 'OUT_FOR_DELIVERY') {
    throw new CommerceError(
      'This order is already out for delivery and can no longer be cancelled.',
      400,
      'ORDER_OUT_FOR_DELIVERY'
    );
  }

  const now = new Date().toISOString();
  const message = reason?.trim() ? `Order cancelled by user: ${reason.trim()}` : 'Order cancelled by user.';
  db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run('CANCELLED', now, order.id);
  db.prepare('INSERT INTO order_events (order_id, status, message, timestamp) VALUES (?, ?, ?, ?)').run(
    order.id,
    'CANCELLED',
    message,
    now
  );

  const updated = getOrderById(user, order.id);
  orderEvents.emit('order_update', { userId: user.id, order: updated });
  return updated;
}

export const ORDER_LIFECYCLE: OrderStatus[] = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

const STATUS_MESSAGES: Record<OrderStatus, string> = {
  PLACED: 'Order placed with restaurant.',
  ACCEPTED: 'Restaurant accepted your order and sent it to the kitchen.',
  PREPARING: 'Chefs are preparing your food fresh.',
  OUT_FOR_DELIVERY: 'Delivery partner picked up your order and is on the way!',
  DELIVERED: 'Order delivered! Enjoy your meal.',
  CANCELLED: 'Order cancelled.',
};

export function advanceOrderStatus(orderId: string): OrderRecord | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM orders WHERE UPPER(id) = UPPER(?)')
    .get(orderId) as Record<string, unknown> | undefined;
  if (!row) return null;

  const current = String(row.status) as OrderStatus;
  const idx = ORDER_LIFECYCLE.indexOf(current);
  if (idx === -1 || idx >= ORDER_LIFECYCLE.length - 1) return hydrateOrder(row);

  const next = ORDER_LIFECYCLE[idx + 1];
  const now = new Date().toISOString();
  db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(next, now, String(row.id));
  db.prepare('INSERT INTO order_events (order_id, status, message, timestamp) VALUES (?, ?, ?, ?)').run(
    String(row.id),
    next,
    STATUS_MESSAGES[next],
    now
  );

  const updated = hydrateOrder(
    db.prepare('SELECT * FROM orders WHERE id = ?').get(String(row.id)) as Record<string, unknown>
  );
  orderEvents.emit('order_update', { userId: String(row.user_id), order: updated });
  return updated;
}

/**
 * G2: Preference memory derived from past orders + time-of-day suggestions.
 */
export function getUserPreferences(user: UserRecord): {
  favorite_dishes: Array<{ dish_id: string; name: string; restaurant_id: string; restaurant_name: string; times_ordered: number; unit_price: number }>;
  favorite_restaurants: Array<{ restaurant_id: string; restaurant_name: string; order_count: number }>;
  total_orders: number;
  time_of_day_suggestion: { period: string; greeting: string; recommended_query: string; hint: string };
} {
  const db = getDb();
  const favDishes = db
    .prepare(
      `SELECT oi.dish_id, oi.name, o.restaurant_id, o.restaurant_name,
              SUM(oi.quantity) AS times_ordered, oi.unit_price
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.user_id = ? AND o.status != 'CANCELLED'
       GROUP BY oi.dish_id
       ORDER BY times_ordered DESC
       LIMIT 5`
    )
    .all(user.id) as Array<Record<string, unknown>>;

  const favRests = db
    .prepare(
      `SELECT restaurant_id, restaurant_name, COUNT(*) AS order_count
       FROM orders
       WHERE user_id = ? AND status != 'CANCELLED'
       GROUP BY restaurant_id
       ORDER BY order_count DESC
       LIMIT 3`
    )
    .all(user.id) as Array<Record<string, unknown>>;

  const totalRow = db
    .prepare("SELECT COUNT(*) AS cnt FROM orders WHERE user_id = ? AND status != 'CANCELLED'")
    .get(user.id) as { cnt: number };

  const hour = new Date().getHours();
  let timeSuggestion = {
    period: 'Evening',
    greeting: 'Good evening',
    recommended_query: user.diet === 'jain' ? 'light jain dinner' : 'something spicy under 350',
    hint: 'Popular right now: spicy dinners & biryani under 30 min',
  };
  if (hour >= 5 && hour < 11) {
    timeSuggestion = {
      period: 'Breakfast',
      greeting: 'Good morning',
      recommended_query: 'South Indian breakfast under 250',
      hint: 'Fresh idli, dosa & upma spots open now',
    };
  } else if (hour >= 11 && hour < 16) {
    timeSuggestion = {
      period: 'Lunch',
      greeting: 'Good afternoon',
      recommended_query: user.diet === 'jain' ? 'light jain lunch' : 'quick lunch under 300 in 30 minutes',
      hint: 'Fast lunch bowls & thalis under 30 minutes',
    };
  } else if (hour >= 16 && hour < 19) {
    timeSuggestion = {
      period: 'Snacks',
      greeting: 'Craving a snack?',
      recommended_query: 'street food or dessert under 200',
      hint: 'Chaat, rolls & evening treats nearby',
    };
  } else if (hour >= 22 || hour < 5) {
    timeSuggestion = {
      period: 'Late Night',
      greeting: 'Late night cravings?',
      recommended_query: 'comfort food under 350',
      hint: 'Fast open kitchens still delivering',
    };
  }

  return {
    favorite_dishes: favDishes.map((r) => ({
      dish_id: String(r.dish_id),
      name: String(r.name),
      restaurant_id: String(r.restaurant_id),
      restaurant_name: String(r.restaurant_name),
      times_ordered: Number(r.times_ordered),
      unit_price: Number(r.unit_price),
    })),
    favorite_restaurants: favRests.map((r) => ({
      restaurant_id: String(r.restaurant_id),
      restaurant_name: String(r.restaurant_name),
      order_count: Number(r.order_count),
    })),
    total_orders: Number(totalRow.cnt),
    time_of_day_suggestion: timeSuggestion,
  };
}
