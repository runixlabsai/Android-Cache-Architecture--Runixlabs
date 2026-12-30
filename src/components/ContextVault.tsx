import React, { useState, useRef, useMemo } from 'react';
import {
  Database,
  Upload,
  Plus,
  Trash2,
  Edit3,
  Check,
  X,
  FileCode,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  Search,
  ClipboardPaste,
  Pin,
  History,
  RotateCcw,
  GitCompare,
  ShieldAlert,
} from 'lucide-react';
import { ContextPack, ContextPackCategory, ContextPackRevision } from '../types.ts';
import { CollapsibleModule } from './CollapsibleModule.tsx';
import { computeContentChecksum, estimateTokens } from '../lib/firebase.ts';
import { computeLineDiff } from '../lib/diff.ts';
import { redactSecrets, scanForSecrets } from '../lib/secretScanner.ts';

interface ContextVaultProps {
  packs: ContextPack[];
  isCloudSynced: boolean;
  onCreatePack: (input: {
    title: string;
    category: ContextPackCategory;
    content: string;
    enabled?: boolean;
  }) => Promise<void>;
  onTogglePack: (id: string, enabled: boolean) => Promise<void>;
  onTogglePin?: (id: string, pinned: boolean) => Promise<void>;
  onUpdatePack: (
    id: string,
    input: { title: string; category: ContextPackCategory; content: string; enabled: boolean },
  ) => Promise<void>;
  onListRevisions?: (packId: string) => Promise<ContextPackRevision[]>;
  onDeletePack: (id: string) => Promise<void>;
}

const STARTER_PACK_TEMPLATES: {
  title: string;
  category: ContextPackCategory;
  content: string;
}[] = [
  {
    title: 'Heimdall IPC Runit Supervision Spec',
    category: 'runit',
    content: `#!/data/data/com.termux/files/usr/bin/sh
# Heimdall IPC Unix Domain Socket Supervisor (Grey Matrix)
exec 2>&1
SOCK="$HOME/.yggdrasil/ipc/heimdall_ipc.sock"
mkdir -p "$(dirname "$SOCK")" && chmod 700 "$(dirname "$SOCK")"
rm -f "$SOCK"
umask 0077
exec "$PREFIX/libexec/yggdrasil/heimdall_ipc" --uds "$SOCK" --workers 4`,
  },
  {
    title: 'Odin_Core SQLite WAL Ledger Schema',
    category: 'sqlite',
    content: `PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA mmap_size = 268435456;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS yggdrasil_events (
  event_id INTEGER PRIMARY KEY AUTOINCREMENT,
  idempotency_key TEXT UNIQUE NOT NULL,
  zone TEXT NOT NULL CHECK(zone IN ('White','Grey','Black')),
  daemon_id TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);`,
  },
];

const CATEGORIES: { value: ContextPackCategory; label: string }[] = [
  { value: 'manifest', label: 'Manifest' },
  { value: 'runit', label: 'Runit Script' },
  { value: 'sqlite', label: 'SQLite Schema' },
  { value: 'architecture', label: 'Architecture Doc' },
  { value: 'telemetry', label: 'Telemetry Log' },
];

