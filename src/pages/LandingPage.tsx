import { useEffect, useMemo, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Database,
  KeyRound,
  Link2,
  Menu,
  X,
} from 'lucide-react';
import { SCHEMA_TEMPLATES } from '../data/templates';
import { generateDDL, DEFAULT_SQL_OPTIONS } from '../lib/sqlEngine';
import type { SqlDialect, TableDef } from '../types/schema';

interface LandingPageProps {
  isAuthenticated: boolean;
  onOpenAuth: (mode: 'login' | 'register') => void;
  onOpenWorkspace: () => void;
}

type PreviewTableData = {
  table: TableDef;
  selected: boolean;
  onSelect: (id: string) => void;
};

function PreviewTableNode({ data }: NodeProps) {
  const { table, selected, onSelect } = data as unknown as PreviewTableData;
  return (
    <div
      onClick={() => onSelect(table.id)}
      className={`w-60 rounded-lg border bg-white dark:bg-slate-900 shadow-sm transition-colors cursor-pointer ${
        selected
          ? 'border-emerald-500 ring-2 ring-emerald-500/20'
          : 'border-slate-200 dark:border-slate-700 hover:border-emerald-400'
      }`}
    >
      <Handle type="target" position={Position.Left} className="!w-2.5 !h-2.5 !bg-emerald-500 !border-2 !border-white dark:!border-slate-900" />
      <Handle type="source" position={Position.Right} className="!w-2.5 !h-2.5 !bg-emerald-500 !border-2 !border-white dark:!border-slate-900" />
      <div className="px-3 py-2 bg-slate-900 text-white rounded-t-[7px] flex items-center justify-between">
        <span className="text-xs font-semibold font-mono truncate">{table.name}</span>
        <span className="text-[11px] text-emerald-400 font-mono tabular-nums">{table.columns.length} cols</span>
      </div>
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {table.columns.slice(0, 5).map((col) => (
          <div key={col.id} className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 min-w-0">
              {col.isPrimaryKey ? (
                <KeyRound className="w-3 h-3 text-amber-500 shrink-0" />
              ) : col.isForeignKey ? (
                <Link2 className="w-3 h-3 text-emerald-500 shrink-0" />
              ) : (
                <span className="w-3 shrink-0" />
              )}
              <span className="font-mono text-slate-800 dark:text-slate-200 truncate">{col.name}</span>
            </div>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
              {col.dataType}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

const previewNodeTypes = { previewTable: PreviewTableNode };

function InteractiveErPreview({
  templateIndex,
  selectedTableId,
  onSelectTable,
}: {
  templateIndex: number;
  selectedTableId: string;
  onSelectTable: (id: string) => void;
}) {
  const template = SCHEMA_TEMPLATES[templateIndex];

  const initialNodes: Node[] = useMemo(
    () =>
      template.tables.slice(0, 4).map((t, idx) => ({
        id: t.id,
        type: 'previewTable',
        position:
          idx === 0
            ? { x: 24, y: 28 }
            : idx === 1
            ? { x: 320, y: 20 }
            : idx === 2
            ? { x: 24, y: 245 }
            : { x: 320, y: 245 },
        data: { table: t, selected: t.id === selectedTableId, onSelect: onSelectTable },
      })),
    [template, selectedTableId, onSelectTable]
  );

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes);

  // Sync nodes when template or selection changes
  useEffect(() => {
    setNodes((prev) => {
      if (prev.length !== initialNodes.length || prev[0]?.id !== initialNodes[0]?.id) {
        return initialNodes;
      }
      return prev.map((n) => {
        const match = initialNodes.find((init) => init.id === n.id);
