import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, GraduationCap, Link2, ShieldAlert, Wrench } from 'lucide-react';
import { analyzeNormalization, detectCycles } from '../../lib/schemaAnalysis';
import type { RelationshipDef, TableDef } from '../../types/schema';

interface NormalizationInspectorModuleProps {
  tables: TableDef[];
  relationships: RelationshipDef[];
  onMaterializeManyToMany: (relId: string) => void;
  onSelectTable: (tableId: string) => void;
  onSelectRelationship: (relId: string) => void;
}

const LESSON_STAGES = [
  {
    id: '0nf',
    label: 'Unnormalized (0NF)',
    summary: 'Repeating columns (item1, item2) and mixed customer/product attributes inside one flat table.',
    tables: [
      {
        name: 'raw_orders_sheet',
        columns: ['order_id (no PK)', 'customer_name', 'customer_email', 'item1_name', 'item1_price', 'item2_name', 'item2_price'],
      },
    ],
    issue: 'Violates 1NF: repeating item groups and non-atomic structure.',
  },
  {
    id: '1nf',
    label: 'First Normal Form (1NF)',
    summary: 'Every cell holds a single atomic value, repeating groups are split into rows, and a Primary Key is defined.',
    tables: [
      {
        name: 'order_lines_1nf',
        columns: ['order_id (PK)', 'line_no (PK)', 'customer_id', 'customer_name', 'product_id', 'product_title', 'unit_price', 'qty'],
      },
    ],
    issue: 'Violates 2NF: customer_name depends only on order_id, not the full composite key (order_id, line_no).',
  },
  {
    id: '2nf',
    label: 'Second Normal Form (2NF)',
    summary: 'Every non-key attribute depends on the ENTIRE primary key. Order headers and line items are separated.',
    tables: [
      {
        name: 'orders_2nf',
        columns: ['id (PK)', 'customer_id', 'customer_name', 'customer_email', 'placed_at'],
      },
      {
        name: 'order_items_2nf',
        columns: ['order_id (PK, FK)', 'product_id (PK)', 'qty', 'line_price'],
      },
    ],
    issue: 'Violates 3NF: customer_name & customer_email depend transitively on customer_id, not orders.id.',
  },
  {
    id: '3nf',
    label: 'Third Normal Form (3NF)',
    summary: 'No transitive dependencies: every non-key attribute depends only on the primary key of its own table.',
    tables: [
      { name: 'customers', columns: ['id (PK)', 'full_name', 'email'] },
      { name: 'orders', columns: ['id (PK)', 'customer_id (FK)', 'placed_at'] },
      { name: 'products', columns: ['id (PK)', 'title', 'unit_price'] },
      { name: 'order_items', columns: ['id (PK)', 'order_id (FK)', 'product_id (FK)', 'qty', 'line_price'] },
    ],
    issue: 'Satisfies 1NF, 2NF, and 3NF with clean referential integrity.',
  },
];

