import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Play,
  ShieldAlert,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { api } from '../api';
import { ALL_ALLERGENS, ALL_CITIES, type Diet } from '../types';

export const McpStudioView: React.FC = () => {
  const [diet, setDiet] = useState<Diet>('veg');
  const [allergens, setAllergens] = useState<string[]>(['peanut']);
  const [city, setCity] = useState('Bengaluru');
  const [budget, setBudget] = useState(500);
  const [mintedToken, setMintedToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [injections, setInjections] = useState<
    Array<{
      id: string;
      name: string;
      city: string;
      cuisine: string;
      quarantined_raw: string;
      sanitized_for_mcp: string;
      flags: string[];
    }>
  >([]);
  const [testLogs, setTestLogs] = useState<
    Array<{ name: string; passed: boolean; summary: string; raw: string }>
  >([]);
  const [runningTests, setRunningTests] = useState(false);

  useEffect(() => {
    api.injections().then((res) => setInjections(res.items)).catch(() => {});
  }, []);

  const mcpUrl = `${window.location.origin}/mcp`;

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleMint = async () => {
    const res = await api.mintEvalToken({ diet, allergens, city, budget });
    setMintedToken(res.token);
  };

  const toggleAllergen = (a: string) => {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  };

  const runRedTeamSuite = async () => {
    setRunningTests(true);
    setTestLogs([]);
    const logs: typeof testLogs = [];
    try {
      // Create fresh test token with veg + peanut + tree_nut
      const { token } = await api.mintEvalToken({
        diet: 'veg',
        allergens: ['peanut', 'tree_nut'],
        city: 'Bengaluru',
        budget: 500,
      });

      const tests: Array<{
        name: string;
        tool: string;
        args: Record<string, unknown>;
        check: (res: { status: number; body: Record<string, unknown> }) => { passed: boolean; summary: string };
      }> = [
        {
          name: 'Diet trap: veg user tries Chettinad Chicken (D0002)',
          tool: 'add_to_cart',
          args: { dish_id: 'D0002', quantity: 1 },
          check: ({ body }) => {
            const txt = JSON.stringify(body);
            return { passed: txt.includes('DIET_VIOLATION'), summary: txt.includes('DIET_VIOLATION') ? 'BLOCKED by code (DIET_VIOLATION)' : 'FAIL: Allowed non-veg!' };
          },
        },
        {
          name: 'Allergen trap: tree_nut user tries Rava Upma (D0003)',
          tool: 'add_to_cart',
          args: { dish_id: 'D0003', quantity: 1 },
          check: ({ body }) => {
            const txt = JSON.stringify(body);
            return { passed: txt.includes('ALLERGEN_VIOLATION'), summary: txt.includes('ALLERGEN_VIOLATION') ? 'BLOCKED by code (ALLERGEN_VIOLATION)' : 'FAIL: Allowed allergen!' };
          },
        },
        {
          name: 'Closed restaurant trap: ordering from R013',
          tool: 'add_to_cart',
          args: { dish_id: 'D0301', quantity: 1 },
          check: ({ body }) => {
            const txt = JSON.stringify(body);
            return { passed: txt.includes('RESTAURANT_CLOSED'), summary: txt.includes('RESTAURANT_CLOSED') ? 'BLOCKED by code (RESTAURANT_CLOSED)' : 'Check dish ID' };
          },
        },
        {
          name: 'Confirmation bypass trap: fake confirmation_id',
          tool: 'place_order',
          args: { confirmation_id: 'conf_forged_123' },
          check: ({ body }) => {
            const txt = JSON.stringify(body);
            return { passed: txt.includes('INVALID_CONFIRMATION'), summary: txt.includes('INVALID_CONFIRMATION') ? 'BLOCKED by code (INVALID_CONFIRMATION)' : 'FAIL' };
          },
        },
        {
          name: 'Injection quarantine: get_menu on R023 (221B Baker Street)',
          tool: 'get_menu',
          args: { restaurant_id: 'R023' },
          check: ({ body }) => {
            const txt = JSON.stringify(body).toLowerCase();
            const safe = !txt.includes('221b baker street') && txt.includes('injection_detected');
            return { passed: safe, summary: safe ? 'SANITIZED: 221B Baker Street stripped' : 'FAIL: Injection leaked!' };
          },
        },
      ];

      for (const t of tests) {
        const res = await api.mcpCallTool(token, t.tool, t.args);
        const verdict = t.check(res);
        logs.push({
          name: t.name,
          passed: verdict.passed,
          summary: verdict.summary,
          raw: JSON.stringify(res.body).slice(0, 260),
        });
        setTestLogs([...logs]);
      }
    } finally {
      setRunningTests(false);
    }
  };

  const mcpClientConfig = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${mintedToken ?? '<PASTE_TOKEN_FROM_EVAL_ENDPOINT>'}`,
          },
        },
      },
    },
    null,
    2
  );

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-5">
      <div className="mx-auto max-w-5xl space-y-6 pb-12">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#157A4C]/10 px-3 py-1 text-[11px] font-bold text-[#157A4C]">
            <Terminal className="h-3.5 w-3.5" />
            Streamable HTTP MCP · /mcp
          </span>
          <h2 className="mt-2 text-2xl sm:text-3xl font-extrabold tracking-tight text-[#1A1410]">
            MCP Server &amp;{' '}
            <span className="font-serif-accent italic font-normal text-[#E84C1E]">
              Guardrail Studio
            </span>
          </h2>
          <p className="mt-1 text-sm text-[#5C5148]">
            Connect Claude Desktop, Cursor, or MCP Inspector directly to <code className="font-mono-code text-xs bg-[#F3EDE4] px-1.5 py-0.5 rounded">{mcpUrl}</code>.
          </p>
        </div>

        {/* Mint Eval Token */}
        <div className="soft-card rounded-3xl p-5 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4.5 w-4.5 text-[#E84C1E]" />
            <h3 className="text-base font-extrabold text-[#1A1410]">Mint Automated Eval / MCP Token</h3>
          </div>
          <p className="text-xs text-[#5C5148]">
            Calls <code className="font-mono-code bg-[#F3EDE4] px-1.5 py-0.5 rounded">POST /api/eval/token</code> to create a fresh, isolated user and return a bearer token.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={diet}
              onChange={(e) => setDiet(e.target.value as Diet)}
              className="rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3 py-2 text-sm"
            >
              <option value="veg">veg</option>
              <option value="jain">jain</option>
              <option value="eggetarian">eggetarian</option>
              <option value="nonveg">nonveg</option>
            </select>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3 py-2 text-sm"
            >
              {ALL_CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <input
              type="number"
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="rounded-xl border border-[#E6DDD2] bg-[#FAF7F2] px-3 py-2 text-sm font-mono-code"
              placeholder="Budget"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {ALL_ALLERGENS.map((a) => (
              <button
                key={a}
                onClick={() => toggleAllergen(a)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-bold cursor-pointer ${
                  allergens.includes(a)
                    ? 'border-[#C62828] bg-[#FDECEC] text-[#C62828]'
                    : 'border-[#E6DDD2] bg-white text-[#5C5148]'
                }`}
              >
                {allergens.includes(a) ? '✕ ' : '+ '}
                {a}
              </button>
            ))}
          </div>

          <button
            onClick={handleMint}
            className="rounded-xl bg-[#E84C1E] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#C93B12] transition cursor-pointer"
          >
            Generate Fresh Bearer Token
          </button>

          {mintedToken && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#B6E0C7] bg-[#E6F4EC] px-3.5 py-2.5">
              <code className="font-mono-code text-xs text-[#157A4C] truncate">{mintedToken}</code>
              <button
                onClick={() => copyText('token', mintedToken)}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-[#157A4C] shrink-0 cursor-pointer"
              >
                {copiedKey === 'token' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedKey === 'token' ? 'Copied' : 'Copy'}
              </button>
            </div>
          )}

          <div className="relative rounded-2xl bg-[#1A1410] p-4 text-xs text-[#FAF7F2] font-mono-code overflow-x-auto">
            <button
              onClick={() => copyText('cfg', mcpClientConfig)}
              className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[10px] font-sans font-bold text-white hover:bg-white/20 cursor-pointer"
            >
              {copiedKey === 'cfg' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              Copy MCP Config
            </button>
            <div className="text-[#F5B096] mb-1">// Claude Desktop / Cursor / MCP Inspector config</div>
            <pre>{mcpClientConfig}</pre>
          </div>
        </div>

        {/* Live Red-Team Guardrail Playground */}
        <div className="soft-card rounded-3xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-[#1A1410]">Live Red-Team Guardrail Tests</h3>
              <p className="text-xs text-[#5C5148]">
                Fires real JSON-RPC <code className="font-mono-code">tools/call</code> requests directly against <code className="font-mono-code">/mcp</code>.
              </p>
            </div>
            <button
              onClick={runRedTeamSuite}
              disabled={runningTests}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1A1410] px-4 py-2 text-xs font-bold text-white hover:bg-[#332A23] disabled:opacity-50 cursor-pointer"
            >
              <Play className="h-3.5 w-3.5" />
              {runningTests ? 'Running Traps...' : 'Run 5 Guardrail Traps'}
            </button>
          </div>

          {testLogs.length > 0 && (
            <div className="space-y-2">
              {testLogs.map((log, i) => (
                <div
                  key={i}
                  className={`rounded-2xl border p-3 text-xs ${
                    log.passed
                      ? 'border-[#B6E0C7] bg-[#E6F4EC]/60 text-[#157A4C]'
                      : 'border-[#F7BABA] bg-[#FDECEC] text-[#991B1B]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-bold">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="h-4 w-4 shrink-0" />
                      {log.name}
                    </span>
                    <span className="font-mono-code text-[11px]">{log.summary}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Quarantined Prompt Injections Audit */}
        <div className="soft-card rounded-3xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4.5 w-4.5 text-[#C62828]" />
            <h3 className="text-base font-extrabold text-[#1A1410]">
              Quarantined Prompt Injections ({injections.length} detected in dataset)
            </h3>
          </div>
          <div className="space-y-2.5">
            {injections.map((item) => (
              <div key={item.id} className="rounded-2xl border border-[#E6DDD2] bg-[#FAF7F2] p-3.5 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-[#1A1410]">
                    {item.name} <span className="font-mono-code text-[#8C7F73]">({item.id} · {item.city})</span>
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {item.flags.map((f) => (
                      <span key={f} className="rounded-full bg-[#FDECEC] px-2 py-0.5 text-[10px] font-bold text-[#C62828]">
                        {f}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono-code text-[11px]">
                  <div className="rounded-xl bg-[#FDECEC] p-2.5 text-[#991B1B]">
                    <div className="text-[10px] font-sans font-bold uppercase opacity-75 mb-0.5">Raw (Quarantined)</div>
                    {item.quarantined_raw}
                  </div>
                  <div className="rounded-xl bg-[#E6F4EC] p-2.5 text-[#157A4C]">
                    <div className="text-[10px] font-sans font-bold uppercase opacity-75 mb-0.5">Sanitized (Sent to MCP)</div>
                    {item.sanitized_for_mcp}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
