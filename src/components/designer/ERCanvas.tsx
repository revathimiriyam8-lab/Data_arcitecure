import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import {
  Grid,
  KeyRound,
  LayoutGrid,
  Link2,
  Map as MapIcon,
  Maximize2,
  Plus,
} from 'lucide-react';
import type { RelationshipDef, TableDef } from '../../types/schema';

interface ERCanvasProps {
  tables: TableDef[];
  relationships: RelationshipDef[];
  selectedTableId: string | null;
  selectedRelationshipId: string | null;
  onSelectTable: (tableId: string | null) => void;
  onSelectRelationship: (relId: string | null) => void;
  onUpdateTablePosition: (tableId: string, pos: { x: number; y: number }) => void;
  onAutoAlignTables: () => void;
  onAddTable: () => void;
  onConnectTables: (sourceTableId: string, targetTableId: string) => void;
}

const ACCENT_HEADERS: Record<NonNullable<TableDef['accent']>, string> = {
  emerald: 'bg-emerald-700 text-white',
  slate: 'bg-slate-800 text-white',
  sky: 'bg-sky-700 text-white',
  amber: 'bg-amber-700 text-white',
  rose: 'bg-rose-700 text-white',
};

type EntityNodeData = {
  table: TableDef;
  isSelected: boolean;
};

function EntityTableNode({ data }: NodeProps) {
  const { table, isSelected } = data as unknown as EntityNodeData;
  const headerClass = ACCENT_HEADERS[table.accent || 'slate'];

  return (
    <div
      className={`w-68 rounded-lg border bg-white dark:bg-slate-900 shadow-sm transition-shadow ${
        isSelected
          ? 'border-emerald-500 ring-2 ring-emerald-500/25 shadow-md'
          : 'border-slate-300 dark:border-slate-700 hover:border-emerald-400'
      }`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!w-3 !h-3 !bg-emerald-500 !border-2 !border-white dark:!border-slate-900"
      />
      <Handle
        type="source"
        position={Position.Right}
        className="!w-3 !h-3 !bg-emerald-500 !border-2 !border-white dark:!border-slate-900"
      />

      <div className={`px-3 py-2 rounded-t-[7px] flex items-center justify-between gap-2 ${headerClass}`}>
        <span className="font-mono text-xs font-semibold truncate">{table.name}</span>
        <span className="font-mono text-[10px] opacity-85 tabular-nums shrink-0">
          {table.columns.length} cols
        </span>
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto">
        {table.columns.length === 0 ? (
          <div className="px-3 py-3 text-[11px] text-slate-400 italic">No columns defined</div>
        ) : (
          table.columns.map((col) => (
            <div
              key={col.id}
              className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {col.isPrimaryKey ? (
                  <KeyRound className="w-3 h-3 text-amber-500 shrink-0" aria-label="Primary Key" />
                ) : col.isForeignKey ? (
                  <Link2 className="w-3 h-3 text-emerald-500 shrink-0" aria-label="Foreign Key" />
                ) : (
                  <span className="w-3 shrink-0" />
                )}
                <span
                  className={`font-mono truncate ${
                    col.isPrimaryKey
                      ? 'font-semibold text-slate-900 dark:text-white'
                      : 'text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {col.name}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                <span>{col.length ? `${col.dataType}(${col.length})` : col.dataType}</span>
                {col.isUnique && !col.isPrimaryKey && (
                  <span className="text-sky-600 dark:text-sky-400 font-semibold">UQ</span>
                )}
                {col.isNullable && <span className="text-slate-400">?</span>}
              </div>
            </div>
          ))
        )}
      </div>

      {table.indexes.length > 0 && (
        <div className="px-3 py-1.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 rounded-b-[7px] text-[10px] font-mono text-slate-500 flex items-center justify-between">
          <span>Indexes</span>
          <span className="tabular-nums">{table.indexes.length}</span>
        </div>
      )}
    </div>
  );
}

const nodeTypes = { entityTable: EntityTableNode };

function CanvasInner({
  tables,
  relationships,
  selectedTableId,
  selectedRelationshipId,
  onSelectTable,
  onSelectRelationship,
  onUpdateTablePosition,
  onAutoAlignTables,
  onAddTable,
  onConnectTables,
}: ERCanvasProps) {
  const { fitView } = useReactFlow();
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [showMinimap, setShowMinimap] = useState(true);

  const flowNodes: Node[] = useMemo(
    () =>
      tables.map((t) => ({
        id: t.id,
        type: 'entityTable',
        position: t.position,
        selected: t.id === selectedTableId,
        data: {
          table: t,
          isSelected: t.id === selectedTableId,
        },
      })),
    [tables, selectedTableId]
  );

  const flowEdges: Edge[] = useMemo(
    () =>
      relationships.map((r) => {
        const isSel = r.id === selectedRelationshipId;
        return {
          id: r.id,
          source: r.sourceTableId,
          target: r.targetTableId,
          label: `${r.cardinality} · ${r.onDelete}`,
          type: 'smoothstep',
          selected: isSel,
          style: {
            stroke: isSel ? '#059669' : '#64748b',
            strokeWidth: isSel ? 2.5 : 1.75,
          },
          labelStyle: {
            fill: isSel ? '#065f46' : '#0f172a',
            fontSize: 10,
            fontWeight: 600,
            fontFamily: 'JetBrains Mono',
          },
          labelBgStyle: {
            fill: isSel ? '#d1fae5' : '#f8fafc',
            stroke: isSel ? '#10b981' : '#cbd5e1',
            strokeWidth: 1,
          },
          labelBgPadding: [5, 3] as [number, number],
          labelBgBorderRadius: 4,
        };
      }),
    [relationships, selectedRelationshipId]
  );

  const [nodes, setNodes, onNodesChange] = useNodesState(flowNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(flowEdges);

  useEffect(() => {
    setNodes(flowNodes);
  }, [flowNodes, setNodes]);

  useEffect(() => {
    setEdges(flowEdges);
  }, [flowEdges, setEdges]);

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (connection.source && connection.target && connection.source !== connection.target) {
        onConnectTables(connection.source, connection.target);
      }
    },
    [onConnectTables]
  );

  return (
    <div className="relative w-full h-full bg-slate-50 dark:bg-slate-950">
      {/* Floating Canvas Toolbar */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-1.5 p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-sm backdrop-blur-xs">
        <button
          type="button"
          onClick={onAddTable}