export function NormalizationInspectorModule({
  tables,
  relationships,
  onMaterializeManyToMany,
  onSelectTable,
  onSelectRelationship,
}: NormalizationInspectorModuleProps) {
  const [tab, setTab] = useState<'normalization' | 'relationships'>('normalization');
  const [lessonIdx, setLessonIdx] = useState(0);

  const findings = useMemo(() => analyzeNormalization(tables, relationships), [tables, relationships]);
  const cycles = useMemo(() => detectCycles(tables, relationships), [tables, relationships]);
  const tableMap = new Map(tables.map((t) => [t.id, t]));

  const currentLesson = LESSON_STAGES[lessonIdx];

  return (
    <div className="h-full flex flex-col bg-slate-50 dark:bg-slate-950">
      <div className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setTab('normalization')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
              tab === 'normalization'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            Normalization Analyzer &amp; Learning Lab
          </button>
          <button
            type="button"
            onClick={() => setTab('relationships')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
              tab === 'relationships'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            Relationship Inspector ({relationships.length})
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {tab === 'normalization' ? (
          <>
            {/* Live Audit of Current Schema */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Active Schema Normalization Audit (1NF – 3NF)
                </h2>
                <p className="text-xs text-slate-500">
                  Evaluates primary keys, repeating column groups, composite keys, M:N edges, and transitive foreign-attribute heuristics.
                </p>
              </div>

              <div className="space-y-3">
                {findings.map((f) => (
                  <div
                    key={f.id}
                    className={`p-4 rounded-lg border text-xs ${
                      f.severity === 'pass'
                        ? 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-900 dark:bg-emerald-950/30'
                        : 'border-amber-200 bg-amber-50/60 dark:border-amber-900 dark:bg-amber-950/30'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                        {f.severity === 'pass' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-amber-600" />
                        )}
                        <span>{f.normalForm}</span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono">{f.tableName}</span>
                        <span className="text-slate-400">·</span>
                        <span>{f.title}</span>
                      </div>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 mb-1.5">{f.explanation}</p>
                    <p className="text-emerald-800 dark:text-emerald-300 font-medium">
                      Recommendation: {f.recommendation}
                    </p>
                  </div>
                ))}
              </div>
            </section>

            {/* Interactive 1NF -> 2NF -> 3NF Learning Lab */}
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Interactive Normalization Workshop: 0NF → 3NF
                </h2>
                <p className="text-xs text-slate-500">
                  Step through each normal form to see how an unnormalized order sheet decomposes into a clean relational model.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
                {LESSON_STAGES.map((stage, idx) => (
                  <button
                    key={stage.id}
                    type="button"
                    onClick={() => setLessonIdx(idx)}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
                      lessonIdx === idx
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
                    }`}
                  >
                    {stage.label}
                  </button>
                ))}
              </div>

              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
                    {currentLesson.label}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{currentLesson.summary}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {currentLesson.tables.map((tbl) => (
                    <div
                      key={tbl.name}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden"
                    >
                      <div className="px-3 py-1.5 bg-slate-900 text-white font-mono text-xs font-semibold">
                        {tbl.name}
                      </div>
                      <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-[11px] font-mono">
                        {tbl.columns.map((c) => (
                          <li key={c} className="px-3 py-1 text-slate-700 dark:text-slate-300">
                            {c}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>

                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  Diagnostic: {currentLesson.issue}
                </p>
              </div>
            </section>
          </>
        ) : (
          <section className="space-y-4">
            {/* Cycle Detection Card */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
              <div className="flex items-center gap-2 mb-2">
                <ShieldAlert className="w-4 h-4 text-emerald-600" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Referential Cycle &amp; Dependency Audit
                </h2>
              </div>
              {cycles.length === 0 ? (
                <p className="text-xs text-emerald-700 dark:text-emerald-400">
                  Directed foreign-key graph is acyclic (DAG). Table creation and topological sample seeding order are unambiguous.
                </p>
              ) : (
                <div className="space-y-1.5 text-xs text-amber-700 dark:text-amber-300">
                  <p className="font-medium">Circular reference paths detected:</p>
                  {cycles.map((cycle, i) => (
                    <p key={i} className="font-mono">
                      {cycle.join(' → ')}
                    </p>
                  ))}
                </div>
              )}
            </div>

            {/* Relationship Matrix Table */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Foreign Key &amp; Cardinality Matrix
                </h2>
              </div>
              {relationships.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500">
                  No relationships defined. Connect two tables on the ER Canvas to inspect cardinality and cascades.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2.5 px-4 font-medium whitespace-nowrap">Constraint</th>
                        <th className="py-2.5 px-4 font-medium whitespace-nowrap">Parent (Source)</th>
                        <th className="py-2.5 px-4 font-medium whitespace-nowrap">Child (Foreign Key)</th>
                        <th className="py-2.5 px-4 font-medium whitespace-nowrap">Cardinality</th>
                        <th className="py-2.5 px-4 font-medium whitespace-nowrap">On Delete / Update</th>
                        <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {relationships.map((rel) => {
                        const src = tableMap.get(rel.sourceTableId);
                        const tgt = tableMap.get(rel.targetTableId);
                        const sc = src?.columns.find((c) => c.id === rel.sourceColumnId);
                        const tc = tgt?.columns.find((c) => c.id === rel.targetColumnId);
                        return (
                          <tr key={rel.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-4 font-mono font-medium text-slate-900 dark:text-white whitespace-nowrap">
                              {rel.name}
                            </td>
                            <td className="py-2.5 px-4 font-mono text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                              <button type="button" onClick={() => src && onSelectTable(src.id)} className="hover:underline cursor-pointer">
                                {src?.name}.{sc?.name}
                              </button>
                            </td>
                            <td className="py-2.5 px-4 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              <button type="button" onClick={() => tgt && onSelectTable(tgt.id)} className="hover:underline cursor-pointer">
                                {tgt?.name}.{tc?.name}
                              </button>
                            </td>
                            <td className="py-2.5 px-4 font-mono font-semibold whitespace-nowrap">{rel.cardinality}</td>
                            <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap">
                              {rel.onDelete} / {rel.onUpdate}
                            </td>
                            <td className="py-2.5 px-4 text-right space-x-2 whitespace-nowrap">
                              {rel.cardinality === 'M:N' && (
                                <button
                                  type="button"
                                  onClick={() => onMaterializeManyToMany(rel.id)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-600 text-white font-medium cursor-pointer"
                                >
                                  <Wrench className="w-3 h-3" />
                                  Junction
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onSelectRelationship(rel.id)}
                                className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 cursor-pointer"
                              >
                                Inspect
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
