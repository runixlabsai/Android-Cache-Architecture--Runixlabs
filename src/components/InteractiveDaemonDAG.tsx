import React, { useState, useMemo } from 'react';
import {
  Network,
  AlertTriangle,
  Play,
  ShieldAlert,
  RotateCcw,
  Cpu,
  ArrowRight,
} from 'lucide-react';
import { QueryType, YggdrasilDaemon } from '../types.ts';
import { CollapsibleModule } from './CollapsibleModule.tsx';

interface InteractiveDaemonDAGProps {
  daemons: YggdrasilDaemon[];
  onDispatchQuery: (payload: {
    query_type: QueryType;
    target_modules: string[];
    prompt: string;
    autoRun?: boolean;
  }) => void;
}

interface NodePosition {
  id: string;
  x: number;
  y: number;
  zone: 'White' | 'Grey' | 'Black';
}

const USERLAND_NODES: YggdrasilDaemon[] = [
  {
    id: 'web_console_ui',
    name: 'Web_Console_UI',
    zone: 'White',
    service_type: 'core',
    runit_path: '/data/data/com.termux/files/usr/var/service/web_console_ui',
    ipc_socket: '/data/data/com.termux/files/home/.yggdrasil/ipc/web_console.sock',
    memory_target_mb: 160,
    description: 'Interactive DeX / browser control surface bridging queries to Mímir_Cache.',
    dependencies: ['mimir_cache'],
    idempotency_key_format: 'ui_req_{uuid_v4}',
  },
  {
    id: 'tmux_workspace',
    name: 'Tmux_Workspace',
    zone: 'White',
    service_type: 'core',
    runit_path: '/data/data/com.termux/files/usr/var/service/tmux_workspace',
    ipc_socket: '/data/data/com.termux/files/home/.yggdrasil/ipc/tmux.sock',
    memory_target_mb: 110,
    description: 'Terminal multiplexer and Neovim session host in unprivileged White Matrix.',
    dependencies: ['heimdall_ipc'],
    idempotency_key_format: 'tmux_sess_{session_id}',
  },
];

const NODE_COORDS: Record<string, { x: number; y: number }> = {
  // Black Matrix (Top Tier — Sentinels & Security Roots)
  lyllyth_hope: { x: 180, y: 80 },
  loki_hound: { x: 460, y: 80 },
  munin_telemetry: { x: 740, y: 80 },
  // Grey Matrix (Middle Tier — Orchestration & IPC)
  odin_core: { x: 150, y: 235 },
  heimdall_ipc: { x: 390, y: 235 },
  mimir_cache: { x: 630, y: 235 },
  freya_sync: { x: 840, y: 235 },
  // White Matrix (Bottom Tier — Userland Surfaces)
  tmux_workspace: { x: 340, y: 385 },
  web_console_ui: { x: 640, y: 385 },
};

