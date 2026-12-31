import { useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  Maximize2,
  Target,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { MindMapBranch, MindMapData, MindMapSubNode } from '../types';
import { SourceExcerptBlock } from './SourceExcerptBlock';

interface MindMapViewProps {
  mindMap: MindMapData;
  isTestingNotion?: boolean;
  notionTestError?: string | null;
  onTestNotion: (notion: string) => void;
  onJumpToSource: (excerpt: string) => void;
}

const BRANCH_PALETTE = [
  { stroke: '#1D4ED8', soft: '#EFF6FF', border: '#93C5FD', text: '#1E3A8A' },
  { stroke: '#047857', soft: '#ECFDF5', border: '#6EE7B7', text: '#065F46' },
  { stroke: '#B45309', soft: '#FFFBEB', border: '#FCD34D', text: '#92400E' },
  { stroke: '#7C3AED', soft: '#F5F3FF', border: '#C4B5FD', text: '#5B21B6' },
  { stroke: '#BE123C', soft: '#FFF1F2', border: '#FDA4AF', text: '#9F1239' },
  { stroke: '#0F766E', soft: '#F0FDFA', border: '#5EEAD4', text: '#115E59' },
  { stroke: '#4338CA', soft: '#EEF2FF', border: '#A5B4FC', text: '#3730A3' },
];

const CANVAS_W = 1400;
const CANVAS_H = 1000;
const CENTER_X = CANVAS_W / 2;
const CENTER_Y = CANVAS_H / 2;
const BRANCH_RX = 340;
const BRANCH_RY = 250;
const SUB_RADIUS = 165;

interface SelectedNodeState {
  branch: MindMapBranch;
  subNode?: MindMapSubNode;
}

interface PositionedBranch {
  branch: MindMapBranch;
  x: number;
  y: number;
  angle: number;
  children: Array<{ node: MindMapSubNode; x: number; y: number }>;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function wrapShortText(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current = `${current} ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
    if (lines.length === 2) break;
  }
  if (current && lines.length < 2) {
    lines.push(current);
  } else if (current && lines.length === 2) {
    const last = lines[1];
    lines[1] = last.length > maxChars - 1 ? `${last.slice(0, maxChars - 1)}…` : `${last}…`;
  }
  return lines;
}

export function MindMapView({
  mindMap,
  isTestingNotion = false,
  notionTestError,
  onTestNotion,
  onJumpToSource,
}: MindMapViewProps) {
  const [expandedIds, setExpandedIds] = useState<string[]>(() =>
    mindMap.branches.map((b) => b.id),
  );
  const [selected, setSelected] = useState<SelectedNodeState | null>(null);
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 1 });

  const containerRef = useRef<HTMLDivElement>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragStartRef = useRef<{ x: number; y: number; tx: number; ty: number; moved: boolean } | null>(null);
  const pinchStartRef = useRef<{ dist: number; scale: number } | null>(null);

  const allExpanded =
    mindMap.branches.length > 0 && expandedIds.length === mindMap.branches.length;

  const layout = useMemo<PositionedBranch[]>(() => {
    const count = mindMap.branches.length;
    if (count === 0) return [];
    const startAngle = -Math.PI / 2;

    return mindMap.branches.map((branch, idx) => {
      const angle = startAngle + (idx / count) * Math.PI * 2;
      const x = CENTER_X + Math.cos(angle) * BRANCH_RX;
      const y = CENTER_Y + Math.sin(angle) * BRANCH_RY;

      const childCount = branch.children.length;
      const spread = Math.min(Math.PI * 0.68, Math.max(0.42, childCount * 0.28));
      const children = branch.children.map((node, cIdx) => {
        const offset =
          childCount === 1
            ? 0
            : -spread / 2 + (cIdx / (childCount - 1)) * spread;
        const cAngle = angle + offset;
        const r = SUB_RADIUS + (cIdx % 2 === 1 ? 24 : 0);
        return {
          node,
          x: x + Math.cos(cAngle) * r,
          y: y + Math.sin(cAngle) * r,
        };
      });

      return { branch, x, y, angle, children };
    });
  }, [mindMap.branches]);

  const resetView = () => {
    setSelected(null);
    setTransform({ x: 0, y: 0, scale: 1 });
  };

  const zoomToNode = (targetX: number, targetY: number, scale = 1.65) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) {
      setTransform({ x: 0, y: 0, scale: 1 });
      return;
    }
    const baseScale = Math.min(rect.width / CANVAS_W, rect.height / CANVAS_H);
    const dx = (CENTER_X - targetX) * baseScale * scale;
    const dy = (CENTER_Y - targetY) * baseScale * scale;
    setTransform({ x: dx, y: dy, scale });
  };

  const handleToggleAll = () => {
    if (allExpanded) {
      setExpandedIds([]);
      setSelected(null);
      setTransform({ x: 0, y: 0, scale: 1 });
    } else {
      setExpandedIds(mindMap.branches.map((b) => b.id));
    }
  };

  const handleTapBranch = (item: PositionedBranch) => {
    if (dragStartRef.current?.moved) return;
    if (selected?.branch.id === item.branch.id && !selected.subNode) {
      resetView();
      return;
    }
    if (!expandedIds.includes(item.branch.id)) {
      setExpandedIds((prev) => [...prev, item.branch.id]);
    }
    setSelected({ branch: item.branch });
    zoomToNode(item.x, item.y, 1.55);
  };

  const handleTapSubNode = (
    item: PositionedBranch,
    subNode: MindMapSubNode,
    sx: number,
    sy: number,
  ) => {
    if (dragStartRef.current?.moved) return;
    if (selected?.subNode?.id === subNode.id) {
      resetView();
      return;
    }
    setSelected({ branch: item.branch, subNode });
    zoomToNode(sx, sy, 1.85);
  };

  // Pointer drag & 2-finger pinch zoom
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button[data-node="true"]')) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      dragStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        tx: transform.x,
        ty: transform.y,
        moved: false,
      };
      pinchStartRef.current = null;
    } else if (pointersRef.current.size === 2) {
      const pts = [...pointersRef.current.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist: Math.max(10, dist), scale: transform.scale };
      dragStartRef.current = null;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = [...pointersRef.current.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const nextScale = clamp(
        (dist / pinchStartRef.current.dist) * pinchStartRef.current.scale,
        0.55,
        2.8,
      );
      setTransform((prev) => ({ ...prev, scale: nextScale }));
      return;
    }

    if (dragStartRef.current && pointersRef.current.size === 1) {
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      if (Math.hypot(dx, dy) > 4) {
        dragStartRef.current.moved = true;
      }
      setTransform((prev) => ({
        ...prev,
        x: dragStartRef.current!.tx + dx,
        y: dragStartRef.current!.ty + dy,
      }));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }
    if (pointersRef.current.size === 0) {
      dragStartRef.current = null;
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.9;
    setTransform((prev) => ({
      ...prev,
      scale: clamp(prev.scale * factor, 0.55, 2.8),
    }));
  };

  if (mindMap.branches.length === 0) {
    return (
      <div className="bg-white border border-[#E5E7EB] rounded-2xl p-8 text-center text-[#6B7280]">
        Aucune carte mentale disponible pour cette fiche.
      </div>
    );
  }

  const activePalette = selected
    ? BRANCH_PALETTE[selected.branch.colorIndex % BRANCH_PALETTE.length]
    : null;
  const activeDetailTitle = selected?.subNode?.label ?? selected?.branch.label ?? '';
  const activeDetailText =
    selected?.subNode?.detail || selected?.branch.definition || '';
  const activeDetailExample =
    selected?.subNode?.example || selected?.branch.example || '';
  const activeDetailExcerpt =
    selected?.subNode?.sourceExcerpt || selected?.branch.sourceExcerpt || '';
  const activeDetailVerified = selected?.subNode?.sourceExcerpt
    ? !!selected.subNode.excerptVerified
    : !!selected?.branch.excerptVerified;

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-semibold text-[#111827]">
            Carte mentale interactive
          </h2>
          <p className="text-xs text-[#6B7280] mt-0.5">
            Touche une branche pour zoomer et afficher son détail. Glisse au doigt pour te déplacer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleAll}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#111827] bg-white border border-[#D1D5DB] hover:border-[#111827] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            {allExpanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                Tout replier
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                Tout déplier
              </>
            )}
          </button>

          <div className="inline-flex items-center rounded-lg border border-[#D1D5DB] bg-white overflow-hidden">
            <button
              type="button"
              aria-label="Dézoomer"
              onClick={() =>
                setTransform((prev) => ({
                  ...prev,
                  scale: clamp(prev.scale * 0.82, 0.55, 2.8),
                }))
              }
              className="min-h-[40px] px-2.5 text-[#374151] hover:bg-[#F3F4F6] cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Zoomer"
              onClick={() =>
                setTransform((prev) => ({
                  ...prev,
                  scale: clamp(prev.scale * 1.22, 0.55, 2.8),
                }))
              }
              className="min-h-[40px] px-2.5 text-[#374151] border-x border-[#E5E7EB] hover:bg-[#F3F4F6] cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Vue d’ensemble"
              onClick={resetView}
              className="min-h-[40px] inline-flex items-center gap-1 px-3 text-xs font-medium text-[#374151] hover:bg-[#F3F4F6] cursor-pointer"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Vue d’ensemble</span>
            </button>
          </div>
        </div>
      </div>

      {/* Interactive SVG Canvas */}
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        className="relative w-full h-[430px] sm:h-[540px] bg-white border border-[#E5E7EB] rounded-2xl overflow-hidden select-none touch-none cursor-grab active:cursor-grabbing"
      >
        <div
          className="w-full h-full flex items-center justify-center transition-transform duration-300 ease-out"
          style={{
            transform: `translate3d(${transform.x}px, ${transform.y}px, 0) scale(${transform.scale})`,
            transformOrigin: 'center center',
          }}
        >
          <svg
            viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
            className="w-full h-full max-w-full max-h-full overflow-visible"
            role="img"
            aria-label={`Carte mentale : ${mindMap.centralTopic}`}
          >
            {/* Connectors */}
            {layout.map((item) => {
              const palette = BRANCH_PALETTE[item.branch.colorIndex % BRANCH_PALETTE.length];
              const isExpanded = expandedIds.includes(item.branch.id);
              const mx = (CENTER_X + item.x) / 2;
              const my = (CENTER_Y + item.y) / 2;
              const ctrlX = mx + (CENTER_Y - item.y) * 0.08;
              const ctrlY = my + (item.x - CENTER_X) * 0.08;

              return (
                <g key={`links-${item.branch.id}`}>
                  <path
                    d={`M ${CENTER_X} ${CENTER_Y} Q ${ctrlX} ${ctrlY} ${item.x} ${item.y}`}
                    fill="none"
                    stroke={palette.stroke}
                    strokeWidth={selected?.branch.id === item.branch.id ? 5 : 3.5}
                    strokeLinecap="round"
                    opacity={
                      selected && selected.branch.id !== item.branch.id ? 0.25 : 0.85
                    }
                  />
                  {isExpanded &&
                    item.children.map((child) => (
                      <path
                        key={`sublink-${child.node.id}`}
                        d={`M ${item.x} ${item.y} L ${child.x} ${child.y}`}
                        fill="none"
                        stroke={palette.border}
                        strokeWidth={selected?.subNode?.id === child.node.id ? 3 : 2}
                        strokeLinecap="round"
                        opacity={
                          selected && selected.branch.id !== item.branch.id ? 0.2 : 0.9
                        }
                      />
                    ))}
                </g>
              );
            })}

            {/* Sub-nodes */}
            {layout.map((item) => {
              const palette = BRANCH_PALETTE[item.branch.colorIndex % BRANCH_PALETTE.length];
              const isExpanded = expandedIds.includes(item.branch.id);
              if (!isExpanded) return null;

              return item.children.map((child) => {
                const lines = wrapShortText(child.node.label, 20);
                const isNodeSelected = selected?.subNode?.id === child.node.id;
                const dimmed = selected && selected.branch.id !== item.branch.id;
                const w = 152;
                const h = lines.length > 1 ? 52 : 40;

                return (
                  <g
                    key={child.node.id}
                    transform={`translate(${child.x}, ${child.y})`}
                    opacity={dimmed ? 0.28 : 1}
                    style={{ cursor: 'pointer' }}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTapSubNode(item, child.node, child.x, child.y);
                    }}
                  >
                    <rect
                      x={-w / 2}
                      y={-h / 2}
                      width={w}
                      height={h}
                      rx={12}
                      fill={isNodeSelected ? palette.stroke : '#FFFFFF'}
                      stroke={palette.border}
                      strokeWidth={isNodeSelected ? 2.5 : 1.8}
                    />
                    <text
                      textAnchor="middle"
                      fill={isNodeSelected ? '#FFFFFF' : palette.text}
                      fontSize="13.5"
                      fontWeight="500"
                      dominantBaseline="middle"
                    >
                      {lines.map((line, lIdx) => (
                        <tspan
                          key={lIdx}
                          x={0}
                          dy={lIdx === 0 ? (lines.length > 1 ? '-0.48em' : '0em') : '1.18em'}
                        >
                          {line}
                        </tspan>
                      ))}
                    </text>
                  </g>
                );
              });
            })}

            {/* Main branch nodes */}
            {layout.map((item) => {
              const palette = BRANCH_PALETTE[item.branch.colorIndex % BRANCH_PALETTE.length];
              const lines = wrapShortText(item.branch.label, 18);
              const isBranchSelected =
                selected?.branch.id === item.branch.id && !selected.subNode;
              const dimmed = selected && selected.branch.id !== item.branch.id;
              const w = 186;
              const h = lines.length > 1 ? 66 : 52;

              return (
                <g
                  key={item.branch.id}
                  transform={`translate(${item.x}, ${item.y})`}
                  opacity={dimmed ? 0.35 : 1}
                  style={{ cursor: 'pointer' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleTapBranch(item);
                  }}
                >
                  <rect
                    x={-w / 2}
                    y={-h / 2}
                    width={w}
                    height={h}
                    rx={16}
                    fill={isBranchSelected ? palette.stroke : palette.soft}
                    stroke={palette.stroke}
                    strokeWidth={isBranchSelected ? 3.5 : 2.5}
                  />
                  <text
                    textAnchor="middle"
                    fill={isBranchSelected ? '#FFFFFF' : palette.text}
                    fontSize="16"
                    fontWeight="700"
                    dominantBaseline="middle"
                  >
                    {lines.map((line, lIdx) => (
                      <tspan
                        key={lIdx}
                        x={0}
                        dy={lIdx === 0 ? (lines.length > 1 ? '-0.5em' : '0em') : '1.2em'}
                      >
                        {line}
                      </tspan>
                    ))}
                  </text>
                </g>
              );
            })}

            {/* Central Topic Node */}
            <g
              transform={`translate(${CENTER_X}, ${CENTER_Y})`}
              style={{ cursor: 'pointer' }}
              onClick={(e) => {
                e.stopPropagation();
                resetView();
              }}
            >
              <rect
                x={-118}
                y={-52}
                width={236}
                height={104}
                rx={24}
                fill="#111827"
                stroke="#111827"
                strokeWidth={2}
              />
              {(() => {
                const lines = wrapShortText(mindMap.centralTopic, 18);
                return (
                  <text
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontSize="19"
                    fontWeight="700"
                    dominantBaseline="middle"
                  >
                    {lines.map((line, lIdx) => (
                      <tspan
                        key={lIdx}
                        x={0}
                        dy={lIdx === 0 ? (lines.length > 1 ? '-0.52em' : '0em') : '1.2em'}
                      >
                        {line}
                      </tspan>
                    ))}
                  </text>
                );
              })()}
            </g>
          </svg>
        </div>

        {/* Subtle zoom hint */}
        {selected && (
          <button
            type="button"
            data-node="true"
            onClick={resetView}
            className="absolute bottom-3 right-3 min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#111827] bg-white/95 border border-[#D1D5DB] rounded-lg shadow-sm cursor-pointer"
          >
            Revenir à la vue d’ensemble
          </button>
        )}
      </div>

      {/* Selected branch/sub-node detail card */}
      {selected && activePalette && (
        <div
          className="bg-white border-2 rounded-2xl p-5 sm:p-6 space-y-4 animate-fade-in"
          style={{ borderColor: activePalette.border }}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p
                className="text-xs font-semibold"
                style={{ color: activePalette.stroke }}
              >
                {selected.subNode
                  ? `${selected.branch.label} · Idée clé`
                  : 'Grande notion'}
              </p>
              <h3 className="mt-1 font-display text-xl font-bold text-[#111827]">
                {activeDetailTitle}
              </h3>
            </div>
            <button
              type="button"
              aria-label="Fermer le détail"
              onClick={resetView}
              className="p-1.5 text-[#6B7280] hover:text-[#111827] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {activeDetailText && (
            <p className="text-sm sm:text-base text-[#374151] leading-relaxed">
              {activeDetailText}
            </p>
          )}

          {activeDetailExample && (
            <div
              className="rounded-xl px-4 py-3 text-sm leading-relaxed"
              style={{
                backgroundColor: activePalette.soft,
                color: activePalette.text,
              }}
            >
              <span className="font-semibold">Exemple : </span>
              {activeDetailExample}
            </div>
          )}

          {activeDetailExcerpt && (
            <SourceExcerptBlock
              excerpt={activeDetailExcerpt}
              verified={activeDetailVerified}
              onJumpToSource={onJumpToSource}
              compact
            />
          )}

          {notionTestError && (
            <p className="text-xs text-[#B91C1C]">{notionTestError}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F1F3F6]">
            <button
              type="button"
              disabled={isTestingNotion}
              onClick={() => onTestNotion(selected.branch.label)}
              className="min-h-[46px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-xl transition-colors cursor-pointer disabled:opacity-60"
            >
              {isTestingNotion ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Préparation des 3 questions…
                </>
              ) : (
                <>
                  <Target className="w-4 h-4" />
                  Me tester sur cette notion
                </>
              )}
            </button>

            <button
              type="button"
              onClick={resetView}
              className="min-h-[42px] text-xs font-medium text-[#4B5563] hover:text-[#111827] underline underline-offset-4 cursor-pointer"
            >
              Vue d’ensemble
            </button>
          </div>
        </div>
      )}

      {/* Accessible mobile branch list directly underneath for quick one-tap access */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {layout.map((item) => {
          const palette = BRANCH_PALETTE[item.branch.colorIndex % BRANCH_PALETTE.length];
          const isSelected = selected?.branch.id === item.branch.id;
          return (
            <button
              key={`list-${item.branch.id}`}
              type="button"
              onClick={() => handleTapBranch(item)}
              className="text-left p-4 rounded-xl border bg-white hover:bg-[#F9FAFB] transition-colors space-y-1 cursor-pointer"
              style={{
                borderColor: isSelected ? palette.stroke : '#E5E7EB',
                borderLeftWidth: 4,
                borderLeftColor: palette.stroke,
              }}
            >
              <p className="text-sm font-semibold text-[#111827]">
                {item.branch.label}
              </p>
              <p className="text-xs text-[#6B7280] tabular-nums">
                {item.branch.children.length} sous-idée{item.branch.children.length > 1 ? 's' : ''}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
