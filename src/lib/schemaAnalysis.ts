import type {
  CaseStyle,
  ColumnDef,
  NamingConventionConfig,
  RelationshipDef,
  SqlDialect,
  TableDef,
} from '../types/schema';
import { mapColumnType, quoteIdent } from './sqlEngine';

// 1. SCHEMA COMPARISON & MIGRATION GENERATOR
export interface ColumnDiff {
  columnName: string;
  status: 'added' | 'removed' | 'modified';
  details: string[];
}

export interface TableDiff {
  tableName: string;
  status: 'added' | 'removed' | 'modified' | 'unchanged';
  columnDiffs: ColumnDiff[];
  indexChanges: string[];
}

export interface SchemaDiffResult {
  tableDiffs: TableDiff[];
  summary: { added: number; removed: number; modified: number; unchanged: number };
  migrationSql: string;
}

export function compareSchemas(
  baseTables: TableDef[],
  targetTables: TableDef[],
  dialect: SqlDialect
): SchemaDiffResult {
  const baseMap = new Map(baseTables.map((t) => [t.name.toLowerCase(), t]));
  const targetMap = new Map(targetTables.map((t) => [t.name.toLowerCase(), t]));
  const allNames = Array.from(new Set([...baseMap.keys(), ...targetMap.keys()])).sort();

  const tableDiffs: TableDiff[] = [];
  const migrationLines: string[] = [
    `-- Schema Migration Script (${dialect.toUpperCase()})`,
    '-- Base -> Target structural diff',
    '',
  ];

  let added = 0;
  let removed = 0;
  let modified = 0;
  let unchanged = 0;

  for (const key of allNames) {
    const base = baseMap.get(key);
    const target = targetMap.get(key);

    if (!base && target) {
      added++;
      tableDiffs.push({
        tableName: target.name,
        status: 'added',
        columnDiffs: target.columns.map((c) => ({
          columnName: c.name,
          status: 'added',
          details: [`Added ${mapColumnType(c, dialect)}`],
        })),
        indexChanges: target.indexes.map((i) => `+ Index ${i.name}`),
      });
      const colLines = target.columns.map(
        (c) => `  ${quoteIdent(c.name, dialect)} ${mapColumnType(c, dialect)}${c.isNullable ? '' : ' NOT NULL'}`
      );
      migrationLines.push(`CREATE TABLE ${quoteIdent(target.name, dialect)} (\n${colLines.join(',\n')}\n);`, '');
      continue;
    }

    if (base && !target) {
      removed++;
      tableDiffs.push({
        tableName: base.name,
        status: 'removed',
        columnDiffs: base.columns.map((c) => ({
          columnName: c.name,
          status: 'removed',
          details: ['Table dropped'],
        })),
        indexChanges: [],
      });
      migrationLines.push(`DROP TABLE IF EXISTS ${quoteIdent(base.name, dialect)};`, '');
      continue;
    }

    if (base && target) {
      const baseCols = new Map(base.columns.map((c) => [c.name.toLowerCase(), c]));
      const targetCols = new Map(target.columns.map((c) => [c.name.toLowerCase(), c]));
      const colNames = Array.from(new Set([...baseCols.keys(), ...targetCols.keys()]));
      const columnDiffs: ColumnDiff[] = [];

      for (const cKey of colNames) {
        const bc = baseCols.get(cKey);
        const tc = targetCols.get(cKey);
        if (!bc && tc) {
          columnDiffs.push({
            columnName: tc.name,
            status: 'added',
            details: [`Type ${mapColumnType(tc, dialect)}`],
          });
          migrationLines.push(
            `ALTER TABLE ${quoteIdent(target.name, dialect)} ADD COLUMN ${quoteIdent(tc.name, dialect)} ${mapColumnType(tc, dialect)}${tc.isNullable ? '' : ' NOT NULL'};`
          );
        } else if (bc && !tc) {
          columnDiffs.push({
            columnName: bc.name,
            status: 'removed',
            details: ['Column removed'],
          });
          migrationLines.push(
            `ALTER TABLE ${quoteIdent(target.name, dialect)} DROP COLUMN ${quoteIdent(bc.name, dialect)};`
          );
        } else if (bc && tc) {
          const diffs: string[] = [];
          if (bc.dataType !== tc.dataType || (bc.length || '') !== (tc.length || '')) {
            diffs.push(`Type: ${bc.dataType}${bc.length ? `(${bc.length})` : ''} → ${tc.dataType}${tc.length ? `(${tc.length})` : ''}`);
          }
          if (bc.isNullable !== tc.isNullable) {
            diffs.push(`Nullable: ${bc.isNullable ? 'NULL' : 'NOT NULL'} → ${tc.isNullable ? 'NULL' : 'NOT NULL'}`);
          }
          if (bc.isPrimaryKey !== tc.isPrimaryKey) {
            diffs.push(`PK: ${bc.isPrimaryKey} → ${tc.isPrimaryKey}`);
          }
          if ((bc.defaultValue || '') !== (tc.defaultValue || '')) {
            diffs.push(`Default: ${bc.defaultValue || 'none'} → ${tc.defaultValue || 'none'}`);
          }
          if (diffs.length > 0) {
            columnDiffs.push({ columnName: tc.name, status: 'modified', details: diffs });
            if (dialect === 'postgresql') {
              migrationLines.push(
                `ALTER TABLE ${quoteIdent(target.name, dialect)} ALTER COLUMN ${quoteIdent(tc.name, dialect)} TYPE ${mapColumnType(tc, dialect)};`
              );
            } else if (dialect === 'mysql') {
              migrationLines.push(
                `ALTER TABLE ${quoteIdent(target.name, dialect)} MODIFY COLUMN ${quoteIdent(tc.name, dialect)} ${mapColumnType(tc, dialect)};`
              );
            } else if (dialect === 'sqlserver') {
              migrationLines.push(
                `ALTER TABLE ${quoteIdent(target.name, dialect)} ALTER COLUMN ${quoteIdent(tc.name, dialect)} ${mapColumnType(tc, dialect)};`
              );
            } else {
              migrationLines.push(
                `-- SQLite: recreate table ${target.name} to alter column ${tc.name}`
              );
            }
          }
        }
      }

      const baseIdxNames = new Set(base.indexes.map((i) => i.name));
      const targetIdxNames = new Set(target.indexes.map((i) => i.name));
      const indexChanges: string[] = [];
      target.indexes.forEach((i) => {
        if (!baseIdxNames.has(i.name)) indexChanges.push(`+ Added index ${i.name}`);
      });
      base.indexes.forEach((i) => {
        if (!targetIdxNames.has(i.name)) indexChanges.push(`- Removed index ${i.name}`);
      });

      if (columnDiffs.length > 0 || indexChanges.length > 0) {
        modified++;
        tableDiffs.push({ tableName: target.name, status: 'modified', columnDiffs, indexChanges });
      } else {
        unchanged++;
        tableDiffs.push({ tableName: target.name, status: 'unchanged', columnDiffs: [], indexChanges: [] });
      }
    }
  }

  return {
    tableDiffs,
    summary: { added, removed, modified, unchanged },
    migrationSql: migrationLines.join('\n'),
  };
}

