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
        return match ? { ...n, data: match.data } : n;
      });
    });
  }, [initialNodes, setNodes]);

  const edges: Edge[] = useMemo(() => {
    const visibleIds = new Set(template.tables.slice(0, 4).map((t) => t.id));
    return template.relationships
      .filter((r) => visibleIds.has(r.sourceTableId) && visibleIds.has(r.targetTableId))
      .map((r) => ({
        id: r.id,
        source: r.sourceTableId,
        target: r.targetTableId,
        label: r.cardinality,
        type: 'smoothstep',
        animated: false,
        style: { stroke: '#10b981', strokeWidth: 1.75 },
        labelStyle: { fill: '#0f172a', fontSize: 11, fontWeight: 600, fontFamily: 'JetBrains Mono' },
        labelBgStyle: { fill: '#ecfdf5', stroke: '#a7f3d0', strokeWidth: 1 },
        labelBgPadding: [4, 2] as [number, number],
        labelBgBorderRadius: 4,
      }));
  }, [template]);

  return (
    <div className="h-[360px] sm:h-[440px] w-full bg-slate-50 dark:bg-slate-950 rounded-b-xl overflow-hidden">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        nodeTypes={previewNodeTypes}
        fitView
        fitViewOptions={{ padding: 0.16 }}
        proOptions={{ hideAttribution: true }}
        minZoom={0.5}
        maxZoom={1.5}
      >
        <Background variant={BackgroundVariant.Dots} gap={18} size={1} color="#94a3b8" />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}

const FAQS = [
  {
    q: 'Does DataArchitect connect to a live database server?',
    a: 'No. DataArchitect runs completely in your browser using IndexedDB and LocalStorage. It synthesizes DDL scripts, validates syntax statically, compares versions, and generates documentation without transmitting credentials or connecting to external servers.',
  },
  {
    q: 'Which SQL dialects are supported by the generator?',
    a: 'The SQL engine generates dialect-specific CREATE TABLE, ALTER TABLE, DROP TABLE, index, and foreign key statements for PostgreSQL, MySQL 8, SQLite, and Microsoft SQL Server (T-SQL), including proper identifier quoting and type mapping.',
  },
  {
    q: 'Is local demo authentication secure for production secrets?',
    a: 'No. Local registration and login use browser-side IndexedDB and LocalStorage solely to separate demo workspaces and demonstrate protected studio routes. Never store production passwords or sensitive data in browser demo storage.',
  },
  {
    q: 'Can I import existing SQL schemas or export my work?',
    a: 'Yes. You can import .sql DDL files (CREATE TABLE, ALTER TABLE FOREIGN KEY, CREATE INDEX) or .json DataArchitect project files, and export SQL scripts, Markdown documentation, CSV data dictionaries, or JSON backups.',
  },
];

export function LandingPage({ isAuthenticated, onOpenAuth, onOpenWorkspace }: LandingPageProps) {
  const [previewTemplateIdx, setPreviewTemplateIdx] = useState(0);
  const [selectedTableId, setSelectedTableId] = useState(SCHEMA_TEMPLATES[0].tables[0].id);
  const [demoDialect, setDemoDialect] = useState<SqlDialect>('postgresql');
  const [includeDrop, setIncludeDrop] = useState(false);
  const [includeAlterFk, setIncludeAlterFk] = useState(true);
  const [includeIndexes, setIncludeIndexes] = useState(true);
  const [copiedSql, setCopiedSql] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeTemplate = SCHEMA_TEMPLATES[previewTemplateIdx];
  const selectedTable =
    activeTemplate.tables.find((t) => t.id === selectedTableId) || activeTemplate.tables[0];

  const demoSql = useMemo(
    () =>
      generateDDL(activeTemplate.tables.slice(0, 4), activeTemplate.relationships, {
        ...DEFAULT_SQL_OPTIONS,
        dialect: demoDialect,
        includeDrop,
        includeForeignKeysAsAlter: includeAlterFk,
        includeIndexes,
      }),
    [activeTemplate, demoDialect, includeDrop, includeAlterFk, includeIndexes]
  );

  const handleCopySql = () => {
    navigator.clipboard?.writeText(demoSql);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 1800);
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            DataArchitect
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
            <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Capabilities
            </a>
            <a href="#sql-engine" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              SQL Engine
            </a>
            <a href="#documentation" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Documentation
            </a>
            <a href="#faq" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