export const ContextVault: React.FC<ContextVaultProps> = ({
  packs,
  isCloudSynced,
  onCreatePack,
  onTogglePack,
  onTogglePin,
  onUpdatePack,
  onListRevisions,
  onDeletePack,
}) => {
  const [isComposing, setIsComposing] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ContextPackCategory>('manifest');
  const [content, setContent] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ContextPackCategory>('all');
  const [isDragOver, setIsDragOver] = useState(false);
  const [historyPackId, setHistoryPackId] = useState<string | null>(null);
  const [revisions, setRevisions] = useState<ContextPackRevision[]>([]);
  const [loadingRevisions, setLoadingRevisions] = useState(false);
  const [diffRevId, setDiffRevId] = useState<string | null>(null);
  const [editingBaseVersion, setEditingBaseVersion] = useState<number | null>(null);
  const [allowRawSecretSave, setAllowRawSecretSave] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const detectedSecrets = useMemo(
    () => (isComposing ? scanForSecrets(content) : []),
    [isComposing, content],
  );
  const editingPackLatest = editingId ? packs.find((p) => p.id === editingId) : null;
  const hasVersionConflict =
    Boolean(editingId) &&
    editingBaseVersion !== null &&
    editingPackLatest != null &&
    (editingPackLatest.version || 1) > editingBaseVersion;

  const enabledPacks = packs.filter((p) => p.enabled);
  const enabledTokens = enabledPacks.reduce((sum, p) => sum + (p.tokenEstimate || 0), 0);

  // Detect duplicate titles or identical content checksums
  const duplicateMap = useMemo(() => {
    const titleCounts = new Map<string, number>();
    const hashCounts = new Map<string, number>();
    for (const p of packs) {
      const t = p.title.trim().toLowerCase();
      const h = p.contentHash || computeContentChecksum(p.content);
      titleCounts.set(t, (titleCounts.get(t) || 0) + 1);
      hashCounts.set(h, (hashCounts.get(h) || 0) + 1);
    }
    const flags = new Map<string, { dupTitle: boolean; dupHash: boolean }>();
    for (const p of packs) {
      const t = p.title.trim().toLowerCase();
      const h = p.contentHash || computeContentChecksum(p.content);
      flags.set(p.id, {
        dupTitle: (titleCounts.get(t) || 0) > 1,
        dupHash: (hashCounts.get(h) || 0) > 1,
      });
    }
    return flags;
  }, [packs]);

  const filteredPacks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return packs
      .filter((p) => {
        if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          p.title.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.content.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  }, [packs, searchQuery, categoryFilter]);

  const handleToggleHistory = async (packId: string) => {
    setDiffRevId(null);
    if (historyPackId === packId) {
      setHistoryPackId(null);
      setRevisions([]);
      return;
    }
    setHistoryPackId(packId);
    setRevisions([]);
    if (!onListRevisions) return;
    setLoadingRevisions(true);
    try {
      const list = await onListRevisions(packId);
      setRevisions(list);
    } catch {
      setRevisions([]);
    } finally {
      setLoadingRevisions(false);
    }
  };

  const handleRestoreRevision = async (pack: ContextPack, rev: ContextPackRevision) => {
    setIsSaving(true);
    try {
      await onUpdatePack(pack.id, {
        title: rev.title,
        category: rev.category,
        content: rev.content,
        enabled: pack.enabled,
      });
      setUploadNotice(`Restored "${pack.title}" from v${rev.version}`);
      setTimeout(() => setUploadNotice(null), 3000);
      setHistoryPackId(null);
      setRevisions([]);
    } finally {
      setIsSaving(false);
    }
  };

  const resetForm = () => {
    setTitle('');
    setCategory('manifest');
    setContent('');
    setIsComposing(false);
    setEditingId(null);
    setEditingBaseVersion(null);
    setAllowRawSecretSave(false);
  };

  const handleStartEdit = (pack: ContextPack) => {
    setEditingId(pack.id);
    setEditingBaseVersion(pack.version || 1);
    setAllowRawSecretSave(false);
    setTitle(pack.title);
    setCategory(pack.category);
    setContent(pack.content);
    setIsComposing(true);
  };

  const performSave = async (nextContent: string, forceCreateCopy = false) => {
    if (!title.trim() || !nextContent.trim() || isSaving) return;
    setIsSaving(true);
    try {
      if (editingId && !forceCreateCopy) {
        const existing = packs.find((p) => p.id === editingId);
        await onUpdatePack(editingId, {
          title: title.trim(),
          category,
          content: nextContent.trim(),
          enabled: existing?.enabled ?? true,
        });
      } else {
        await onCreatePack({
          title: forceCreateCopy ? `${title.trim()} (Copy)`.slice(0, 140) : title.trim(),
          category,
          content: nextContent.trim(),
          enabled: true,
        });
      }
      resetForm();
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim() || isSaving) return;
    if (detectedSecrets.length > 0 && !allowRawSecretSave) {
      setUploadNotice('Potential secret detected — click "Redact & Save" or explicitly choose "Save As-Is".');
      setTimeout(() => setUploadNotice(null), 4000);
      return;
    }
    await performSave(content);
  };

  const handleRedactAndSave = async () => {
    const { redacted, count } = redactSecrets(content);
    setContent(redacted);
    setUploadNotice(`Redacted ${count} sensitive token${count === 1 ? '' : 's'} before saving.`);
    setTimeout(() => setUploadNotice(null), 3500);
    await performSave(redacted);
  };

  const ingestFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).slice(0, 6);
    if (files.length === 0) return;
    let totalTokens = 0;
    try {
      for (const file of files) {
        const text = await file.text();
        let trimmed = text.slice(0, 40000);
        const hits = scanForSecrets(trimmed);
        if (hits.length > 0) {
          trimmed = redactSecrets(trimmed).redacted;
        }
        const ext = file.name.split('.').pop()?.toLowerCase() || '';
        let detectedCategory: ContextPackCategory = 'manifest';
        if (ext === 'sh' || file.name.includes('run')) detectedCategory = 'runit';
        else if (ext === 'sql') detectedCategory = 'sqlite';
        else if (ext === 'md') detectedCategory = 'architecture';
        else if (ext === 'log') detectedCategory = 'telemetry';

        await onCreatePack({
          title: file.name.slice(0, 140),
          category: detectedCategory,
          content: trimmed,
          enabled: true,
        });
        totalTokens += estimateTokens(trimmed);
      }
      setUploadNotice(
        `Ingested ${files.length} file${files.length === 1 ? '' : 's'} (~${totalTokens.toLocaleString()} tokens, secret guard active)`,
      );
      setTimeout(() => setUploadNotice(null), 3500);
    } catch (err) {
      console.error('File ingestion failed:', err);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      await ingestFiles(e.target.files);
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        setUploadNotice('Clipboard is empty.');
        setTimeout(() => setUploadNotice(null), 2500);
        return;
      }
      setEditingId(null);
      setTitle(`Clipboard Snippet ${new Date().toLocaleTimeString()}`);
      setCategory(text.includes('CREATE TABLE') || text.includes('PRAGMA') ? 'sqlite' : text.includes('#!/') ? 'runit' : 'manifest');
      setContent(text.slice(0, 40000));
      setIsComposing(true);
    } catch {
      setUploadNotice('Clipboard access blocked by browser. Paste manually in New Pack.');
      setTimeout(() => setUploadNotice(null), 3500);
    }
  };

  const handleLoadStarter = async (template: (typeof STARTER_PACK_TEMPLATES)[0]) => {
    setIsSaving(true);
    try {
      await onCreatePack({
        title: template.title,
        category: template.category,
        content: template.content,
        enabled: true,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <CollapsibleModule
      id="context-vault-module"
      title="Context Vault & Manifest Ingestion"
      subtitle="Attach real manifests, runit scripts, and schemas directly to every Gemini query"
      moduleName="ContextVault"
      category="Knowledge"
      icon={<Database className="w-4 h-4" />}
      headerAction={
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".md,.txt,.sh,.sql,.json,.yaml,.yml,.py,.ts,.conf,.service,.log"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={handlePasteClipboard}
            className="min-h-[36px] px-2.5 py-1 text-xs font-mono rounded-md bg-[#001507] border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/40 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            title="Create pack from clipboard"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            Paste
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[36px] px-2.5 py-1 text-xs font-mono rounded-md bg-[#001507] border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/40 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload
          </button>
          <button
            type="button"
            onClick={() => {
              resetForm();
              setIsComposing(true);
            }}
            className="min-h-[36px] px-2.5 py-1 text-xs font-mono font-semibold rounded-md bg-[#00ff66] hover:bg-[#39ff14] text-black flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Pack
          </button>
        </div>
      }
    >
      <div
        className={`space-y-4 font-mono text-xs rounded-lg transition-colors ${
          isDragOver ? 'ring-2 ring-[#00ff66] bg-[#001507]/60' : ''
        }`}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={async (e) => {
          e.preventDefault();
          setIsDragOver(false);
          if (e.dataTransfer.files?.length) {
            await ingestFiles(e.dataTransfer.files);
          }
        }}
      >
        {/* Summary strip — clean unboxed metadata */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#0d3815] text-[#86efac]">
          <div className="flex flex-wrap items-center gap-2 tabular-nums">
            <span className="text-white font-semibold">{enabledPacks.length} active</span>
            <span aria-hidden="true">·</span>
            <span>{packs.length} total packs</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#00ff66]">{enabledTokens.toLocaleString()} vault tokens attached</span>
          </div>
          <span className="text-[11px] text-[#4ade80]/70">
            Storage: {isCloudSynced ? 'Cloud Synced (Firestore)' : 'Local Session (Sign in to sync)'}
          </span>
        </div>

        {uploadNotice && (
          <div className="px-3 py-2 rounded bg-[#001f0a] border border-[#00ff66]/40 text-[#00ff66] text-xs">
            {uploadNotice}
          </div>
        )}

        {/* Composer / Editor */}
        {isComposing && (
          <form
            onSubmit={handleSave}
            className="bg-[#001507] border border-[#00ff66]/40 rounded-lg p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-white font-semibold">
                {editingId ? 'Edit Context Pack' : 'Create Context Pack'}
              </span>
              <button
                type="button"
                onClick={resetForm}
                className="text-[#86efac] hover:text-white cursor-pointer"
                aria-label="Close editor"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={140}
                placeholder="Pack title (e.g. Odin_Core WAL Schema)"
                className="sm:col-span-2 rounded bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] px-2.5 py-1.5 text-xs text-white focus:outline-none"
                required
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ContextPackCategory)}
                className="rounded bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] px-2.5 py-1.5 text-xs text-white focus:outline-none"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              rows={6}
              maxLength={40000}
              placeholder="Paste architecture manifest, runit script, SQLite DDL, or directory tree..."
              className="w-full rounded bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] p-2.5 text-xs text-[#d1fae5] focus:outline-none leading-relaxed"
              required
            />

            {hasVersionConflict && editingPackLatest && (
              <div className="rounded-lg bg-[#1b1200] border border-[#fbbf24]/60 p-3 space-y-2 text-[11px]">
                <div className="text-[#fef08a] font-semibold">
                  Sync conflict: this pack was updated externally (v{editingBaseVersion} → v{editingPackLatest.version}).
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingBaseVersion(editingPackLatest.version || 1);
                      setContent(editingPackLatest.content);
                      setTitle(editingPackLatest.title);
                      setCategory(editingPackLatest.category);
                    }}
                    className="min-h-[30px] px-2.5 rounded border border-[#0d3815] text-[#86efac] hover:text-white cursor-pointer"
                  >
                    Reload Latest
                  </button>
                  <button
                    type="button"
                    onClick={() => performSave(content, true)}
                    className="min-h-[30px] px-2.5 rounded border border-[#00ff66]/45 text-[#00ff66] hover:bg-[#00ff66] hover:text-black cursor-pointer"
                  >
                    Save as Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingBaseVersion(editingPackLatest.version || 1)}
                    className="min-h-[30px] px-2.5 rounded border border-[#fbbf24]/60 text-[#fbbf24] cursor-pointer"
                  >
                    Keep Mine
                  </button>
                </div>
              </div>
            )}

            {detectedSecrets.length > 0 && (
              <div className="rounded-lg bg-[#1b1200] border border-[#fbbf24]/60 p-3 space-y-2 text-[11px]">
                <div className="text-[#fef08a] font-semibold flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-[#fbbf24] shrink-0" />
                  Secret Guard detected {detectedSecrets.length} possible credential{detectedSecrets.length === 1 ? '' : 's'}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[#fde68a]">
                  {detectedSecrets.slice(0, 5).map((f) => (
                    <span key={f.id}>
                      {f.label}: <code>{f.preview}</code>
                    </span>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleRedactAndSave}
                    disabled={isSaving}
                    className="min-h-[32px] px-3 rounded bg-[#00ff66] text-black font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Redact Secrets &amp; Save
                  </button>
                  <button
                    type="button"
                    onClick={() => setAllowRawSecretSave(true)}
                    className="min-h-[32px] px-2.5 rounded border border-[#fbbf24]/50 text-[#fbbf24] cursor-pointer"
                  >
                    Allow Save As-Is
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-[#4ade80]/70 tabular-nums">
                Est. {estimateTokens(content).toLocaleString()} tokens ({content.length.toLocaleString()} / 40,000 chars)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3 py-1.5 rounded border border-[#0d3815] text-[#86efac] hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving || !title.trim() || !content.trim()}
                  className="px-3.5 py-1.5 rounded bg-[#00ff66] hover:bg-[#39ff14] text-black font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  {isSaving ? 'Saving...' : editingId ? 'Update Pack' : 'Save to Vault'}
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Pack List or Empty State */}
        {packs.length === 0 ? (
          <div className="bg-[#001507] border border-[#0d3815] rounded-lg p-5 space-y-3 text-center">
            <FileCode className="w-8 h-8 text-[#4ade80]/40 mx-auto" />
            <div className="text-white font-semibold">Context Vault is empty</div>
            <p className="text-[#86efac] text-[11px] max-w-md mx-auto leading-relaxed">
              Upload local manifests, runit scripts, or SQLite schemas—or load a reference pack below to inject real files into your Mímir queries.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {STARTER_PACK_TEMPLATES.map((tpl, idx) => (
                <button
                  key={idx}
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleLoadStarter(tpl)}
                  className="px-3 py-1.5 rounded bg-[#010402] border border-[#0d3815] hover:border-[#00ff66]/50 text-[#00ff66] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Sparkles className="w-3 h-3" />
                  Add {tpl.title}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Search & Category Filter */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-[#4ade80]/60 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search vault packs..."
                  className="w-full min-h-[38px] pl-8 pr-3 rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] text-xs text-white focus:outline-none"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as any)}
                className="min-h-[38px] px-2.5 rounded-lg bg-[#010402] border border-[#0d3815] focus:border-[#00ff66] text-xs text-[#d1fae5] focus:outline-none"
              >
                <option value="all">All Categories</option>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
            {filteredPacks.length === 0 ? (
              <div className="text-center py-6 text-[#86efac]/70 text-xs">
                No context packs match your filter.
              </div>
            ) : filteredPacks.map((pack) => {
              const dup = duplicateMap.get(pack.id);
              const shortHash = (pack.contentHash || computeContentChecksum(pack.content)).slice(0, 8);
              const version = pack.version || 1;
              const isHistoryOpen = historyPackId === pack.id;
              return (
                <div
                  key={pack.id}
                  className={`rounded-lg border p-3 space-y-2.5 transition-colors ${
                    pack.enabled
                      ? pack.pinned
                        ? 'bg-[#001a09] border-[#00ff66]/55'
                        : 'bg-[#001507] border-[#00ff66]/35'
                      : 'bg-[#010402] border-[#0d3815] opacity-75'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onTogglePack(pack.id, !pack.enabled)}
                          className="text-[#00ff66] hover:text-[#39ff14] cursor-pointer shrink-0"
                          title={pack.enabled ? 'Disable context injection' : 'Enable context injection'}
                          aria-label={pack.enabled ? 'Disable context injection' : 'Enable context injection'}
                        >
                          {pack.enabled ? (
                            <ToggleRight className="w-5 h-5" />
                          ) : (
                            <ToggleLeft className="w-5 h-5 text-[#4ade80]/50" />
                          )}
                        </button>
                        {pack.pinned && (
                          <Pin className="w-3.5 h-3.5 text-[#00ff66] shrink-0" aria-label="Pinned pack" />
                        )}
                        <span className="text-white font-semibold truncate">{pack.title}</span>
                      </div>
                      <div className="text-[11px] text-[#86efac] flex flex-wrap items-center gap-2 tabular-nums pl-7">
                        <span className="capitalize">{pack.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>v{version}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#4ade80]/75">#{shortHash}</span>
                        <span aria-hidden="true">·</span>
                        <span>~{pack.tokenEstimate.toLocaleString()} tokens</span>
                        {(dup?.dupHash || dup?.dupTitle) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#fbbf24]">
                              {dup.dupHash ? 'Duplicate content' : 'Duplicate title'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 pl-7 sm:pl-0">
                      {onTogglePin && (
                        <button
                          type="button"
                          onClick={() => onTogglePin(pack.id, !pack.pinned)}
                          className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded border cursor-pointer ${
                            pack.pinned
                              ? 'border-[#00ff66]/60 bg-[#00220d] text-[#00ff66]'
                              : 'border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/40'
                          }`}
                          title={pack.pinned ? 'Unpin pack' : 'Pin pack to top'}
                          aria-label={pack.pinned ? 'Unpin pack' : 'Pin pack to top'}
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {onListRevisions && (
                        <button
                          type="button"
                          onClick={() => handleToggleHistory(pack.id)}
                          className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded border cursor-pointer ${
                            isHistoryOpen
                              ? 'border-[#00ff66]/60 bg-[#00220d] text-[#00ff66]'
                              : 'border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/40'
                          }`}
                          title="Revision history"
                          aria-label="View revision history"
                        >
                          <History className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleStartEdit(pack)}
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded border border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/40 cursor-pointer"
                        title="Edit pack"
                        aria-label="Edit pack"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeletePack(pack.id)}
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded border border-[#0d3815] text-[#86efac] hover:text-[#ff3333] hover:border-[#ef4444]/40 cursor-pointer"
                        title="Delete pack"
                        aria-label="Delete pack"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isHistoryOpen && (
                    <div className="pt-2.5 border-t border-[#0d3815] space-y-2 pl-7">
                      <div className="text-[11px] font-semibold text-[#a7f3d0]">
                        Revision History
                      </div>
                      {loadingRevisions ? (
                        <div className="text-[11px] text-[#86efac]/70">Loading revisions...</div>
                      ) : revisions.length === 0 ? (
                        <div className="text-[11px] text-[#86efac]/70">
                          No prior revisions yet. Edit this pack to automatically archive the previous version.
                        </div>
                      ) : (
                        <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-1">
                          {revisions.map((rev) => {
                            const isDiffOpen = diffRevId === rev.id;
                            const diff = isDiffOpen ? computeLineDiff(rev.content, pack.content) : null;
                            return (
                              <div
                                key={rev.id}
                                className="bg-[#010402] border border-[#0d3815] rounded px-2.5 py-2 space-y-2 text-[11px]"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-white truncate">
                                      v{rev.version} · {rev.title}
                                    </div>
                                    <div className="text-[#86efac]/70 tabular-nums">
                                      #{rev.contentHash.slice(0, 8)} · ~{rev.tokenEstimate.toLocaleString()} tokens ·{' '}
                                      {new Date(rev.createdAt).toLocaleString()}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => setDiffRevId(isDiffOpen ? null : rev.id)}
                                      className={`min-h-[30px] px-2 rounded border inline-flex items-center gap-1 cursor-pointer ${
                                        isDiffOpen
                                          ? 'border-[#00ff66] bg-[#001f0a] text-[#00ff66]'
                                          : 'border-[#0d3815] text-[#86efac] hover:text-[#00ff66] hover:border-[#00ff66]/40'
                                      }`}
                                    >
                                      <GitCompare className="w-3 h-3" />
                                      Diff
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isSaving}
                                      onClick={() => handleRestoreRevision(pack, rev)}
                                      className="min-h-[30px] px-2 rounded border border-[#00ff66]/40 text-[#00ff66] hover:bg-[#001f0a] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      Restore
                                    </button>
                                  </div>
                                </div>

                                {isDiffOpen && diff && (
                                  <div className="rounded border border-[#0d3815] bg-[#000000] overflow-x-auto">
                                    <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-[#0d3815] text-[10px] tabular-nums">
                                      <span className="text-[#86efac]">
                                        v{rev.version} → Current (v{version})
                                      </span>
                                      <span className="flex items-center gap-2">
                                        <span className="text-[#00ff66]">+{diff.added}</span>
                                        <span className="text-[#ff6b6b]">-{diff.removed}</span>
                                      </span>
                                    </div>
                                    <div className="max-h-[180px] overflow-y-auto font-mono text-[10px] leading-relaxed">
                                      {diff.lines.map((line, lineIdx) => (
                                        <div
                                          key={lineIdx}
                                          className={`flex px-2 whitespace-pre ${
                                            line.kind === 'added'
                                              ? 'bg-[#002910] text-[#86efac]'
                                              : line.kind === 'removed'
                                                ? 'bg-[#2a0707] text-[#fca5a5]'
                                                : 'text-[#94a3b8]'
                                          }`}
                                        >
                                          <span className="w-7 text-right pr-2 opacity-50 select-none shrink-0 tabular-nums">
                                            {line.oldLine ?? ''}
                                          </span>
                                          <span className="w-7 text-right pr-2 opacity-50 select-none shrink-0 tabular-nums">
                                            {line.newLine ?? ''}
                                          </span>
                                          <span className="w-3 select-none shrink-0">
                                            {line.kind === 'added' ? '+' : line.kind === 'removed' ? '-' : ' '}
                                          </span>
                                          <span>{line.text || ' '}</span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            </div>
          </div>
        )}
      </div>
    </CollapsibleModule>
  );
};
