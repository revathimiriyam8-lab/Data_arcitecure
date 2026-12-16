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
