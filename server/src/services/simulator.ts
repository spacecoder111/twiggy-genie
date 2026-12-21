import { getDb } from '../db/index.js';
import { advanceOrderStatus } from './commerce.js';

let timer: NodeJS.Timeout | null = null;

export function startOrderSimulator(): void {
  if (timer) return;
  const intervalMs = Math.max(3000, Number(process.env.ORDER_SIMULATOR_INTERVAL_MS ?? 10000));
  timer = setInterval(() => {
    try {
      const db = getDb();
      const active = db
        .prepare(
          `SELECT id, updated_at, status FROM orders
           WHERE status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY')`
        )
        .all() as Array<{ id: string; updated_at: string; status: string }>;

      const now = Date.now();
      for (const row of active) {
        const elapsed = now - new Date(row.updated_at).getTime();
        if (elapsed >= intervalMs - 500) {
          advanceOrderStatus(row.id);
        }
      }
    } catch (err) {
      console.error('[simulator] tick error:', err);
    }
  }, Math.min(intervalMs, 5000));

  timer.unref();
  console.log(`[simulator] Order lifecycle simulator running (step interval: ${intervalMs}ms)`);
}

export function stopOrderSimulator(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}
