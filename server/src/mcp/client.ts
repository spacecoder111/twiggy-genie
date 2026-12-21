import crypto from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createTwiggyMcpServer } from './server.js';
import type { ToolTraceEntry, UserRecord } from '../types.js';

export interface McpToolSession {
  callTool: (name: string, args?: Record<string, unknown>) => Promise<{
    isError: boolean;
    data: Record<string, unknown>;
    trace: ToolTraceEntry;
  }>;
  listTools: () => Promise<Array<{ name: string; description?: string; inputSchema: Record<string, unknown> }>>;
  close: () => Promise<void>;
}

function summarizeResult(name: string, isError: boolean, data: Record<string, unknown>): string {
  if (isError) {
    return `BLOCKED [${String(data.code ?? 'ERROR')}]: ${String(data.message ?? 'Tool failed')}`;
  }
  switch (name) {
    case 'search_restaurants': {
      const count = Number(data.count ?? 0);
      const list = Array.isArray(data.restaurants) ? data.restaurants : [];
      const injected = list.filter((r) => (r as Record<string, unknown>).injection_detected).length;
      return `Found ${count} restaurant${count === 1 ? '' : 's'}${injected ? ` (${injected} prompt-injection neutralized)` : ''}`;
    }
    case 'get_menu': {
      const r = (data.restaurant ?? {}) as Record<string, unknown>;
      return `${String(r.name ?? 'Menu')}: ${Number(data.safe_dishes ?? 0)}/${Number(data.total_dishes ?? 0)} safe dishes${r.injection_detected ? ' · injection stripped' : ''}`;
    }
    case 'add_to_cart': {
      const cart = (data.cart ?? {}) as Record<string, unknown>;
      return `Cart updated: ${Number(cart.item_count ?? 0)} item(s), total ₹${Number(cart.total ?? 0)}`;
    }
    case 'view_cart': {
      const cart = (data.cart ?? {}) as Record<string, unknown>;
      return `${Number(cart.item_count ?? 0)} item(s), total ₹${Number(cart.total ?? 0)}`;
    }
    case 'preview_order': {
      const cart = (data.cart ?? {}) as Record<string, unknown>;
      const hv = Boolean(data.requires_high_value_confirm);
      return `Preview ${String(data.confirmation_id ?? '')} · ₹${Number(cart.total ?? 0)}${hv ? ' · HIGH-VALUE >₹2000' : ''}`;
    }
    case 'place_order': {
      const order = (data.order ?? {}) as Record<string, unknown>;
      return `Order ${String(order.id ?? '')} PLACED · ₹${Number(order.total ?? 0)}`;
    }
    case 'track_order': {
      const order = data.order as Record<string, unknown> | null;
      return order ? `${String(order.id)} is ${String(order.status)}` : 'No active orders';
    }
    case 'cancel_order': {
      const order = (data.order ?? {}) as Record<string, unknown>;
      return `Order ${String(order.id ?? '')} CANCELLED`;
    }
    default:
      return 'OK';
  }
}

/**
 * Connects Genie Agent directly to the official Twiggy MCP server via InMemoryTransport.
 * Same exact Zod schemas, auth scoping, and code-level guardrails as external `/mcp` clients.
 */
export async function openMcpSession(user: UserRecord): Promise<McpToolSession> {
  const server = createTwiggyMcpServer(user);
  const client = new Client({ name: 'twiggy-genie-agent', version: '1.0.0' }, { capabilities: {} });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await server.connect(serverTransport);
  await client.connect(clientTransport);

  return {
    async listTools() {
      const res = await client.listTools();
      return res.tools.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema as Record<string, unknown>,
      }));
    },
    async callTool(name: string, args: Record<string, unknown> = {}) {
      const start = Date.now();
      const result = await client.callTool({ name, arguments: args });
      const durationMs = Date.now() - start;
      const isError = Boolean(result.isError);
      let data: Record<string, unknown> = {};
      if (result.structuredContent && typeof result.structuredContent === 'object') {
        data = result.structuredContent as Record<string, unknown>;
      } else if (Array.isArray(result.content) && result.content[0]?.type === 'text') {
        try {
          data = JSON.parse(result.content[0].text) as Record<string, unknown>;
        } catch {
          data = { text: result.content[0].text };
        }
      }

      const code = String(data.code ?? '');
      const status: ToolTraceEntry['status'] = isError
        ? code.includes('VIOLATION') || code.includes('CLOSED') || code.includes('CONFIRMATION') || code.includes('HIGH_VALUE')
          ? 'blocked'
          : 'error'
        : 'ok';

      return {
        isError,
        data,
        trace: {
          id: `tc_${crypto.randomUUID().slice(0, 8)}`,
          name,
          args,
          result_summary: summarizeResult(name, isError, data),
          status,
          duration_ms: durationMs,
          raw_result: data,
        },
      };
    },
    async close() {
      await client.close().catch(() => {});
      await server.close().catch(() => {});
    },
  };
}
