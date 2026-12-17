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

          <div className="flex items-center gap-2 shrink-0">
            {isAuthenticated ? (
              <button
                type="button"
                onClick={onOpenWorkspace}
                className="px-4 py-2 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Studio
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpenAuth('login')}
                className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign In
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav className="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-6 py-4 space-y-3 text-sm font-medium">
            <a
              href="#capabilities"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-slate-700 dark:text-slate-300 hover:text-emerald-600"
            >
              Capabilities
            </a>
            <a
              href="#sql-engine"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-slate-700 dark:text-slate-300 hover:text-emerald-600"
            >
              SQL Engine
            </a>
            <a
              href="#documentation"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-slate-700 dark:text-slate-300 hover:text-emerald-600"
            >
              Documentation
            </a>
            <a
              href="#faq"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-slate-700 dark:text-slate-300 hover:text-emerald-600"
            >
              FAQ
            </a>
            {!isAuthenticated && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenAuth('register');
                  }}
                  className="px-3.5 py-2 rounded-lg bg-emerald-600 text-white text-xs font-medium cursor-pointer"
                >
                  Create Account
                </button>
              </div>
            )}
          </nav>
        )}
      </header>

      {/* Hero Section */}
      <section id="top" className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950">
        <div className="max-w-6xl mx-auto px-6 py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-center">
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mb-3">
                Data Modeling Studio · Local-First Architecture
              </p>
              <h1
                style={{ textWrap: 'balance' }}
                className="text-4xl lg:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.1] mb-5"
              >
                Design Better Data. Architect Better Systems.
              </h1>
              <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed mb-8">
                Model relational entities visually, enforce normalization and naming standards, compare schema versions, and generate clean DDL across PostgreSQL, MySQL, SQLite, and SQL Server directly in your browser.
              </p>

              <div className="flex flex-wrap items-center gap-4 mb-8">
                <button
                  type="button"
                  onClick={isAuthenticated ? onOpenWorkspace : () => onOpenAuth('register')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isAuthenticated ? 'Enter Studio Workspace' : 'Create Local Account'}
                  <ArrowRight className="w-4 h-4" />
                </button>
                {!isAuthenticated && (
                  <button
                    type="button"
                    onClick={() => onOpenAuth('login')}
                    className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium text-slate-800 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Sign In / Demo Access
                  </button>
                )}
              </div>

              <div className="pt-6 border-t border-slate-200 dark:border-slate-800 grid grid-cols-3 gap-4 text-xs">
                <div>
                  <p className="font-mono text-lg font-semibold text-slate-900 dark:text-white tabular-nums">4</p>
                  <p className="text-slate-500 dark:text-slate-400">SQL Dialects</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-semibold text-slate-900 dark:text-white tabular-nums">1NF–3NF</p>
                  <p className="text-slate-500 dark:text-slate-400">Normalization Checks</p>
                </div>
                <div>
                  <p className="font-mono text-lg font-semibold text-slate-900 dark:text-white tabular-nums">100%</p>
                  <p className="text-slate-500 dark:text-slate-400">Browser IndexedDB</p>
                </div>
              </div>
            </div>

            {/* Interactive ER Diagram Preview */}
            <div className="lg:col-span-7 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 shadow-sm flex flex-col overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-900 text-white">
                <div className="flex items-center gap-2 text-xs">
                  <Database className="w-4 h-4 text-emerald-400" />
                  <span className="font-medium">Interactive ER Preview</span>
                  <span className="text-slate-400 hidden sm:inline">· Drag tables or click to inspect</span>
                </div>
                <div className="flex items-center gap-1 bg-slate-800 p-0.5 rounded-md">
                  {SCHEMA_TEMPLATES.slice(0, 2).map((tpl, idx) => (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        setPreviewTemplateIdx(idx);
                        setSelectedTableId(tpl.tables[0].id);
                      }}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        previewTemplateIdx === idx
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {tpl.name}
                    </button>
                  ))}
                </div>
              </div>

              <ReactFlowProvider>
                <InteractiveErPreview
                  templateIndex={previewTemplateIdx}
                  selectedTableId={selectedTableId}
                  onSelectTable={setSelectedTableId}
                />
              </ReactFlowProvider>

              <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                <span>
                  Selected entity: <strong className="font-mono text-slate-900 dark:text-white">{selectedTable.name}</strong>
                  {' · '}
                  <span className="tabular-nums">{selectedTable.columns.length} columns</span>
                  {' · '}
                  <span className="tabular-nums">{selectedTable.indexes.length} indexes</span>
                </span>
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                  Zoom, pan &amp; drag enabled
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Capabilities & Database Concepts */}
      <section id="capabilities" className="max-w-6xl mx-auto px-6 py-16 lg:py-20 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-2xl mb-12">
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mb-2">
            Supported Relational Modeling Concepts
          </p>
          <h2 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white mb-3">
            Built for rigorous entity-relationship engineering
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
            Every constraint, index, cardinality edge, and naming standard translates deterministically between visual diagrams and dialect-accurate SQL DDL.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-10">
          {[
            {
              num: '01.',
              title: 'Visual ER Modeling & Cardinality',
              desc: 'Author tables, columns, primary keys, foreign keys, unique constraints, defaults, and 1:1, 1:N, and M:N relationship lines with undo/redo history.',
            },
            {
              num: '02.',
              title: 'Multi-Dialect DDL Synthesis',
              desc: 'Compile schema models to PostgreSQL, MySQL, SQLite, or SQL Server scripts with CREATE TABLE, ALTER TABLE, DROP TABLE, and index definitions.',
            },
            {
              num: '03.',
              title: 'Schema Diff & Version Snapshots',
              desc: 'Capture immutable version checkpoints, compare any two revisions side-by-side, and emit ALTER/CREATE/DROP migration scripts automatically.',
            },
            {
              num: '04.',
              title: '1NF–3NF Normalization Analyzer',
              desc: 'Detect missing primary keys, repeating column groups, composite-key risks, and transitive dependencies with guided interactive normalization lessons.',
            },
            {
              num: '05.',
              title: 'Naming Convention Governance',
              desc: 'Enforce snake_case, camelCase, PascalCase, primary/foreign key patterns, and index prefixes across every table with one-click automated fixes.',
            },
            {
              num: '06.',
              title: 'SQL Import, Docs & Sample Seeds',
              desc: 'Parse existing .sql DDL files onto the canvas, export Markdown/CSV data dictionaries, and synthesize referentially consistent sample INSERT datasets.',
            },
          ].map((item) => (
            <div key={item.num} className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <p className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-2">
                {item.num}
              </p>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-2">
                {item.title}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* SQL Generation Demonstration */}
      <section id="sql-engine" className="bg-slate-900 text-slate-100 py-16 lg:py-20">
        <div className="max-w-6xl mx-auto px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5">
              <p className="text-xs font-medium text-emerald-400 mb-2">
                SQL Development Engine
              </p>
              <h2 className="text-3xl font-bold tracking-tight text-white mb-4">
                Live multi-dialect DDL demonstration
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed mb-6">
                Switch dialects and DDL options below to inspect how the "{activeTemplate.name}" model compiles into clean, dialect-compliant SQL statements.
              </p>

              <div className="space-y-4 mb-6">
                <div>
                  <span className="block text-xs font-medium text-slate-400 mb-2">Target Dialect</span>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'postgresql', label: 'PostgreSQL' },
                        { id: 'mysql', label: 'MySQL 8' },
                        { id: 'sqlite', label: 'SQLite' },
                        { id: 'sqlserver', label: 'SQL Server' },
                      ] as const
                    ).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setDemoDialect(d.id)}
                        className={`px-3 py-2 rounded-lg text-xs font-medium text-left border transition-colors cursor-pointer ${
                          demoDialect === d.id
                            ? 'bg-emerald-600 border-emerald-500 text-white'
                            : 'bg-slate-800/70 border-slate-700 text-slate-300 hover:border-slate-600'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2 pt-2">
                  <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeDrop}
                      onChange={(e) => setIncludeDrop(e.target.checked)}
                      className="rounded border-slate-600 accent-emerald-500"
                    />
                    Include DROP TABLE statements
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeAlterFk}
                      onChange={(e) => setIncludeAlterFk(e.target.checked)}
                      className="rounded border-slate-600 accent-emerald-500"
                    />
                    Emit foreign keys via ALTER TABLE (inline for SQLite)
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeIndexes}
                      onChange={(e) => setIncludeIndexes(e.target.checked)}
                      className="rounded border-slate-600 accent-emerald-500"
                    />
                    Include CREATE INDEX statements
                  </label>
                </div>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed">
                Note: All SQL generation and syntax validation run locally in the browser. DataArchitect never claims execution against a live database server.
              </p>
            </div>

            <div className="lg:col-span-7 border border-slate-800 rounded-xl bg-slate-950 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between bg-slate-900/80">
                <span className="font-mono text-xs text-slate-300">
                  {activeTemplate.name.toLowerCase().replace(/\s+/g, '_')}.{demoDialect}.sql
                </span>
                <button
                  type="button"
                  onClick={handleCopySql}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {copiedSql ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedSql ? 'Copied' : 'Copy SQL'}
                </button>
              </div>
              <pre className="p-4 text-xs font-mono text-emerald-200/90 overflow-auto max-h-[420px] leading-relaxed">
                {demoSql}
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* Use Cases & Documentation Preview */}
      <section id="documentation" className="max-w-6xl mx-auto px-6 py-16 lg:py-20 border-b border-slate-200 dark:border-slate-800">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-5">
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mb-2">
              Use Cases &amp; Data Governance
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white mb-4">
              From system design review to data dictionary
            </h2>
            <div className="space-y-5 text-sm text-slate-600 dark:text-slate-400">
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-white mb-1">Backend &amp; Platform Teams</h3>
                <p>Prototype multi-tenant SaaS schemas, audit foreign-key cascade behaviors, and export versioned SQL diffs before writing migrations.</p>
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-white mb-1">Data Architects &amp; Analysts</h3>
                <p>Generate structured CSV and Markdown data dictionaries directly from ER models so column semantics stay aligned with DDL.</p>
              </div>
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-white mb-1">Engineering Education</h3>
                <p>Practice 1NF, 2NF, and 3NF decomposition with automated structural diagnostics and guided examples.</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Data Dictionary Preview · {selectedTable.name}
              </span>
              <span className="font-mono text-xs text-slate-500">Markdown / CSV Exportable</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4 font-medium">Column</th>
                    <th className="py-2.5 px-4 font-medium">Type</th>
                    <th className="py-2.5 px-4 font-medium">Constraints</th>
                    <th className="py-2.5 px-4 font-medium">Default</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {selectedTable.columns.map((col) => (
                    <tr key={col.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-2.5 px-4 font-mono font-medium text-slate-900 dark:text-slate-100">
                        {col.name}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-300">
                        {col.length ? `${col.dataType}(${col.length})` : col.dataType}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-emerald-700 dark:text-emerald-400">
                        {[
                          col.isPrimaryKey ? 'PK' : '',
                          col.isForeignKey ? 'FK' : '',
                          col.isUnique ? 'UQ' : '',
                          !col.isNullable ? 'NOT NULL' : 'NULL',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-500">
                        {col.defaultValue || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="max-w-4xl mx-auto px-6 py-16 lg:py-20">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mb-8">
          Frequently Asked Questions
        </h2>
        <div className="divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={item.q}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full py-4 flex items-center justify-between gap-4 text-left cursor-pointer"
                >
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">
                    {item.q}
                  </span>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                </button>
                {isOpen && (
                  <p className="pb-4 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50">
        <div className="max-w-6xl mx-auto px-6 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-xs text-slate-500 dark:text-slate-400">
          <div>
            <p className="font-semibold text-slate-900 dark:text-white text-sm mb-1">
              DataArchitect — Data Modeling Studio
            </p>
            <p>
              Local browser-first ER modeling &amp; SQL architecture studio. No external database connections.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6">
            <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-white">Capabilities</a>
            <a href="#sql-engine" className="hover:text-slate-900 dark:hover:text-white">SQL Engine</a>
            <a href="#faq" className="hover:text-slate-900 dark:hover:text-white">FAQ</a>
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="text-slate-800 dark:text-slate-200 font-medium hover:underline cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="text-emerald-700 dark:text-emerald-400 font-medium hover:underline cursor-pointer"
            >
              Register
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
