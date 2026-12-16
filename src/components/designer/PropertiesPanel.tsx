import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Copy,
  Info,
  Link2,
  Plus,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { CANONICAL_DATA_TYPES } from '../../data/templates';
import { generateId } from '../../lib/storage';
import type {
  Cardinality,
  ColumnDef,
  IndexDef,
  IndexType,
  ReferentialAction,
  RelationshipDef,
  TableDef,
  ValidationIssue,
} from '../../types/schema';

interface PropertiesPanelProps {
  tables: TableDef[];
  relationships: RelationshipDef[];
  selectedTableId: string | null;
  selectedRelationshipId: string | null;
  validationIssues: ValidationIssue[];
  onUpdateTable: (table: TableDef) => void;
  onDeleteTable: (tableId: string) => void;
  onDuplicateTable: (tableId: string) => void;
  onCreateRelationship: (sourceTableId: string, targetTableId: string, cardinality: Cardinality) => void;
  onUpdateRelationship: (rel: RelationshipDef) => void;
  onDeleteRelationship: (relId: string) => void;
  onMaterializeManyToMany: (relId: string) => void;
  onSelectTable: (tableId: string) => void;
  onSelectRelationship: (relId: string) => void;
  onAddTable: () => void;
  onCloseMobile?: () => void;
}

const ALL_TYPES = Object.values(CANONICAL_DATA_TYPES).flat();

export function PropertiesPanel({
  tables,
  relationships,
  selectedTableId,
  selectedRelationshipId,
  validationIssues,
  onUpdateTable,
  onDeleteTable,
  onDuplicateTable,
  onCreateRelationship,
  onUpdateRelationship,
  onDeleteRelationship,
  onMaterializeManyToMany,
  onSelectTable,
  onSelectRelationship,
  onAddTable,
  onCloseMobile,
}: PropertiesPanelProps) {
  const [tableTab, setTableTab] = useState<'columns' | 'indexes' | 'settings'>('columns');
  const [relSourceId, setRelSourceId] = useState<string>('');
  const [relTargetId, setRelTargetId] = useState<string>('');
  const [relCardinality, setRelCardinality] = useState<Cardinality>('1:N');

  const selectedTable = tables.find((t) => t.id === selectedTableId) || null;
  const selectedRel = relationships.find((r) => r.id === selectedRelationshipId) || null;

  // 1. RELATIONSHIP INSPECTOR PANEL
  if (selectedRel) {
    const srcTable = tables.find((t) => t.id === selectedRel.sourceTableId);
    const tgtTable = tables.find((t) => t.id === selectedRel.targetTableId);

    return (
      <aside className="w-full lg:w-88 shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-full overflow-y-auto">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">Relationship</p>
            <h3 className="text-sm font-semibold font-mono text-slate-900 dark:text-white truncate">
              {selectedRel.name}
            </h3>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onDeleteRelationship(selectedRel.id)}
              aria-label="Delete relationship"
              className="p-1.5 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            {onCloseMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close inspector"
                className="lg:hidden p-1.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="p-4 space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              Constraint Name
            </label>
            <input
              type="text"
              value={selectedRel.name}
              onChange={(e) => onUpdateRelationship({ ...selectedRel, name: e.target.value })}
