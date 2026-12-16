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
              className="w-full px-2.5 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>

          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2.5">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Parent Table (Referenced)</label>
              <select
                value={selectedRel.sourceTableId}
                onChange={(e) => {
                  const nextTbl = tables.find((t) => t.id === e.target.value);
                  const nextCol = nextTbl?.columns.find((c) => c.isPrimaryKey) || nextTbl?.columns[0];
                  onUpdateRelationship({
                    ...selectedRel,
                    sourceTableId: e.target.value,
                    sourceColumnId: nextCol?.id || '',
                  });
                }}
                className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
              >
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Parent Column</label>
              <select
                value={selectedRel.sourceColumnId}
                onChange={(e) => onUpdateRelationship({ ...selectedRel, sourceColumnId: e.target.value })}
                className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
              >
                {(srcTable?.columns || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.dataType})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2.5">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Child Table (Foreign Key)</label>
              <select
                value={selectedRel.targetTableId}
                onChange={(e) => {
                  const nextTbl = tables.find((t) => t.id === e.target.value);
                  const nextCol = nextTbl?.columns.find((c) => c.isForeignKey) || nextTbl?.columns[0];
                  onUpdateRelationship({
                    ...selectedRel,
                    targetTableId: e.target.value,
                    targetColumnId: nextCol?.id || '',
                  });
                }}
                className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
              >
                {tables.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Child Foreign Key Column</label>
              <select
                value={selectedRel.targetColumnId}
                onChange={(e) => onUpdateRelationship({ ...selectedRel, targetColumnId: e.target.value })}
                className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
              >
                {(tgtTable?.columns || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.dataType})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Cardinality</label>
            <div className="grid grid-cols-3 gap-1.5">
              {(['1:1', '1:N', 'M:N'] as Cardinality[]).map((card) => (
                <button
                  key={card}
                  type="button"
                  onClick={() => onUpdateRelationship({ ...selectedRel, cardinality: card })}
                  className={`py-1.5 rounded border font-mono font-semibold cursor-pointer ${
                    selectedRel.cardinality === card
                      ? 'bg-emerald-600 border-emerald-500 text-white'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {card}
                </button>
              ))}
            </div>
          </div>

          {selectedRel.cardinality === 'M:N' && (
            <div className="p-3 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 space-y-2">
              <p className="text-[11px] text-emerald-900 dark:text-emerald-200">
                Logical M:N relationships require an associative junction table for SQL DDL deployment.
              </p>
              <button
                type="button"
                onClick={() => onMaterializeManyToMany(selectedRel.id)}
                className="w-full py-1.5 px-3 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" />
                Materialize Junction Table
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">ON DELETE</label>
              <select
                value={selectedRel.onDelete}
                onChange={(e) =>
                  onUpdateRelationship({ ...selectedRel, onDelete: e.target.value as ReferentialAction })
                }
                className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              >
                <option value="RESTRICT">RESTRICT</option>
                <option value="CASCADE">CASCADE</option>
                <option value="SET NULL">SET NULL</option>
                <option value="NO ACTION">NO ACTION</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">ON UPDATE</label>
              <select
                value={selectedRel.onUpdate}
                onChange={(e) =>
                  onUpdateRelationship({ ...selectedRel, onUpdate: e.target.value as ReferentialAction })
                }
                className="w-full px-2 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              >
                <option value="CASCADE">CASCADE</option>
                <option value="RESTRICT">RESTRICT</option>
                <option value="SET NULL">SET NULL</option>
                <option value="NO ACTION">NO ACTION</option>
              </select>
            </div>
          </div>
        </div>
      </aside>
    );
  }

  // 2. TABLE PROPERTIES PANEL
  if (selectedTable) {
    const addColumn = () => {
      const nextCol: ColumnDef = {
        id: generateId('col'),
        name: `column_${selectedTable.columns.length + 1}`,
        dataType: 'VARCHAR',
        length: '120',
        isPrimaryKey: false,
        isForeignKey: false,
        isUnique: false,
        isNullable: true,
      };
      onUpdateTable({
        ...selectedTable,
        columns: [...selectedTable.columns, nextCol],
      });
    };

    const updateCol = (colId: string, patch: Partial<ColumnDef>) => {
      onUpdateTable({
        ...selectedTable,
        columns: selectedTable.columns.map((c) => {
          if (c.id !== colId) return c;
          const merged = { ...c, ...patch };
          if (merged.isPrimaryKey) merged.isNullable = false;
          return merged;
        }),
      });
    };

    const moveCol = (index: number, dir: -1 | 1) => {
      const target = index + dir;
      if (target < 0 || target >= selectedTable.columns.length) return;
      const next = [...selectedTable.columns];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      onUpdateTable({ ...selectedTable, columns: next });
    };

    const deleteCol = (colId: string) => {
      onUpdateTable({
        ...selectedTable,
        columns: selectedTable.columns.filter((c) => c.id !== colId),
        indexes: selectedTable.indexes.map((idx) => ({
          ...idx,
          columnIds: idx.columnIds.filter((id) => id !== colId),
        })),
      });
    };

    const addIndex = () => {
      const firstCol = selectedTable.columns[0];
      const nextIdx: IndexDef = {
        id: generateId('idx'),
        name: `idx_${selectedTable.name}_${firstCol ? firstCol.name : 'col'}`,
        columnIds: firstCol ? [firstCol.id] : [],
        type: 'BTREE',
        isUnique: false,
      };
      onUpdateTable({
        ...selectedTable,
        indexes: [...selectedTable.indexes, nextIdx],
      });
    };

    const updateIndex = (idxId: string, patch: Partial<IndexDef>) => {
      onUpdateTable({
        ...selectedTable,
        indexes: selectedTable.indexes.map((i) => (i.id === idxId ? { ...i, ...patch } : i)),
      });
    };

    const deleteIndex = (idxId: string) => {
      onUpdateTable({
        ...selectedTable,
        indexes: selectedTable.indexes.filter((i) => i.id !== idxId),
      });
    };

    return (
      <aside className="w-full lg:w-96 shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-full">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            <label className="block text-[10px] font-medium text-slate-400">Table Name</label>
            <input
              type="text"
              value={selectedTable.name}
              onChange={(e) => onUpdateTable({ ...selectedTable, name: e.target.value })}
              placeholder="table_name"
              className="w-full font-mono text-sm font-semibold text-slate-900 dark:text-white bg-transparent border-b border-transparent hover:border-slate-300 focus:border-emerald-500 focus:outline-none py-0.5"
            />
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onDuplicateTable(selectedTable.id)}
              title="Duplicate table"
              className="p-1.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDeleteTable(selectedTable.id)}
              title="Delete table"
              className="p-1.5 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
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

        {/* Sub-tabs */}
        <div className="px-4 pt-2.5 pb-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 bg-slate-50 dark:bg-slate-950/40">
          {(
            [
              { id: 'columns', label: `Columns (${selectedTable.columns.length})` },
              { id: 'indexes', label: `Indexes (${selectedTable.indexes.length})` },
              { id: 'settings', label: 'Table Meta' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTableTab(t.id)}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                tableTab === t.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {tableTab === 'columns' && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Column Definitions</span>
                <button
                  type="button"
                  onClick={addColumn}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Add Column
                </button>
              </div>

              <div className="space-y-2.5">
                {selectedTable.columns.map((col, idx) => (
                  <div
                    key={col.id}
                    className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2 text-xs"
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={col.name}
                        onChange={(e) => updateCol(col.id, { name: e.target.value })}
                        placeholder="column_name"
                        className="flex-1 min-w-0 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs font-medium"
                      />
                      <button
                        type="button"
                        onClick={() => moveCol(idx, -1)}
                        disabled={idx === 0}
                        aria-label="Move column up"
                        className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveCol(idx, 1)}
                        disabled={idx === selectedTable.columns.length - 1}
                        aria-label="Move column down"
                        className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCol(col.id)}
                        aria-label="Delete column"
                        className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-12 gap-1.5">
                      <select
                        value={ALL_TYPES.includes(col.dataType.toUpperCase()) ? col.dataType.toUpperCase() : 'VARCHAR'}
                        onChange={(e) => updateCol(col.id, { dataType: e.target.value })}
                        className="col-span-7 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]"
                      >
                        {ALL_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={col.length || ''}
                        onChange={(e) => updateCol(col.id, { length: e.target.value })}
                        placeholder="len (e.g. 255)"
                        className="col-span-5 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {(
                        [
                          { key: 'isPrimaryKey', label: 'PK', activeCls: 'bg-amber-500 text-white border-amber-500' },
                          { key: 'isForeignKey', label: 'FK', activeCls: 'bg-emerald-600 text-white border-emerald-600' },
                          { key: 'isUnique', label: 'UQ', activeCls: 'bg-sky-600 text-white border-sky-600' },
                          { key: 'isNullable', label: 'NULL', activeCls: 'bg-slate-700 text-white border-slate-700' },
                          { key: 'isAutoIncrement', label: 'AI', activeCls: 'bg-indigo-600 text-white border-indigo-600' },
                        ] as const
                      ).map((flag) => {
                        const checked = Boolean(col[flag.key]);
                        return (
                          <button
                            key={flag.key}
                            type="button"
                            onClick={() => updateCol(col.id, { [flag.key]: !checked })}
                            className={`px-2 py-0.5 rounded border font-mono text-[10px] font-semibold transition-colors cursor-pointer ${
                              checked
                                ? flag.activeCls
                                : 'border-slate-300 dark:border-slate-700 text-slate-500 bg-white dark:bg-slate-900'
                            }`}
                          >
                            {flag.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <input
                        type="text"
                        value={col.defaultValue || ''}
                        onChange={(e) => updateCol(col.id, { defaultValue: e.target.value })}
                        placeholder="Default value"
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]"
                      />
                      <input
                        type="text"
                        value={col.comment || ''}
                        onChange={(e) => updateCol(col.id, { comment: e.target.value })}
                        placeholder="Column comment"
                        className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {tableTab === 'indexes' && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">Index Definitions</span>
                <button
                  type="button"
                  onClick={addIndex}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Add Index
                </button>
              </div>

              {selectedTable.indexes.length === 0 ? (
                <p className="text-xs text-slate-500 py-4 text-center">
                  No secondary indexes defined on this table.
                </p>
              ) : (
                <div className="space-y-3">
                  {selectedTable.indexes.map((index) => (
                    <div
                      key={index.id}
                      className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 space-y-2 text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={index.name}
                          onChange={(e) => updateIndex(index.id, { name: e.target.value })}
                          className="flex-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => deleteIndex(index.id)}
                          aria-label="Delete index"
                          className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          value={index.type}
                          onChange={(e) =>
                            updateIndex(index.id, {
                              type: e.target.value as IndexType,
                              isUnique: e.target.value === 'UNIQUE' ? true : index.isUnique,
                            })
                          }
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]"
                        >
                          <option value="BTREE">BTREE</option>
                          <option value="HASH">HASH</option>
                          <option value="GIN">GIN</option>
                          <option value="UNIQUE">UNIQUE</option>
                        </select>
                        <label className="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={index.isUnique}
                            onChange={(e) => updateIndex(index.id, { isUnique: e.target.checked })}
                            className="accent-emerald-600"
                          />
                          Unique
                        </label>
                      </div>

                      <div>
                        <p className="text-[11px] text-slate-500 mb-1">Indexed Columns:</p>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedTable.columns.map((col) => {
                            const included = index.columnIds.includes(col.id);
                            return (
                              <button
                                key={col.id}
                                type="button"
                                onClick={() => {
                                  const nextIds = included
                                    ? index.columnIds.filter((id) => id !== col.id)
                                    : [...index.columnIds, col.id];
                                  updateIndex(index.id, { columnIds: nextIds });
                                }}
                                className={`px-2 py-0.5 rounded border font-mono text-[11px] cursor-pointer ${
                                  included
                                    ? 'bg-emerald-600 border-emerald-500 text-white'
                                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {col.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {tableTab === 'settings' && (
            <div className="space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Table Comment / Documentation
                </label>
                <textarea
                  rows={3}
                  value={selectedTable.comment || ''}
                  onChange={(e) => onUpdateTable({ ...selectedTable, comment: e.target.value })}
                  placeholder="Describe entity responsibility..."
                  className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Header Accent Color
                </label>
                <div className="flex items-center gap-2">
                  {(['emerald', 'slate', 'sky', 'amber', 'rose'] as const).map((color) => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => onUpdateTable({ ...selectedTable, accent: color })}
                      className={`px-2.5 py-1 rounded border text-[11px] capitalize cursor-pointer ${
                        selectedTable.accent === color
                          ? 'border-emerald-500 ring-2 ring-emerald-500/20 font-semibold'
                          : 'border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {color}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>
    );
  }

  // 3. NO SELECTION: SCHEMA OVERVIEW, RELATIONSHIP BUILDER & VALIDATION PANEL
  const effectiveSource = tables.some((t) => t.id === relSourceId) ? relSourceId : tables[0]?.id || '';
  const effectiveTarget = tables.some((t) => t.id === relTargetId)
    ? relTargetId
    : tables[1]?.id || tables[0]?.id || '';

  return (
    <aside className="w-full lg:w-88 shrink-0 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col h-full overflow-y-auto">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Schema Inspector</h3>
          <p className="text-[11px] text-slate-500">Select a table or edge to edit properties</p>
        </div>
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

      <div className="p-4 space-y-5 text-xs">
        <button
          type="button"
          onClick={onAddTable}
          className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          New Entity Table
        </button>

        {tables.length >= 2 && (
          <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2.5">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
              <Link2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Connect Relationship</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] text-slate-500 mb-0.5">Parent Table</label>
                <select
                  value={effectiveSource}
                  onChange={(e) => setRelSourceId(e.target.value)}
                  className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]"
                >
                  {tables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-0.5">Child Table</label>
                <select
                  value={effectiveTarget}
                  onChange={(e) => setRelTargetId(e.target.value)}
                  className="w-full px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]"
                >
                  {tables.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Relationship cardinality"
                value={relCardinality}
                onChange={(e) => setRelCardinality(e.target.value as Cardinality)}
                className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-[11px]"
              >
                <option value="1:N">1:N</option>
                <option value="1:1">1:1</option>
                <option value="M:N">M:N</option>
              </select>
              <button
                type="button"
                disabled={!effectiveSource || !effectiveTarget || effectiveSource === effectiveTarget}
                onClick={() => onCreateRelationship(effectiveSource, effectiveTarget, relCardinality)}
                className="flex-1 py-1 px-2.5 rounded bg-slate-900 dark:bg-emerald-600 text-white font-medium disabled:opacity-40 cursor-pointer"
              >
                Link Foreign Key
              </button>
            </div>
          </div>
        )}

        <div>
          <h4 className="font-semibold text-slate-800 dark:text-slate-200 mb-2">
            Structural Diagnostics ({validationIssues.length})
          </h4>
          {validationIssues.length === 0 ? (
            <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300">
              No structural schema errors or warnings detected.
            </div>
          ) : (
            <div className="space-y-2">
              {validationIssues.map((issue) => (
                <button
                  key={issue.id}
                  type="button"
                  onClick={() => {
                    if (issue.tableId) onSelectTable(issue.tableId);
                    else if (issue.relationshipId) onSelectRelationship(issue.relationshipId);
                  }}
                  className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-400 transition-colors flex items-start gap-2 cursor-pointer"
                >
                  {issue.severity === 'error' ? (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  ) : issue.severity === 'warning' ? (
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  ) : (
                    <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="font-mono text-[10px] font-semibold text-slate-500">{issue.code}</p>
                    <p className="text-slate-700 dark:text-slate-300 leading-snug">{issue.message}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1 text-[11px] text-slate-500">
          <p className="font-semibold text-slate-700 dark:text-slate-300">Studio Shortcuts</p>
          <p>Undo: Ctrl/Cmd + Z</p>
          <p>Redo: Ctrl/Cmd + Y or Ctrl/Cmd + Shift + Z</p>
          <p>Connect FK: Drag right handle → left handle or use Connect Relationship above</p>
        </div>
      </div>
    </aside>
  );
}
