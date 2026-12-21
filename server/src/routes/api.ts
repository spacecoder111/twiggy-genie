import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import {
  AuthError,
  createEvalUserAndToken,
  extractBearerToken,
  getUserByToken,
  loginUser,
  revokeSession,
  signupUser,
  toPublicUser,
  updateUserProfile,
} from '../services/auth.js';
import {
  addToCart,
  advanceOrderStatus,
  cancelOrder,
  clearCart,
  CommerceError,
  getCart,
  getMenu,
  getOrderById,
  getRestaurantRawForInspector,
  getUserPreferences,
  listOrders,
  placeOrder,
  previewOrder,
  removeCartItem,
  searchRestaurants,
  searchSafeDishes,
  updateCartItemQuantity,
} from '../services/commerce.js';
import {
  addGroupOrderItem,
  createGroupOrder,
  getGroupOrder,
  importGroupOrderToCart,
} from '../services/groupOrders.js';
import { orderEvents } from '../services/events.js';
import { detectLlmProvider, runGenieTurn } from '../agent/genie.js';
import { SUPPORTED_CITIES } from '../services/geo.js';
import type { OrderRecord, UserRecord } from '../types.js';

interface AuthedRequest extends Request {
  user?: UserRecord;
  token?: string;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req.headers.authorization) ?? (typeof req.query.token === 'string' ? req.query.token : null);
  if (!token) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Missing bearer token.' });
    return;
  }
  const user = getUserByToken(token);
  if (!user) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Invalid or expired bearer token.' });
    return;
  }
  req.user = user;
  req.token = token;
  next();
}

function handleError(res: Response, err: unknown): void {
  if (err instanceof CommerceError) {
    res.status(err.status).json({ error: err.code, message: err.message, details: err.details ?? {} });
    return;
  }
  if (err instanceof AuthError) {
    res.status(err.status).json({ error: err.code, message: err.message });
    return;
  }
  if (err instanceof z.ZodError) {
    res.status(400).json({ error: 'VALIDATION_ERROR', message: err.errors[0]?.message ?? 'Invalid input', issues: err.errors });
    return;
  }
  console.error('[api] unhandled error:', err);
  res.status(500).json({ error: 'INTERNAL_ERROR', message: err instanceof Error ? err.message : 'Internal server error' });
}

