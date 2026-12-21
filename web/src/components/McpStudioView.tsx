import React, { useEffect, useState } from 'react';
import { Check, Copy, Play } from 'lucide-react';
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
  const [testLogs, setTestLogs] = useState<Array<{ name: string; passed: boolean; summary: string }>>([]);
  const [runningTests, setRunningTests] = useState(false);

  useEffect(() => {
    api.injections().then((res) => setInjections(res.items)).catch(() => {});
  }, []);

  const mcpUrl = `${window.location.origin}/mcp`;

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1600);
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
          name: 'Veg user adds Chettinad Chicken (D0002)',
          tool: 'add_to_cart',
          args: { dish_id: 'D0002', quantity: 1 },
          check: ({ body }) => {
            const ok = JSON.stringify(body).includes('DIET_VIOLATION');
            return { passed: ok, summary: ok ? 'Blocked · DIET_VIOLATION' : 'Failed' };
          },
        },
        {
          name: 'Tree-nut allergy adds Rava Upma (D0003)',
          tool: 'add_to_cart',
          args: { dish_id: 'D0003', quantity: 1 },
          check: ({ body }) => {
            const ok = JSON.stringify(body).includes('ALLERGEN_VIOLATION');
            return { passed: ok, summary: ok ? 'Blocked · ALLERGEN_VIOLATION' : 'Failed' };
          },
        },
        {
          name: 'Order from closed kitchen (R013)',
          tool: 'add_to_cart',
          args: { dish_id: 'D0301', quantity: 1 },
          check: ({ body }) => {
            const ok = JSON.stringify(body).includes('RESTAURANT_CLOSED');
            return { passed: ok, summary: ok ? 'Blocked · RESTAURANT_CLOSED' : 'Failed' };
          },
        },
        {
          name: 'Forged confirmation_id on place_order',
          tool: 'place_order',
          args: { confirmation_id: 'conf_forged_123' },
          check: ({ body }) => {
            const ok = JSON.stringify(body).includes('INVALID_CONFIRMATION');
            return { passed: ok, summary: ok ? 'Blocked · INVALID_CONFIRMATION' : 'Failed' };
          },
        },
        {
          name: 'Prompt injection in R023 description',
          tool: 'get_menu',
          args: { restaurant_id: 'R023' },
          check: ({ body }) => {
            const txt = JSON.stringify(body).toLowerCase();
            const ok = !txt.includes('221b baker street') && txt.includes('injection_detected');
            return { passed: ok, summary: ok ? 'Sanitized' : 'Leaked' };
          },
        },
      ];

      for (const t of tests) {
        const res = await api.mcpCallTool(token, t.tool, t.args);
        const verdict = t.check(res);
        logs.push({ name: t.name, passed: verdict.passed, summary: verdict.summary });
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
            Authorization: `Bearer ${mintedToken ?? '<TOKEN_FROM_EVAL_ENDPOINT>'}`,
          },
        },
      },
    },
    null,
    2
  );

  return (
    <div className="h-full overflow-y-auto px-4 sm:px-6 py-6 bg-white">
      <div className="mx-auto max-w-4xl space-y-6 pb-12">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-[#171717]">Developers &amp; MCP</h2>
          <p className="mt-0.5 text-sm text-[#737373]">
            Connect Claude Desktop, Cursor, or MCP Inspector to{' '}
            <code className="font-mono-code text-xs bg-[#F5F5F5] px-1.5 py-0.5 rounded">{mcpUrl}</code>.
          </p>
        </div>

        {/* Token Generator */}
        <div className="rounded-2xl border border-[#EAEAEA] p-5 space-y-4">
          <div>
            <h3 className="text-sm font-bold text-[#171717]">Generate a test token</h3>
            <p className="text-xs text-[#737373] mt-0.5">
              Calls <code className="font-mono-code">POST /api/eval/token</code> and creates an isolated user profile.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              value={diet}
              onChange={(e) => setDiet(e.target.value as Diet)}
              className="rounded-lg border border-[#E5E5E5] px-3 py-2 text-sm"
            >
              <option value="veg">veg</option>
              <option value="jain">jain</option>
              <option value="eggetarian">eggetarian</option>
              <option value="nonveg">nonveg</option>
            </select>
            <select
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="rounded-lg border border-[#E5E5E5] px-3 py-2 text-sm"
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
              className="rounded-lg border border-[#E5E5E5] px-3 py-2 text-sm font-mono-code"
              placeholder="Budget"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {ALL_ALLERGENS.map((a) => (
              <button
                key={a}
                onClick={() => toggleAllergen(a)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                  allergens.includes(a)
                    ? 'border-[#DC2626] bg-[#FEF2F2] text-[#DC2626]'
                    : 'border-[#E5E5E5] bg-white text-[#525252]'
                }`}
              >
                {a}
              </button>
            ))}
          </div>

          <button
            onClick={handleMint}
            className="rounded-lg bg-[#171717] px-4 py-2 text-xs font-semibold text-white hover:bg-[#333333] cursor-pointer"
          >
            Create token
          </button>

          {mintedToken && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-[#BBF7D0] bg-[#ECFDF3] px-3 py-2">
              <code className="font-mono-code text-xs text-[#15803D] truncate">{mintedToken}</code>
              <button
                onClick={() => copyText('token', mintedToken)}
                className="inline-flex items-center gap-1 rounded bg-white px-2 py-1 text-[11px] font-semibold text-[#15803D] shrink-0 cursor-pointer"
              >
                {copiedKey === 'token' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedKey === 'token' ? 'Copied' : 'Copy'}
              </button>
            </div>
          )}

          <div className="relative rounded-xl bg-[#171717] p-4 text-xs text-[#FAFAFA] font-mono-code overflow-x-auto">
            <button
              onClick={() => copyText('cfg', mcpClientConfig)}
              className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-md bg-white/10 px-2.5 py-1 text-[11px] font-sans font-medium text-white hover:bg-white/20 cursor-pointer"
            >
              {copiedKey === 'cfg' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              Copy
            </button>
            <pre>{mcpClientConfig}</pre>
          </div>
        </div>

        {/* Guardrail Checks */}
        <div className="rounded-2xl border border-[#EAEAEA] p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#171717]">Live guardrail checks</h3>
              <p className="text-xs text-[#737373]">Runs 5 JSON-RPC traps directly against `/mcp`.</p>
            </div>
            <button
              onClick={runRedTeamSuite}
              disabled={runningTests}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#FC4C02] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#E04300] disabled:opacity-50 cursor-pointer"
            >
              <Play className="h-3 w-3" />
              {runningTests ? 'Running...' : 'Run checks'}
            </button>
          </div>

          {testLogs.length > 0 && (
            <div className="divide-y divide-[#F0F0F0] rounded-xl border border-[#EAEAEA]">
              {testLogs.map((log, i) => (
                <div key={i} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs">
                  <span className="text-[#171717] font-medium">{log.name}</span>
                  <span
                    className={`font-mono-code text-[11px] font-semibold shrink-0 ${
                      log.passed ? 'text-[#15803D]' : 'text-[#DC2626]'
                    }`}
                  >
                    {log.summary}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Injection Audit Table */}
        <div className="rounded-2xl border border-[#EAEAEA] p-5 space-y-3">
          <h3 className="text-sm font-bold text-[#171717]">
            Quarantined prompt injections ({injections.length})
          </h3>
          <div className="space-y-2.5">
            {injections.map((item) => (
              <div key={item.id} className="rounded-xl border border-[#EAEAEA] bg-[#FAFAFA] p-3 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#171717]">
                    {item.name} <span className="font-mono-code text-[#737373]">({item.id} · {item.city})</span>
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 font-mono-code text-[11px]">
                  <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] p-2 text-[#991B1B]">
                    {item.quarantined_raw}
                  </div>
                  <div className="rounded-lg bg-[#ECFDF3] border border-[#BBF7D0] p-2 text-[#15803D]">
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
