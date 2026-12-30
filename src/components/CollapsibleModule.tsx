import React, { useState, ReactNode } from 'react';
import { ChevronDown, ChevronRight, HelpCircle, Layers } from 'lucide-react';
import { TooltipTrigger } from './GlobalTooltip.tsx';

export interface DropdownViewOption {
  id: string;
  label: string;
  description?: string;
  badge?: string;
}

interface CollapsibleModuleProps {
  id: string;
  title: string;
  subtitle?: string;
  moduleName?: string;
  category?: string;
  icon?: ReactNode;
  defaultOpen?: boolean;
  viewOptions?: DropdownViewOption[];
  activeViewId?: string;
  onViewChange?: (viewId: string) => void;
  headerAction?: ReactNode;
  badge?: {
    text: string;
    variant?: 'primary' | 'warning' | 'alert' | 'neutral';
  };
  children: ReactNode;
  className?: string;
}

export const CollapsibleModule: React.FC<CollapsibleModuleProps> = ({
  id,
  title,
  subtitle,
  moduleName = title,
  category = 'Subsystem',
  icon,
  defaultOpen = true,
  viewOptions,
  activeViewId,
  onViewChange,
  headerAction,
  badge,
  children,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  const getBadgeStyle = () => {
    switch (badge?.variant) {
      case 'alert':
        return 'bg-[#260000] border-[#b91c1c] text-[#ff3333]';
      case 'warning':
        return 'bg-[#261f00] border-[#fbbf24]/50 text-[#ffdd00]';
      case 'neutral':
        return 'bg-[#001507] border-[#0d3815] text-[#86efac]';
      case 'primary':
      default:
        return 'bg-[#001f0a] border-[#00ff66]/40 text-[#00ff66] shadow-[0_0_8px_rgba(0,255,102,0.15)]';
    }
  };

  return (
    <div
      id={id}
      className={`rounded-lg border border-[#0d3815] bg-[#020502] shadow-[0_4px_16px_rgba(0,0,0,0.85)] transition-all duration-200 overflow-hidden ${className}`}
    >
      {/* Obsidian-Style Header Bar */}
      <div className="bg-[#030c05] border-b border-[#0d3815] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 select-none">
        {/* Left: Collapse toggle, Icon, Title, and Tooltip */}
        <TooltipTrigger
          title={moduleName}
          summary={subtitle || `Operational subsystem for ${title} under Yggdrasil architecture.`}
          category={category}
          className="flex items-center gap-2 cursor-pointer flex-1 min-w-[200px]"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setIsOpen(!isOpen);
            }}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md hover:bg-[#001507] text-[#4ade80] hover:text-[#00ff66] transition-colors cursor-pointer"
            title={isOpen ? 'Collapse panel' : 'Expand panel'}
            aria-label={isOpen ? 'Collapse panel' : 'Expand panel'}
          >
            {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>

          {icon && <div className="text-[#00ff66] shrink-0">{icon}</div>}

          <div className="flex flex-col text-left min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-sans font-semibold tracking-tight text-white hover:text-[#00ff66] transition-colors truncate">
                {title}
              </span>
              {badge && (
                <span className={`text-[10px] font-mono px-2 py-0.5 rounded border uppercase tracking-wider shrink-0 ${getBadgeStyle()}`}>
                  {badge.text}
                </span>
              )}
            </div>
            {subtitle && (
              <span className="text-[11px] font-sans text-[#86efac]/75 truncate max-w-sm sm:max-w-lg">
                {subtitle}
              </span>
            )}
          </div>
        </TooltipTrigger>

        {/* Right: Dropdown Selector for Multi-Component Views & Custom Header Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {viewOptions && viewOptions.length > 1 && (
            <div className="flex items-center gap-1.5 bg-[#001507] border border-[#0d3815] rounded-md px-2.5 min-h-[36px]">
              <Layers className="w-3.5 h-3.5 text-[#00ff66] shrink-0" />
              <select
                value={activeViewId}
                onChange={(e) => onViewChange && onViewChange(e.target.value)}
                aria-label="Switch panel view"
                className="bg-transparent text-xs font-sans text-[#d1fae5] focus:outline-none focus:text-[#00ff66] cursor-pointer max-w-[190px]"
              >
                {viewOptions.map((opt) => (
                  <option key={opt.id} value={opt.id} className="bg-[#020502] text-[#d1fae5]">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          {headerAction}
        </div>
      </div>

      {/* Module Content Body with smooth collapse */}
      {isOpen && (
        <div className="p-4 bg-[#010402] transition-all duration-200">
          {children}
        </div>
      )}
    </div>
  );
};
