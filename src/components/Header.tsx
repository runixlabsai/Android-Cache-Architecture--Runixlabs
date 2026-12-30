import React from 'react';
import { Command, Cloud, LogIn, LogOut } from 'lucide-react';
import { User } from 'firebase/auth';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { triggerHaptic } from '../lib/android.ts';

export type WorkspaceId = 'console' | 'topology' | 'audit' | 'deploy';

interface HeaderProps {
  activeWorkspace: WorkspaceId;
  onSelectWorkspace: (ws: WorkspaceId) => void;
  onOpenCommandPalette: () => void;
  user: User | null;
  authReady: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
}

const NAV_ITEMS: { id: WorkspaceId; label: string }[] = [
  { id: 'console', label: 'Console' },
  { id: 'topology', label: 'Topology' },
  { id: 'audit', label: 'Audit & Plans' },
  { id: 'deploy', label: 'Deploy & Automate' },
];

export const Header: React.FC<HeaderProps> = ({
  activeWorkspace,
  onSelectWorkspace,
  onOpenCommandPalette,
  user,
  authReady,
  onSignIn,
  onSignOut,
}) => {
  return (
    <header className="sticky top-0 z-30 border-b border-[#0d3815] bg-[#020502]/95 backdrop-blur-md px-4 sm:px-8 pt-safe">
      <div className="max-w-7xl mx-auto h-13 sm:h-14 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-element brand wordmark */}
        <button
          type="button"
          onClick={() => {
            triggerHaptic(8);
            onSelectWorkspace('console');
          }}
          className="text-base sm:text-lg font-bold tracking-tight text-white font-mono whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2 min-h-[40px]"
        >
          <span className="text-[#00ff66]" aria-hidden="true">ᛗ</span>
          <span className="hidden lg:inline">Android-Cache-Architecture--Runixlabs</span>
          <span className="lg:hidden">Runixlabs Cache</span>
        </button>

        {/* Zone 2: 4 clean single-line workspace links (desktop/DeX) */}
        <nav className="hidden md:flex items-center gap-6 text-[13px] font-medium">
          {NAV_ITEMS.map((item) => {
            const isActive = activeWorkspace === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectWorkspace(item.id)}
                className={`py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                  isActive
                    ? 'border-[#00ff66] text-[#00ff66] font-semibold'
                    : 'border-transparent text-[#a7f3d0]/80 hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Install, Command Palette & Cloud Sync */}
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton />

          <button
            type="button"
            onClick={() => {
              triggerHaptic(8);
              onOpenCommandPalette();
            }}
            className="min-h-[38px] min-w-[38px] px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#001507] border border-[#0d3815] text-[#86efac] hover:text-white hover:border-[#00ff66]/40 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            title="Open Command Palette (Ctrl+K)"
            aria-label="Open Command Palette"
          >
            <Command className="w-3.5 h-3.5 text-[#00ff66]" />
            <span className="hidden lg:inline">Ctrl+K</span>
          </button>

          {authReady &&
            (user ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  onSignOut();
                }}
                className="min-h-[38px] px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-lg bg-[#001f0a] border border-[#00ff66]/40 text-[#00ff66] hover:bg-[#002b0f] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 max-w-[140px] sm:max-w-[180px]"
                title={`Signed in as ${user.email || 'User'} — Tap to sign out`}
              >
                <Cloud className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate hidden sm:inline">
                  {user.displayName || user.email || 'Synced'}
                </span>
                <LogOut className="w-3 h-3 shrink-0 opacity-75" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  onSignIn();
                }}
                className="min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span>Sign In</span>
              </button>
            ))}
        </div>
      </div>
    </header>
  );
};
