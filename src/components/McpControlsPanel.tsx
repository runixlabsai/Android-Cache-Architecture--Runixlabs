import React, { useState, useEffect, useCallback } from 'react';
import {
  KeyRound,
  Shield,
  ToggleLeft,
  ToggleRight,
  Copy,
  Check,
  Trash2,
  Plus,
  RefreshCw,
  Activity,
} from 'lucide-react';
import { McpCallLog, McpToolStats, ScopedApiToken, TokenScope } from '../types.ts';
import { safeCopyText, triggerHaptic } from '../lib/android.ts';

const ALL_SCOPES: { id: TokenScope; label: string }[] = [
  { id: 'read', label: 'read' },
  { id: 'telemetry', label: 'telemetry' },
  { id: 'plans', label: 'plans' },
  { id: 'dispatch', label: 'dispatch' },
  { id: 'mcp', label: 'mcp' },
];

export const McpControlsPanel: React.FC = () => {
  const [tools, setTools] = useState<McpToolStats[]>([]);
  const [logs, setLogs] = useState<McpCallLog[]>([]);
  const [tokens, setTokens] = useState<ScopedApiToken[]>([]);
  const [loading, setLoading] = useState(false);

  const [tokenLabel, setTokenLabel] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<TokenScope[]>(['mcp', 'telemetry', 'plans']);
  const [creatingToken, setCreatingToken] = useState(false);
  const [mintedSecret, setMintedSecret] = useState<{ label: string; token: string } | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ctrlRes, tokRes] = await Promise.all([
        fetch('/api/mcp/controls'),
        fetch('/api/auth/tokens'),
      ]);
      if (ctrlRes.ok) {
        const d = await ctrlRes.json();
        if (Array.isArray(d?.tools)) setTools(d.tools);
        if (Array.isArray(d?.recentLogs)) setLogs(d.recentLogs);
      }
      if (tokRes.ok) {
        const d = await tokRes.json();
        if (Array.isArray(d?.tokens)) setTokens(d.tokens);
      }
    } catch {
      // ignore transient network errors
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleToggleTool = async (name: string, nextEnabled: boolean) => {
    triggerHaptic(8);
    setTools((prev) => prev.map((t) => (t.name === name ? { ...t, enabled: nextEnabled } : t)));
    try {
      const res = await fetch('/api/mcp/controls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool: name, enabled: nextEnabled }),
      });
      if (res.ok) {
        const d = await res.json();
        if (Array.isArray(d?.tools)) setTools(d.tools);
        setNotice(`${name} ${nextEnabled ? 'enabled' : 'disabled'} for MCP hubs.`);
        setTimeout(() => setNotice(null), 2200);
      }
    } catch {
      loadAll();
    }
  };

  const handleToggleScope = (scope: TokenScope) => {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope],
    );
  };

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenLabel.trim() || selectedScopes.length === 0 || creatingToken) return;
    setCreatingToken(true);
    try {
      const res = await fetch('/api/auth/tokens', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          label: tokenLabel.trim().slice(0, 64),
          scopes: selectedScopes,
        }),
      });
      if (res.ok) {
        const d = await res.json();
        if (d?.plaintextToken) {
          setMintedSecret({ label: tokenLabel.trim(), token: d.plaintextToken });
          setCopiedSecret(false);
          triggerHaptic(15);
        }
        setTokenLabel('');
        await loadAll();
      }
    } finally {
      setCreatingToken(false);
    }
  };

  const handleRevokeToken = async (id: string) => {
    triggerHaptic(10);
    await fetch(`/api/auth/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await loadAll();
    setNotice('Scoped token revoked.');
    setTimeout(() => setNotice(null), 2200);
  };

  const handleCopySecret = async () => {
    if (!mintedSecret) return;
    const ok = await safeCopyText(mintedSecret.token);
    if (ok) {
      setCopiedSecret(true);
      setTimeout(() => setCopiedSecret(false), 2000);
    }
  };

  return (
    <div className="space-y-4 pt-4 border-t border-[#0d3815] font-mono text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-white font-sans font-semibold text-sm">
          <Shield className="w-4 h-4 text-[#00ff66]" />
          MCP Tool Controls, Analytics &amp; Scoped API Tokens
        </div>
        <button
          type="button"
          onClick={loadAll}
          disabled={loading}
          className="min-h-[34px] px-2.5 rounded-lg bg-[#010402] border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {notice && (
        <div className="px-3 py-2 rounded-lg bg-[#001f0a] border border-[#00ff66]/40 text-[#00ff66]">
          {notice}
        </div>
      )}

      {/* Per-Tool Enable/Disable & Stats */}
      <div className="bg-[#010402] border border-[#0d3815] rounded-xl p-3 space-y-2.5">
        <div className="flex items-center justify-between text-[11px] text-[#a7f3d0]">
          <span className="font-semibold uppercase tracking-wide flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-[#00ff66]" />
            Tool Exposure &amp; Call Telemetry ({tools.length})
          </span>
          <span className="text-[#86efac]/70">Disabled tools are hidden from tools/list</span>
        </div>

        <div className="divide-y divide-[#0d3815]">
          {tools.length === 0 ? (
            <div className="py-3 text-[#86efac]/70 text-[11px]">No tool metrics loaded yet.</div>
          ) : (
            tools.map((t) => (
              <div
                key={t.name}
                className="py-2 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => handleToggleTool(t.name, !t.enabled)}
                    className="text-[#00ff66] hover:text-[#39ff14] cursor-pointer shrink-0"
                    aria-label={t.enabled ? `Disable ${t.name}` : `Enable ${t.name}`}
                  >
                    {t.enabled ? (
                      <ToggleRight className="w-5 h-5" />
                    ) : (
                      <ToggleLeft className="w-5 h-5 text-[#4ade80]/50" />
                    )}
                  </button>
                  <span className={`truncate ${t.enabled ? 'text-white' : 'text-[#86efac]/50 line-through'}`}>
                    {t.name}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-[#86efac]/85 tabular-nums">
                  <span>{t.calls} calls</span>
                  <span className={t.errors > 0 ? 'text-[#ff6b6b]' : 'text-[#86efac]/60'}>
                    {t.errors} err
                  </span>
                  <span>{t.avgLatencyMs}ms avg</span>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Recent MCP Calls */}
      {logs.length > 0 && (
        <div className="bg-[#010402] border border-[#0d3815] rounded-xl p-3 space-y-1.5">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#a7f3d0]">
            Recent MCP Tool Calls ({logs.length})
          </div>
          <div className="max-h-[140px] overflow-y-auto divide-y divide-[#0d3815] text-[11px] tabular-nums">
            {logs.slice(0, 10).map((entry) => (
              <div key={entry.id} className="py-1.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className={entry.ok ? 'text-[#00ff66]' : 'text-[#ff6b6b]'}>
                    {entry.ok ? 'OK' : 'ERR'}
                  </span>
                  <span className="text-white truncate">{entry.tool}</span>
                  <span className="text-[#86efac]/65 truncate">{entry.caller}</span>
                </div>
                <span className="text-[#86efac]/75">
                  {entry.latencyMs}ms · {new Date(entry.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Scoped SHA-256 API Tokens */}
      <div className="bg-[#010402] border border-[#0d3815] rounded-xl p-3.5 space-y-3">
        <div className="space-y-0.5">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-[#a7f3d0] flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-[#00ff66]" />
            Scoped API Tokens (SHA-256 Hashed at Rest)
          </div>
          <p className="text-[11px] text-[#86efac]/75">
            Issue least-privilege <code>mmr_*</code> Bearer tokens for Termux, Tasker, or external MCP clients. Plaintext is shown once on creation.
          </p>
        </div>

        <form onSubmit={handleCreateToken} className="space-y-2.5">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={tokenLabel}
              onChange={(e) => setTokenLabel(e.target.value)}
              maxLength={64}
              placeholder="Token label (e.g. Tab S9 Termux Reporter)"
              className="flex-1 min-h-[38px] rounded-lg bg-[#001507] border border-[#0d3815] focus:border-[#00ff66] px-3 text-xs text-white focus:outline-none"
              required
            />
            <button
              type="submit"
              disabled={creatingToken || !tokenLabel.trim() || selectedScopes.length === 0}
              className="min-h-[38px] px-3.5 rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black font-sans font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              {creatingToken ? 'Issuing...' : 'Issue Token'}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] text-[#86efac]/75">Scopes:</span>
            {ALL_SCOPES.map((s) => {
              const active = selectedScopes.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleToggleScope(s.id)}
                  className={`min-h-[30px] px-2.5 rounded border text-[11px] cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#00220d] border-[#00ff66] text-[#00ff66]'
                      : 'bg-[#001507] border-[#0d3815] text-[#86efac]/70 hover:text-white'
                  }`}
                >
                  {s.label}
                </button>
              );
            })}
          </div>
        </form>

        {mintedSecret && (
          <div className="rounded-lg bg-[#001f0a] border border-[#00ff66]/60 p-3 space-y-2">
            <div className="text-[#00ff66] font-semibold">
              Copy token for "{mintedSecret.label}" now — it will not be shown again:
            </div>
            <div className="flex items-center justify-between gap-2 bg-[#010402] border border-[#0d3815] rounded px-2.5 py-2">
              <code className="text-[#d1fae5] truncate">{mintedSecret.token}</code>
              <button
                type="button"
                onClick={handleCopySecret}
                className="min-h-[32px] px-2.5 rounded border border-[#00ff66]/40 text-[#00ff66] inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                {copiedSecret ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedSecret ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        )}

        {tokens.length > 0 && (
          <div className="divide-y divide-[#0d3815] pt-1">
            {tokens.map((tok) => (
              <div
                key={tok.id}
                className="py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={tok.revoked ? 'text-[#86efac]/45 line-through' : 'text-white font-semibold'}>
                      {tok.label}
                    </span>
                    <code className="text-[#4ade80]/80">{tok.prefix}…</code>
                    {tok.revoked && <span className="text-[#ff6b6b]">revoked</span>}
                  </div>
                  <div className="text-[#86efac]/70">
                    Scopes: {tok.scopes.join(', ')}
                    {tok.lastUsedAt ? ` · Last used ${new Date(tok.lastUsedAt).toLocaleString()}` : ' · Never used'}
                  </div>
                </div>
                {!tok.revoked && (
                  <button
                    type="button"
                    onClick={() => handleRevokeToken(tok.id)}
                    className="min-h-[32px] px-2.5 rounded border border-[#0d3815] text-[#86efac] hover:text-[#ff3333] hover:border-[#ef4444]/40 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
