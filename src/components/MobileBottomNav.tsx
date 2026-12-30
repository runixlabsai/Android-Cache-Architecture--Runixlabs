import React from 'react';
import { Terminal, Network, ShieldCheck, Workflow } from 'lucide-react';
import { WorkspaceId } from './Header.tsx';
import { triggerHaptic } from '../lib/android.ts';

interface MobileBottomNavProps {
  activeWorkspace: WorkspaceId;
  onSelectWorkspace: (ws: WorkspaceId) => void;
}

const MOBILE_TABS: {
  id: WorkspaceId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'console', label: 'Console', Icon: Terminal },
  { id: 'topology', label: 'Topology', Icon: Network },
  { id: 'audit', label: 'Audit', Icon: ShieldCheck },
  { id: 'deploy', label: 'Automate', Icon: Workflow },
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeWorkspace,
  onSelectWorkspace,
}) => {
  return (
    <nav
      aria-label="Primary mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#020502]/95 backdrop-blur-md border-t border-[#0d3815] pb-safe"
    >
      <div className="grid grid-cols-4 h-14">
        {MOBILE_TABS.map(({ id, label, Icon }) => {
          const isActive = activeWorkspace === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                triggerHaptic(8);
                onSelectWorkspace(id);
              }}
              className={`relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] transition-colors cursor-pointer ${
                isActive ? 'text-[#00ff66]' : 'text-[#86efac]/75 active:text-white'
              }`}
              aria-current={isActive ? 'page' : undefined}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 rounded-full bg-[#00ff66]"
                />
              )}
              <Icon className="w-[19px] h-[19px]" />
              <span className="text-[11px] font-medium leading-none tracking-tight whitespace-nowrap">
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
