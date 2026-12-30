import React, { createContext, useContext, useState, ReactNode } from 'react';

interface TooltipData {
  title: string;
  summary: string;
  category?: string;
  position?: { x: number; y: number };
}

interface TooltipContextType {
  showTooltip: (data: TooltipData, targetRect?: DOMRect) => void;
  hideTooltip: () => void;
}

const TooltipContext = createContext<TooltipContextType>({
  showTooltip: () => {},
  hideTooltip: () => {},
});

export const useMatrixTooltip = () => useContext(TooltipContext);

export const MatrixTooltipProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);
  const [coords, setCoords] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  const showTooltip = (data: TooltipData, targetRect?: DOMRect) => {
    if (targetRect) {
      // Position above or below the target rect
      const x = Math.min(Math.max(16, targetRect.left + targetRect.width / 2), window.innerWidth - 260);
      const y = targetRect.top < 100 ? targetRect.bottom + 8 : targetRect.top - 8;
      setCoords({ x, y });
    } else if (data.position) {
      setCoords(data.position);
    }
    setTooltip(data);
  };

  const hideTooltip = () => {
    setTooltip(null);
  };

  return (
    <TooltipContext.Provider value={{ showTooltip, hideTooltip }}>
      {children}
      {tooltip && (
        <div
          className="fixed pointer-events-none z-50 transform -translate-x-1/2 -translate-y-full transition-opacity duration-150 ease-out"
          style={{
            left: `${coords.x}px`,
            top: `${coords.y}px`,
          }}
        >
          <div className="bg-[#020502] border border-[#0d3815] shadow-[0_4px_20px_rgba(0,0,0,0.8),0_0_15px_rgba(0,255,102,0.12)] rounded-lg p-3 w-64 text-left font-mono backdrop-blur-md">
            <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-[#0d3815]">
              <span className="text-[#00ff66] text-xs font-bold tracking-wider uppercase flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#00ff66] shadow-[0_0_6px_#00ff66]" />
                {tooltip.title}
              </span>
              {tooltip.category && (
                <span className="text-[10px] uppercase text-[#4ade80]/70 border border-[#0d3815] bg-[#001507] px-1.5 py-0.5 rounded">
                  {tooltip.category}
                </span>
              )}
            </div>
            <p className="text-xs text-[#86efac] leading-relaxed font-sans">
              {tooltip.summary}
            </p>
          </div>
        </div>
      )}
    </TooltipContext.Provider>
  );
};

export const TooltipTrigger: React.FC<{
  title: string;
  summary: string;
  category?: string;
  children: ReactNode;
  className?: string;
}> = ({ title, summary, category, children, className = '' }) => {
  const { showTooltip, hideTooltip } = useMatrixTooltip();

  return (
    <div
      className={className}
      onMouseEnter={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        showTooltip({ title, summary, category }, rect);
      }}
      onMouseLeave={hideTooltip}
    >
      {children}
    </div>
  );
};
