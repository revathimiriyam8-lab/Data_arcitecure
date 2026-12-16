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