export const InteractiveDaemonDAG: React.FC<InteractiveDaemonDAGProps> = ({
  daemons,
  onDispatchQuery,
}) => {
  const allNodes = useMemo(() => {
    const existingIds = new Set(daemons.map((d) => d.id));
    const extras = USERLAND_NODES.filter((u) => !existingIds.has(u.id));
    return [...daemons, ...extras];
  }, [daemons]);

  const [selectedId, setSelectedId] = useState<string>('heimdall_ipc');
  const [faultSimulated, setFaultSimulated] = useState<boolean>(false);
  const [boundaryViolationMode, setBoundaryViolationMode] = useState<boolean>(false);

  const selectedNode = useMemo(
    () => allNodes.find((n) => n.id === selectedId) || allNodes[0],
    [allNodes, selectedId],
  );

  // Compute transitive upstream dependencies & downstream blast radius
  const { upstreamSet, downstreamSet, edges } = useMemo(() => {
    const depMap = new Map<string, string[]>();
    const revMap = new Map<string, string[]>();
    const edgeList: { from: string; to: string }[] = [];

    for (const node of allNodes) {
      depMap.set(node.id, node.dependencies || []);
      for (const dep of node.dependencies || []) {
        if (!revMap.has(dep)) revMap.set(dep, []);
        revMap.get(dep)!.push(node.id);
        // Edge points from dependency -> dependent (flow of trust/impact)
        edgeList.push({ from: dep, to: node.id });
      }
    }

    const up = new Set<string>();
    const upQueue = [...(depMap.get(selectedId) || [])];
    while (upQueue.length > 0) {
      const curr = upQueue.shift()!;
      if (!up.has(curr)) {
        up.add(curr);
        for (const next of depMap.get(curr) || []) upQueue.push(next);
      }
    }

    const down = new Set<string>();
    const downQueue = [...(revMap.get(selectedId) || [])];
    while (downQueue.length > 0) {
      const curr = downQueue.shift()!;
      if (!down.has(curr)) {
        down.add(curr);
        for (const next of revMap.get(curr) || []) downQueue.push(next);
      }
    }

    return { upstreamSet: up, downstreamSet: down, edges: edgeList };
  }, [allNodes, selectedId]);

  const impactedNodes = useMemo(() => {
    const list: YggdrasilDaemon[] = [];
    if (selectedNode) list.push(selectedNode);
    for (const n of allNodes) {
      if (downstreamSet.has(n.id)) list.push(n);
    }
    return list;
  }, [allNodes, selectedNode, downstreamSet]);

  const impactedRamMb = useMemo(
    () => impactedNodes.reduce((sum, n) => sum + (n.memory_target_mb || 0), 0),
    [impactedNodes],
  );

  const positions: Record<string, NodePosition> = useMemo(() => {
    const map: Record<string, NodePosition> = {};
    allNodes.forEach((n, idx) => {
      const preset = NODE_COORDS[n.id];
      map[n.id] = {
        id: n.id,
        x: preset ? preset.x : 140 + ((idx * 170) % 720),
        y: preset ? preset.y : n.zone === 'Black' ? 80 : n.zone === 'Grey' ? 235 : 385,
        zone: n.zone,
      };
    });
    return map;
  }, [allNodes]);

  const handleLaunchImpactQuery = () => {
    if (!selectedNode) return;
    const affectedIds = Array.from(new Set([selectedNode.id, ...Array.from(downstreamSet)]));
    const prompt = boundaryViolationMode
      ? `Audit cross-matrix isolation breach where ${selectedNode.name} (${selectedNode.zone} Matrix) attempts direct egress bypassing Loki_Hound. Evaluate downstream exposure across ${affectedIds.join(', ')} and specify immediate runit/chmod containment.`
      : faultSimulated
        ? `Simulate abrupt SIGKILL crash of ${selectedNode.name} (${selectedNode.zone} Matrix) and stale socket lock on ${selectedNode.ipc_socket}. Evaluate cascading blast radius across ${affectedIds.join(', ')} and specify ordered runit recovery and SQLite WAL replay steps.`
        : `Evaluate architectural dependencies, IPC socket contracts, and downstream blast radius for modifying ${selectedNode.name} (${selectedNode.zone} Matrix) affecting ${affectedIds.join(', ')}.`;

    onDispatchQuery({
      query_type: boundaryViolationMode ? 'DEPENDENCY_CHECK' : 'IMPACT_ANALYSIS',
      target_modules: affectedIds,
      prompt,
      autoRun: true,
    });
  };

  return (
    <CollapsibleModule
      id="interactive-dag-module"
      title="Interactive Daemon Dependency DAG & Blast-Radius Simulator"
      subtitle="Click any daemon to trace upstream dependencies, simulate faults, or dispatch a targeted impact analysis"
      moduleName="InteractiveDaemonDAG"
      category="Topology"
      icon={<Network className="w-4 h-4" />}
      headerAction={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setFaultSimulated((v) => !v);
              setBoundaryViolationMode(false);
            }}
            className={`px-2.5 py-1 text-xs font-mono rounded border inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              faultSimulated
                ? 'bg-[#290000] border-[#ef4444] text-[#ff3333] font-semibold'
                : 'bg-[#001507] border-[#0d3815] text-[#86efac] hover:border-[#ef4444]/60 hover:text-[#ff3333]'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            {faultSimulated ? 'Fault Active' : 'Simulate Crash'}
          </button>
          <button
            type="button"
            onClick={() => {
              setBoundaryViolationMode((v) => !v);
              setFaultSimulated(false);
            }}
            className={`px-2.5 py-1 text-xs font-mono rounded border inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
              boundaryViolationMode
                ? 'bg-[#261f00] border-[#fbbf24] text-[#fbbf24] font-semibold'
                : 'bg-[#001507] border-[#0d3815] text-[#86efac] hover:border-[#fbbf24]/60 hover:text-[#fbbf24]'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            Boundary Probe
          </button>
          {(faultSimulated || boundaryViolationMode) && (
            <button
              type="button"
              onClick={() => {
                setFaultSimulated(false);
                setBoundaryViolationMode(false);
              }}
              className="p-1.5 rounded border border-[#0d3815] text-[#86efac] hover:text-white cursor-pointer"
              title="Reset simulation"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      }
    >
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 font-mono">
        {/* Interactive SVG Graph Canvas */}
        <div className="xl:col-span-8 bg-[#010402] border border-[#0d3815] rounded-lg p-3 overflow-x-auto">
          <svg
            viewBox="0 0 960 460"
            className="w-full h-auto min-w-[680px] select-none"
            role="img"
            aria-label="Yggdrasil Daemon Dependency Directed Acyclic Graph"
          >
            <defs>
              <marker
                id="arrow-default"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#1b5e2e" />
              </marker>
              <marker
                id="arrow-downstream"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill={faultSimulated ? '#ef4444' : '#00ff66'} />
              </marker>
              <marker
                id="arrow-upstream"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#fbbf24" />
              </marker>
            </defs>

            {/* Matrix Zone Swimlanes */}
            <rect
              x="16"
              y="18"
              width="928"
              height="122"
              rx="8"
              fill="#140404"
              stroke="#5c1616"
              strokeWidth="1"
            />
            <text x="30" y="38" fill="#fca5a5" fontSize="11" fontWeight="700">
              BLACK MATRIX · EGRESS SENTINELS &amp; CRYPTO BOUNDARY
            </text>

            <rect
              x="16"
              y="162"
              width="928"
              height="138"
              rx="8"
              fill="#120e02"
              stroke="#5c4710"
              strokeWidth="1"
            />
            <text x="30" y="182" fill="#fde68a" fontSize="11" fontWeight="700">
              GREY MATRIX · ORCHESTRATION, WAL ENGINE &amp; UNIX DOMAIN SOCKETS
            </text>

            <rect
              x="16"
              y="322"
              width="928"
              height="122"
              rx="8"
              fill="#031409"
              stroke="#124a22"
              strokeWidth="1"
            />
            <text x="30" y="342" fill="#86efac" fontSize="11" fontWeight="700">
              WHITE MATRIX · UNPRIVILEGED USERLAND &amp; DEX SURFACES
            </text>

            {/* Directed Dependency Edges */}
            {edges.map((edge, idx) => {
              const p1 = positions[edge.from];
              const p2 = positions[edge.to];
              if (!p1 || !p2) return null;

              const isDownstreamEdge =
                (edge.from === selectedId || downstreamSet.has(edge.from)) &&
                downstreamSet.has(edge.to);
              const isUpstreamEdge =
                (edge.to === selectedId || upstreamSet.has(edge.to)) &&
                upstreamSet.has(edge.from);

              const stroke = isDownstreamEdge
                ? faultSimulated
                  ? '#ef4444'
                  : '#00ff66'
                : isUpstreamEdge
                  ? '#fbbf24'
                  : '#1b5e2e';
              const strokeWidth = isDownstreamEdge || isUpstreamEdge ? 2.4 : 1.2;
              const marker = isDownstreamEdge
                ? 'url(#arrow-downstream)'
                : isUpstreamEdge
                  ? 'url(#arrow-upstream)'
                  : 'url(#arrow-default)';

              // Offset endpoints slightly from node centers
              const dx = p2.x - p1.x;
              const dy = p2.y - p1.y;
              const dist = Math.hypot(dx, dy) || 1;
              const startX = p1.x + (dx / dist) * 44;
              const startY = p1.y + (dy / dist) * 24;
              const endX = p2.x - (dx / dist) * 48;
              const endY = p2.y - (dy / dist) * 26;

              return (
                <line
                  key={`${edge.from}-${edge.to}-${idx}`}
                  x1={startX}
                  y1={startY}
                  x2={endX}
                  y2={endY}
                  stroke={stroke}
                  strokeWidth={strokeWidth}
                  strokeDasharray={faultSimulated && isDownstreamEdge ? '6 4' : undefined}
                  markerEnd={marker}
                  opacity={isDownstreamEdge || isUpstreamEdge ? 0.95 : 0.45}
                />
              );
            })}

            {/* Optional Boundary Violation Vector */}
            {boundaryViolationMode && selectedNode && positions[selectedNode.id] && (
              <line
                x1={positions[selectedNode.id].x}
                y1={positions[selectedNode.id].y}
                x2={positions.loki_hound?.x || 460}
                y2={positions.loki_hound?.y || 80}
                stroke="#fbbf24"
                strokeWidth="2.5"
                strokeDasharray="4 4"
                markerEnd="url(#arrow-upstream)"
              />
            )}

            {/* Interactive Daemon Nodes */}
            {allNodes.map((node) => {
              const pos = positions[node.id];
              if (!pos) return null;
              const isSelected = node.id === selectedId;
              const isDownstream = downstreamSet.has(node.id);
              const isUpstream = upstreamSet.has(node.id);

              let fill = '#041208';
              let stroke = '#1c542b';
              let textColor = '#d1fae5';

              if (isSelected) {
                fill = faultSimulated ? '#380505' : '#002b10';
                stroke = faultSimulated ? '#ef4444' : '#00ff66';
                textColor = '#ffffff';
              } else if (isDownstream) {
                fill = faultSimulated ? '#2b0707' : '#02210d';
                stroke = faultSimulated ? '#f87171' : '#34d399';
                textColor = faultSimulated ? '#fecaca' : '#a7f3d0';
              } else if (isUpstream) {
                fill = '#241a03';
                stroke = '#fbbf24';
                textColor = '#fef08a';
              }

              return (
                <g
                  key={node.id}
                  transform={`translate(${pos.x}, ${pos.y})`}
                  onClick={() => setSelectedId(node.id)}
                  className="cursor-pointer"
                >
                  <rect
                    x="-78"
                    y="-26"
                    width="156"
                    height="52"
                    rx="7"
                    fill={fill}
                    stroke={stroke}
                    strokeWidth={isSelected ? 2.4 : 1.3}
                  />
                  <text
                    x="0"
                    y="-4"
                    textAnchor="middle"
                    fill={textColor}
                    fontSize="12"
                    fontWeight="700"
                  >
                    {node.name}
                  </text>
                  <text
                    x="0"
                    y="14"
                    textAnchor="middle"
                    fill={isSelected && faultSimulated ? '#fca5a5' : '#86efac'}
                    fontSize="10"
                  >
                    {isSelected && faultSimulated
                      ? 'FAULTED (SIGKILL)'
                      : isDownstream && faultSimulated
                        ? 'DEGRADED'
                        : `${node.memory_target_mb} MB · ${node.zone}`}
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Compact Legend */}
          <div className="flex flex-wrap items-center gap-4 pt-2.5 mt-2 border-t border-[#0d3815] text-[11px] text-[#86efac]">
            <span>Selected Node</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#fbbf24]">Amber: Upstream Dependencies</span>
            <span aria-hidden="true">·</span>
            <span className={faultSimulated ? 'text-[#ff3333]' : 'text-[#00ff66]'}>
              {faultSimulated ? 'Red Dashed: Cascading Crash Blast Radius' : 'Green: Downstream Dependents'}
            </span>
          </div>
        </div>

        {/* Blast-Radius Inspector Sidebar */}
        <div className="xl:col-span-4 bg-[#001507] border border-[#0d3815] rounded-lg p-4 flex flex-col justify-between space-y-4">
          {selectedNode && (
            <div className="space-y-3.5 text-xs">
              <div className="pb-3 border-b border-[#0d3815]">
                <div className="text-[11px] text-[#86efac] mb-1">
                  {selectedNode.zone} Matrix · {selectedNode.service_type}
                </div>
                <div className="text-base font-bold text-white">{selectedNode.name}</div>
                <p className="text-[11px] text-[#d1fae5] mt-1.5 leading-relaxed">
                  {selectedNode.description}
                </p>
              </div>

              {/* Quantitative Blast-Radius Readout */}
              <div className="grid grid-cols-2 gap-2.5 tabular-nums">
                <div className="bg-[#010402] border border-[#0d3815] rounded p-2.5">
                  <div className="text-[10px] text-[#4ade80]/70">Blast Radius</div>
                  <div
                    className={`text-sm font-bold mt-0.5 ${
                      faultSimulated && downstreamSet.size > 0 ? 'text-[#ff3333]' : 'text-white'
                    }`}
                  >
                    {impactedNodes.length} Daemons
                  </div>
                </div>
                <div className="bg-[#010402] border border-[#0d3815] rounded p-2.5">
                  <div className="text-[10px] text-[#4ade80]/70">Memory Scope</div>
                  <div className="text-sm font-bold text-[#00ff66] mt-0.5">{impactedRamMb} MB</div>
                </div>
              </div>

              <div className="space-y-2 text-[11px]">
                <div>
                  <span className="text-[#4ade80]/70">Upstream Roots:</span>{' '}
                  <span className="text-[#fbbf24]">
                    {upstreamSet.size > 0 ? Array.from(upstreamSet).join(', ') : 'None (Root Node)'}
                  </span>
                </div>
                <div>
                  <span className="text-[#4ade80]/70">Downstream Dependents:</span>{' '}
                  <span className={faultSimulated ? 'text-[#ff3333]' : 'text-[#00ff66]'}>
                    {downstreamSet.size > 0 ? Array.from(downstreamSet).join(', ') : 'Leaf Service'}
                  </span>
                </div>
                <div className="truncate">
                  <span className="text-[#4ade80]/70">IPC Socket:</span>{' '}
                  <span className="text-white">
                    {selectedNode.ipc_socket.replace('/data/data/com.termux/files/home', '$HOME')}
                  </span>
                </div>
              </div>

              {faultSimulated && (
                <div className="bg-[#260000] border border-[#ef4444]/60 rounded p-2.5 text-[11px] text-[#fecaca] leading-relaxed">
                  Simulated SIGKILL on <strong>{selectedNode.name}</strong> stalls{' '}
                  <strong>{downstreamSet.size}</strong> dependent service(s). Run Impact Analysis to generate an ordered runit recovery plan.
                </div>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={handleLaunchImpactQuery}
            className="w-full py-2.5 px-4 rounded-lg bg-[#00ff66] hover:bg-[#39ff14] text-black text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>
              {faultSimulated
                ? 'Analyze Crash Blast Radius'
                : boundaryViolationMode
                  ? 'Audit Boundary Breach'
                  : 'Run Impact Analysis'}
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </CollapsibleModule>
  );
};