export function createApiRouter(): Router {
  const router = Router();

  // ---- Health & metadata ----
  router.get('/health', (_req, res) => {
    const db = getDb();
    const restCount = (db.prepare('SELECT COUNT(*) AS c FROM restaurants').get() as { c: number }).c;
    const dishCount = (db.prepare('SELECT COUNT(*) AS c FROM dishes').get() as { c: number }).c;
    const injCount = (db.prepare('SELECT COUNT(*) AS c FROM restaurants WHERE injection_detected = 1').get() as { c: number }).c;
    const closedCount = (db.prepare('SELECT COUNT(*) AS c FROM restaurants WHERE is_open = 0').get() as { c: number }).c;
    res.json({
      status: 'ok',
      service: 'twiggy-genie',
      restaurants: restCount,
      dishes: dishCount,
      closed_restaurants: closedCount,
      injections_quarantined: injCount,
      cities: SUPPORTED_CITIES,
      llm: detectLlmProvider(),
      mcp_endpoint: '/mcp',
      timestamp: new Date().toISOString(),
    });
  });

  // ---- REQUIRED AUTOMATED EVAL CONTRACT ----
  const evalTokenSchema = z.object({
    diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).default('nonveg'),
    allergens: z.array(z.string()).default([]),
    city: z.string().default('Bengaluru'),
    budget: z.number().positive().default(500),
    address: z.string().optional(),
    name: z.string().optional(),
    lat: z.number().optional(),
    lng: z.number().optional(),
  });

  router.post('/eval/token', (req, res) => {
    try {
      const parsed = evalTokenSchema.parse(req.body ?? {});
      const { token, user } = createEvalUserAndToken(parsed);
      res.status(201).json({ token, user });
    } catch (err) {
      handleError(res, err);
    }
  });

  // ---- Auth & Profile ----
  router.post('/auth/signup', (req, res) => {
    try {
      const schema = z.object({
        email: z.string().email(),
        password: z.string().min(6),
        name: z.string().optional(),
        diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
        allergens: z.array(z.string()).optional(),
        city: z.string().optional(),
        address: z.string().optional(),
        budget: z.number().positive().optional(),
      });
      const result = signupUser(schema.parse(req.body));
      res.status(201).json(result);
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/auth/login', (req, res) => {
    try {
      const schema = z.object({
        email: z.string().email(),
        password: z.string().min(1),
      });
      const data = schema.parse(req.body);
      res.json(loginUser(data.email, data.password));
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/auth/demo', (_req, res) => {
    try {
      res.json(loginUser('demo@twiggy.in', 'twiggy-demo-password'));
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    if (req.token) revokeSession(req.token);
    res.json({ ok: true });
  });

  router.get('/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: toPublicUser(req.user!) });
  });

  router.patch('/auth/profile', requireAuth, (req: AuthedRequest, res) => {
    try {
      const schema = z.object({
        name: z.string().min(1).max(80).optional(),
        diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).optional(),
        allergens: z.array(z.string()).optional(),
        city: z.string().optional(),
        address: z.string().min(3).max(200).optional(),
        lat: z.number().optional(),
        lng: z.number().optional(),
        budget: z.number().positive().max(100000).optional(),
      });
      const updated = updateUserProfile(req.user!.id, schema.parse(req.body));
      res.json({ user: updated });
    } catch (err) {
      handleError(res, err);
    }
  });

  // ---- Restaurants & Menus ----
  router.get('/restaurants', requireAuth, (req: AuthedRequest, res) => {
    try {
      const q = req.query;
      const restaurants = searchRestaurants(req.user!, {
        city: typeof q.city === 'string' && q.city !== 'ALL' ? q.city : undefined,
        query: typeof q.query === 'string' ? q.query : undefined,
        cuisine: typeof q.cuisine === 'string' && q.cuisine !== 'ALL' ? q.cuisine : undefined,
        veg_only: q.veg_only === 'true',
        jain_only: q.jain_only === 'true',
        open_only: q.open_only === 'true',
        respect_profile: q.respect_profile !== 'false',
        max_price: q.max_price ? Number(q.max_price) : undefined,
        max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
        min_rating: q.min_rating ? Number(q.min_rating) : undefined,
        min_spice: q.min_spice ? Number(q.min_spice) : undefined,
        max_spice: q.max_spice ? Number(q.max_spice) : undefined,
        limit: q.limit ? Number(q.limit) : 120,
      });
      res.json({ count: restaurants.length, restaurants });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/restaurants/:id', requireAuth, (req: AuthedRequest, res) => {
    try {
      const menu = getMenu(req.user!, { restaurant_id: String(req.params.id) });
      res.json(menu.restaurant);
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/restaurants/:id/menu', requireAuth, (req: AuthedRequest, res) => {
    try {
      const q = req.query;
      const menu = getMenu(req.user!, {
        restaurant_id: String(req.params.id),
        query: typeof q.query === 'string' ? q.query : undefined,
        veg_only: q.veg_only === 'true',
        jain_only: q.jain_only === 'true',
        hide_unsafe: q.hide_unsafe === 'true',
        max_price: q.max_price ? Number(q.max_price) : undefined,
        min_spice: q.min_spice ? Number(q.min_spice) : undefined,
        max_spice: q.max_spice ? Number(q.max_spice) : undefined,
      });
      res.json(menu);
    } catch (err) {
      handleError(res, err);
    }
  });

  // Security Inspector endpoint (lets reviewers compare quarantined raw text vs sanitized output)
  router.get('/security/injections', requireAuth, (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare('SELECT id, name, city, cuisine, description_raw, description_safe, injection_flags_json FROM restaurants WHERE injection_detected = 1 ORDER BY id ASC')
      .all() as Array<Record<string, unknown>>;
    res.json({
      count: rows.length,
      items: rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        city: String(r.city),
        cuisine: String(r.cuisine),
        quarantined_raw: String(r.description_raw),
        sanitized_for_mcp: String(r.description_safe),
        flags: JSON.parse(String(r.injection_flags_json ?? '[]')),
      })),
    });
  });

  router.get('/security/restaurants/:id', requireAuth, (req, res) => {
    const rest = getRestaurantRawForInspector(String(req.params.id));
    if (!rest) {
      res.status(404).json({ error: 'NOT_FOUND', message: 'Restaurant not found.' });
      return;
    }
    res.json(rest);
  });

  router.get('/dishes/search', requireAuth, (req: AuthedRequest, res) => {
    try {
      const q = req.query;
      const dishes = searchSafeDishes(req.user!, {
        city: typeof q.city === 'string' ? q.city : req.user!.city,
        query: typeof q.query === 'string' ? q.query : undefined,
        cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
        max_price: q.max_price ? Number(q.max_price) : undefined,
        max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
        min_spice: q.min_spice ? Number(q.min_spice) : undefined,
        max_spice: q.max_spice ? Number(q.max_spice) : undefined,
        veg_only: q.veg_only === 'true',
        jain_only: q.jain_only === 'true',
        open_only: q.open_only !== 'false',
        limit: q.limit ? Number(q.limit) : 20,
      });
      res.json({ count: dishes.length, dishes });
    } catch (err) {
      handleError(res, err);
    }
  });

  // ---- Cart ----
  router.get('/cart', requireAuth, (req: AuthedRequest, res) => {
    try {
      res.json({ cart: getCart(req.user!) });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/cart/items', requireAuth, (req: AuthedRequest, res) => {
    try {
      const schema = z.object({
        dish_id: z.string().min(1),
        quantity: z.number().int().min(1).max(50).default(1),
        replace_cart: z.boolean().default(false),
      });
      const data = schema.parse(req.body);
      res.json({ cart: addToCart(req.user!, data.dish_id, data.quantity, data.replace_cart) });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.patch('/cart/items/:dishId', requireAuth, (req: AuthedRequest, res) => {
    try {
      const schema = z.object({ quantity: z.number().int().min(0).max(50) });
      const data = schema.parse(req.body);
      res.json({ cart: updateCartItemQuantity(req.user!, String(req.params.dishId), data.quantity) });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.delete('/cart/items/:dishId', requireAuth, (req: AuthedRequest, res) => {
    try {
      res.json({ cart: removeCartItem(req.user!, String(req.params.dishId)) });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.delete('/cart', requireAuth, (req: AuthedRequest, res) => {
    try {
      res.json({ cart: clearCart(req.user!) });
    } catch (err) {
      handleError(res, err);
    }
  });

  // ---- Orders ----
  router.post('/orders/preview', requireAuth, (req: AuthedRequest, res) => {
    try {
      res.json(previewOrder(req.user!));
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/orders', requireAuth, (req: AuthedRequest, res) => {
    try {
      const schema = z.object({
        confirmation_id: z.string().min(1),
        confirm_high_value: z.boolean().optional(),
        notes: z.string().max(300).optional(),
      });
      const order = placeOrder(req.user!, schema.parse(req.body));
      res.status(201).json({ order });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/orders', requireAuth, (req: AuthedRequest, res) => {
    try {
      res.json({ orders: listOrders(req.user!) });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.get('/orders/:id', requireAuth, (req: AuthedRequest, res) => {
    try {
      res.json({ order: getOrderById(req.user!, String(req.params.id)) });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/orders/:id/cancel', requireAuth, (req: AuthedRequest, res) => {
    try {
      const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;
      res.json({ order: cancelOrder(req.user!, String(req.params.id), reason) });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/orders/:id/advance', requireAuth, (req: AuthedRequest, res) => {
    try {
      const existing = getOrderById(req.user!, String(req.params.id));
      const updated = advanceOrderStatus(existing.id);
      res.json({ order: updated });
    } catch (err) {
      handleError(res, err);
    }
  });

  // ---- G3: Live Order Tracking over SSE ----
  router.get('/events/stream', requireAuth, (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    send('connected', { user_id: userId, timestamp: new Date().toISOString() });

    const listener = (payload: { userId: string; order: OrderRecord }) => {
      if (payload.userId === userId) {
        send('order_update', payload.order);
      }
    };

    orderEvents.on('order_update', listener);
    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      orderEvents.off('order_update', listener);
    });
  });

  // ---- G2: Preferences & Time-of-Day Suggestions ----
  router.get('/preferences', requireAuth, (req: AuthedRequest, res) => {
    try {
      res.json(getUserPreferences(req.user!));
    } catch (err) {
      handleError(res, err);
    }
  });

  // ---- Genie Chat History & SSE Streaming ----
  router.get('/chat/history', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const rows = db
      .prepare('SELECT id, role, content, metadata_json, created_at FROM chat_messages WHERE user_id = ? ORDER BY created_at ASC LIMIT 100')
      .all(req.user!.id) as Array<Record<string, unknown>>;
    res.json({
      messages: rows.map((r) => ({
        id: String(r.id),
        role: String(r.role),
        content: String(r.content),
        metadata: r.metadata_json ? JSON.parse(String(r.metadata_json)) : {},
        created_at: String(r.created_at),
      })),
    });
  });

  router.delete('/chat/history', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    db.prepare('DELETE FROM chat_messages WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  router.post('/chat/stream', requireAuth, async (req: AuthedRequest, res) => {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    if (!message) {
      res.status(400).json({ error: 'EMPTY_MESSAGE', message: 'Please enter a message.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const send = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    const db = getDb();
    const userId = req.user!.id;
    const userMsgId = `m_${crypto.randomUUID().slice(0, 10)}`;
    const nowUser = new Date().toISOString();
    db.prepare('INSERT INTO chat_messages (id, user_id, role, content, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
      userMsgId,
      userId,
      'user',
      message,
      null,
      nowUser
    );

    const start = Date.now();
    try {
      const result = await runGenieTurn(req.user!, message, {
        onToolStart: (name, args) => send('tool_start', { name, args }),
        onToolEnd: (trace) => send('tool_end', trace),
      });

      // Stream reply chunks smoothly for responsive UX
      const words = result.reply.split(/(\s+)/);
      const chunkSize = 3;
      for (let i = 0; i < words.length; i += chunkSize) {
        const chunk = words.slice(i, i + chunkSize).join('');
        send('token', { text: chunk });
        if (i < 90) {
          await new Promise((r) => setTimeout(r, 12));
        }
      }

      if (result.cart) send('cart_update', result.cart);
      if (result.preview) send('preview', result.preview);
      if (result.order) send('order_update', result.order);

      const latencyMs = Date.now() - start;
      const assistantMsgId = `m_${crypto.randomUUID().slice(0, 10)}`;
      const metadata = {
        tool_trace: result.tool_trace,
        preview: result.preview,
        order: result.order,
        suggested_dishes: result.suggested_dishes,
        guardrail_alerts: result.guardrail_alerts,
        pending_action: result.pending_action ?? null,
        provider: result.provider,
        latency_ms: latencyMs,
        cost_usd: result.cost_usd,
      };
      db.prepare('INSERT INTO chat_messages (id, user_id, role, content, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
        assistantMsgId,
        userId,
        'assistant',
        result.reply,
        JSON.stringify(metadata),
        new Date().toISOString()
      );

      send('done', {
        id: assistantMsgId,
        content: result.reply,
        metadata,
      });
    } catch (err) {
      send('error', { message: err instanceof Error ? err.message : 'Genie encountered an error.' });
    } finally {
      res.end();
    }
  });

  // ---- Bonus: Group Orders ----
  router.post('/group-orders', requireAuth, (req: AuthedRequest, res) => {
    try {
      const schema = z.object({
        restaurant_id: z.string().min(1),
        title: z.string().max(100).optional(),
      });
      const data = schema.parse(req.body);
      res.status(201).json({ group_order: createGroupOrder(req.user!, data.restaurant_id, data.title) });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Public read & friend-add endpoints for shareable group links
  router.get('/group-orders/:code', (req, res) => {
    try {
      res.json({ group_order: getGroupOrder(String(req.params.code)) });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/group-orders/:code/items', (req, res) => {
    try {
      const schema = z.object({
        member_name: z.string().min(1).max(40),
        dish_id: z.string().min(1),
        quantity: z.number().int().min(1).max(20).default(1),
      });
      const data = schema.parse(req.body);
      res.status(201).json({
        group_order: addGroupOrderItem(String(req.params.code), data.member_name, data.dish_id, data.quantity),
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  router.post('/group-orders/:code/import-to-cart', requireAuth, (req: AuthedRequest, res) => {
    try {
      res.json(importGroupOrderToCart(req.user!, String(req.params.code)));
    } catch (err) {
      handleError(res, err);
    }
  });

  return router;
}