// 2. NORMALIZATION ANALYZER (1NF / 2NF / 3NF)
export interface NormalizationFinding {
  id: string;
  normalForm: '1NF' | '2NF' | '3NF';
  severity: 'warning' | 'pass';
  tableName: string;
  title: string;
  explanation: string;
  recommendation: string;
}

export function analyzeNormalization(
  tables: TableDef[],
  relationships: RelationshipDef[]
): NormalizationFinding[] {
  const findings: NormalizationFinding[] = [];

  for (const table of tables) {
    const pkCols = table.columns.filter((c) => c.isPrimaryKey);

    // 1NF Check: Missing primary key
    if (pkCols.length === 0) {
      findings.push({
        id: `nf1-pk-${table.id}`,
        normalForm: '1NF',
        severity: 'warning',
        tableName: table.name,
        title: 'Missing Primary Key for row uniqueness',
        explanation: `Table "${table.name}" lacks a primary key, risking duplicate tuples and violating First Normal Form.`,
        recommendation: 'Add a surrogate primary key (e.g. "id") or designate a unique natural key.',
      });
    }

    // 1NF Check: Repeating groups (e.g. phone1, phone2, tag_1, tag_2, address_list)
    const numberedGroups = new Map<string, string[]>();
    for (const col of table.columns) {
      const m = col.name.match(/^([a-zA-Z_]+?)_?(\d+)$/);
      if (m) {
        const stem = m[1].toLowerCase();
        const arr = numberedGroups.get(stem) || [];
        arr.push(col.name);
        numberedGroups.set(stem, arr);
      }
      if (/(?:_list|_csv|_array|_tags|comma)/i.test(col.name) && (col.dataType === 'TEXT' || col.dataType === 'VARCHAR')) {
        findings.push({
          id: `nf1-atom-${col.id}`,
          normalForm: '1NF',
          severity: 'warning',
          tableName: table.name,
          title: `Potential non-atomic multi-valued column "${col.name}"`,
          explanation: `Column "${col.name}" suggests delimited lists inside a single cell.`,
          recommendation: `Extract "${col.name}" into a separate child table with a 1:N foreign key to "${table.name}".`,
