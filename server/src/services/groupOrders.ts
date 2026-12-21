import crypto from 'node:crypto';
import { getDb } from '../db/index.js';
import type { UserRecord } from '../types.js';
import { addToCart, CommerceError, getCart } from './commerce.js';

export interface GroupOrderView {
  code: string;
  title: string;
  host_name: string;
  restaurant_id: string;
  restaurant_name: string;
  city: string;
  status: string;
  created_at: string;
  items: Array<{
    id: string;
    member_name: string;
    dish_id: string;
    dish_name: string;
    unit_price: number;
    quantity: number;
    line_total: number;
    added_at: string;
  }>;
  total: number;
  member_count: number;
}

export function createGroupOrder(user: UserRecord, restaurantId: string, title?: string): GroupOrderView {
  const db = getDb();
  const rest = db
    .prepare('SELECT id, name, city, is_open FROM restaurants WHERE UPPER(id) = UPPER(?)')
    .get(restaurantId) as { id: string; name: string; city: string; is_open: number } | undefined;

  if (!rest) {
    throw new CommerceError(`Restaurant "${restaurantId}" not found.`, 404, 'RESTAURANT_NOT_FOUND');
  }
  if (!rest.is_open) {
    throw new CommerceError(`${rest.name} is closed and cannot start a group order.`, 400, 'RESTAURANT_CLOSED');
  }

  const code = crypto.randomBytes(3).toString('hex').toUpperCase();
  const now = new Date().toISOString();
  const safeTitle = title?.trim() || `${user.name}'s Order at ${rest.name}`;

  db.prepare(`
    INSERT INTO group_orders (code, host_user_id, host_name, restaurant_id, restaurant_name, city, title, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)
  `).run(code, user.id, user.name, rest.id, rest.name, rest.city, safeTitle, now);

  return getGroupOrder(code);
}

export function getGroupOrder(code: string): GroupOrderView {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM group_orders WHERE UPPER(code) = UPPER(?)')
    .get(code) as Record<string, unknown> | undefined;

  if (!row) {
    throw new CommerceError(`Group order "${code}" not found.`, 404, 'GROUP_ORDER_NOT_FOUND');
  }

  const itemRows = db
    .prepare('SELECT * FROM group_order_items WHERE group_code = ? ORDER BY added_at ASC')
    .all(String(row.code)) as Array<Record<string, unknown>>;

  const items = itemRows.map((i) => ({
    id: String(i.id),
    member_name: String(i.member_name),
    dish_id: String(i.dish_id),
    dish_name: String(i.dish_name),
    unit_price: Number(i.unit_price),
    quantity: Number(i.quantity),
    line_total: Number(i.unit_price) * Number(i.quantity),
    added_at: String(i.added_at),
  }));

  const members = new Set(items.map((i) => i.member_name));
  const total = items.reduce((sum, i) => sum + i.line_total, 0);

  return {
    code: String(row.code),
    title: String(row.title),
    host_name: String(row.host_name),
    restaurant_id: String(row.restaurant_id),
    restaurant_name: String(row.restaurant_name),
    city: String(row.city),
    status: String(row.status),
    created_at: String(row.created_at),
    items,
    total,
    member_count: Math.max(1, members.size),
  };
}

export function addGroupOrderItem(
  code: string,
  memberName: string,
  dishId: string,
  quantity = 1
): GroupOrderView {
  const db = getDb();
  const group = getGroupOrder(code);
  if (group.status !== 'OPEN') {
    throw new CommerceError('This group order is closed.', 400, 'GROUP_ORDER_CLOSED');
  }

  const dish = db
    .prepare('SELECT id, name, restaurant_id, price FROM dishes WHERE UPPER(id) = UPPER(?)')
    .get(dishId) as { id: string; name: string; restaurant_id: string; price: number } | undefined;

  if (!dish) {
    throw new CommerceError(`Dish "${dishId}" not found.`, 404, 'DISH_NOT_FOUND');
  }
  if (dish.restaurant_id !== group.restaurant_id) {
    throw new CommerceError(
      `Dish must belong to ${group.restaurant_name} (${group.restaurant_id}).`,
      400,
      'WRONG_RESTAURANT'
    );
  }

  const id = `gi_${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO group_order_items (id, group_code, member_name, dish_id, dish_name, unit_price, quantity, added_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, group.code, memberName.trim() || 'Guest', dish.id, dish.name, dish.price, Math.max(1, Math.min(20, Math.floor(quantity))), now);

  return getGroupOrder(group.code);
}

export function importGroupOrderToCart(user: UserRecord, code: string) {
  const group = getGroupOrder(code);
  const added: string[] = [];
  const skipped: Array<{ dish_id: string; dish_name: string; member_name: string; reason: string }> = [];

  for (const item of group.items) {
    try {
      addToCart(user, item.dish_id, item.quantity, added.length === 0);
      added.push(`${item.quantity}x ${item.dish_name} (${item.member_name})`);
    } catch (err) {
      skipped.push({
        dish_id: item.dish_id,
        dish_name: item.dish_name,
        member_name: item.member_name,
        reason: err instanceof Error ? err.message : 'Blocked by guardrail',
      });
    }
  }

  return {
    cart: getCart(user),
    added,
    skipped,
  };
}
