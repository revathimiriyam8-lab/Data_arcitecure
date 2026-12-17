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
