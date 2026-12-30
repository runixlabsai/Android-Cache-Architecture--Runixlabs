import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Terminal,
  Network,
  ShieldCheck,
  Smartphone,
  Sparkles,
  LogIn,
  LogOut,
  X,
} from 'lucide-react';

export interface CommandPaletteItem {
  id: string;
  label: string;
  section: string;
  hint?: string;
  icon: 'terminal' | 'network' | 'audit' | 'deploy' | 'scenario' | 'auth';
  onSelect: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  items: CommandPaletteItem[];
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ isOpen, onClose, items }) => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIdx(0);
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [isOpen]);

  const filtered = items.filter((item) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      item.label.toLowerCase().includes(q) ||
      item.section.toLowerCase().includes(q) ||
      (item.hint || '').toLowerCase().includes(q)
    );
  });

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!isOpen) return null;

  const renderIcon = (kind: CommandPaletteItem['icon']) => {
    switch (kind) {
      case 'terminal':
        return <Terminal className="w-4 h-4 text-[#00ff66]" />;
      case 'network':
        return <Network className="w-4 h-4 text-[#fbbf24]" />;
      case 'audit':
        return <ShieldCheck className="w-4 h-4 text-[#00ff66]" />;
      case 'deploy':
        return <Smartphone className="w-4 h-4 text-[#86efac]" />;
      case 'scenario':
        return <Sparkles className="w-4 h-4 text-[#fbbf24]" />;
      case 'auth':
        return <LogIn className="w-4 h-4 text-[#86efac]" />;
      default:
        return <LogOut className="w-4 h-4 text-[#86efac]" />;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && filtered[activeIdx]) {
      e.preventDefault();
      filtered[activeIdx].onSelect();
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-start justify-center pt-20 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl bg-[#020502] border border-[#00ff66]/45 rounded-xl overflow-hidden shadow-2xl font-mono"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#0d3815]">
          <Search className="w-4 h-4 text-[#00ff66] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to workspace, run scenario, or toggle Cloud Sync..."
            className="flex-1 bg-transparent text-xs text-white placeholder-[#4ade80]/50 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="text-[#86efac] hover:text-white cursor-pointer"
            aria-label="Close command palette"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[360px] overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#86efac]">
              No matching commands.
            </div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  item.onSelect();
                  onClose();
                }}
                onMouseEnter={() => setActiveIdx(idx)}
                className={`w-full px-3 py-2.5 rounded-lg flex items-center justify-between gap-3 text-left text-xs transition-colors cursor-pointer ${
                  idx === activeIdx
                    ? 'bg-[#001f0a] border border-[#00ff66]/45 text-white'
                    : 'border border-transparent text-[#d1fae5] hover:bg-[#001507]'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {renderIcon(item.icon)}
                  <div className="truncate">
                    <div className="font-semibold truncate">{item.label}</div>
                    {item.hint && (
                      <div className="text-[11px] text-[#86efac]/70 truncate">{item.hint}</div>
                    )}
                  </div>
                </div>
                <span className="text-[10px] text-[#4ade80]/70 shrink-0">{item.section}</span>
              </button>
            ))
          )}
        </div>

        <div className="px-4 py-2 border-t border-[#0d3815] text-[10px] text-[#4ade80]/70 flex items-center justify-between">
          <span>↑↓ Navigate · Enter Select · Esc Close</span>
          <span>Android-Cache-Architecture--Runixlabs Command Palette</span>
        </div>
      </div>
    </div>
  );
};
