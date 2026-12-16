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
        });
      }
    }

    for (const [stem, cols] of numberedGroups.entries()) {
      if (cols.length >= 2) {
        findings.push({
          id: `nf1-rep-${table.id}-${stem}`,
          normalForm: '1NF',
          severity: 'warning',
          tableName: table.name,
          title: `Repeating column group detected (${cols.join(', ')})`,
          explanation: `Multiple numbered columns for "${stem}" represent repeating groups that violate 1NF atomicity.`,
          recommendation: `Move "${stem}" values into a child table "${table.name}_${stem}s" referencing "${table.name}".`,
        });
      }
    }

    // 2NF Check: Composite PK partial dependency risk
    if (pkCols.length > 1) {
      const nonKeyCols = table.columns.filter((c) => !c.isPrimaryKey && !c.isForeignKey);
      if (nonKeyCols.length > 0) {
        findings.push({
          id: `nf2-comp-${table.id}`,
          normalForm: '2NF',
          severity: 'warning',
          tableName: table.name,
          title: `Composite Primary Key (${pkCols.map((p) => p.name).join(', ')}) with non-key attributes`,
          explanation: `Ensure every non-key column (${nonKeyCols.map((c) => c.name).join(', ')}) depends on the ENTIRE composite key, not just one part of it.`,
          recommendation: 'Split partially dependent attributes into the parent entity they belong to.',
        });
      }
    }

    // 3NF Check: Transitive dependency heuristics (e.g. city + state + zip/postal, customer_id + customer_name + customer_email)
    const nonKeyNames = table.columns.filter((c) => !c.isPrimaryKey).map((c) => c.name.toLowerCase());
    const fkPrefixes = table.columns
      .filter((c) => c.isForeignKey)
      .map((c) => c.name.replace(/_id$/i, '').toLowerCase())
      .filter((p) => p.length > 2);

    for (const prefix of fkPrefixes) {
      const shadowed = nonKeyNames.filter(
        (n) => n.startsWith(`${prefix}_`) && n !== `${prefix}_id`
      );
      if (shadowed.length > 0) {
        findings.push({
          id: `nf3-trans-${table.id}-${prefix}`,
          normalForm: '3NF',
          severity: 'warning',
          tableName: table.name,
          title: `Possible transitive dependency on "${prefix}_id"`,
          explanation: `Columns (${shadowed.join(', ')}) appear to describe the referenced "${prefix}" entity rather than "${table.name}".`,
          recommendation: `Keep "${shadowed.join(', ')}" on the parent "${prefix}" table and query via JOIN.`,
        });
      }
    }

    if (
      nonKeyNames.some((n) => /zip|postal/.test(n)) &&
      nonKeyNames.some((n) => /city/.test(n)) &&
      nonKeyNames.some((n) => /state|province/.test(n))
    ) {
      findings.push({
        id: `nf3-geo-${table.id}`,
        normalForm: '3NF',
        severity: 'warning',
        tableName: table.name,
        title: 'Address postal transitive dependency heuristic',
        explanation: 'Postal/ZIP codes often functionally determine city and state/region.',
        recommendation: 'If strict 3NF is required for address analytics, normalize postal codes into a lookup table.',
      });
    }
  }

  // Check M:N relationships not yet materialized
  for (const rel of relationships) {
    if (rel.cardinality === 'M:N') {
      const src = tables.find((t) => t.id === rel.sourceTableId)?.name || 'source';
      const tgt = tables.find((t) => t.id === rel.targetTableId)?.name || 'target';
      findings.push({
        id: `nf1-mn-${rel.id}`,
        normalForm: '1NF',
        severity: 'warning',
        tableName: `${src} ↔ ${tgt}`,
        title: 'Logical M:N edge requires junction table',
        explanation: 'Relational databases cannot represent M:N directly without a bridge/junction table.',
        recommendation: `Materialize a "${src}_${tgt}" junction table with composite or surrogate PK and two 1:N foreign keys.`,
      });
    }
  }

  if (findings.length === 0 && tables.length > 0) {
    findings.push({
      id: 'nf-all-pass',
      normalForm: '3NF',
      severity: 'pass',
      tableName: 'All Entities',
      title: 'Schema satisfies automated 1NF, 2NF, and 3NF structural checks',
      explanation: 'Every table has a primary key, no repeating column groups were detected, and no transitive foreign-entity attributes were flagged.',
      recommendation: 'Continue reviewing semantic functional dependencies as new columns are added.',
    });
  }

  return findings;
}

// 3. RELATIONSHIP INSPECTOR & CYCLE DETECTION
export function detectCycles(tables: TableDef[], relationships: RelationshipDef[]): string[][] {
  const adj = new Map<string, string[]>();
  tables.forEach((t) => adj.set(t.id, []));
  relationships.forEach((r) => {
    const list = adj.get(r.sourceTableId) || [];
    list.push(r.targetTableId);
    adj.set(r.sourceTableId, list);
  });

  const visited = new Set<string>();
  const stack = new Set<string>();
  const cycles: string[][] = [];
  const tableName = (id: string) => tables.find((t) => t.id === id)?.name || id;

  function dfs(node: string, path: string[]) {
    visited.add(node);
    stack.add(node);
    for (const next of adj.get(node) || []) {
      if (!visited.has(next)) {
        dfs(next, [...path, next]);
      } else if (stack.has(next)) {
        const idx = path.indexOf(next);
        if (idx >= 0) {
          cycles.push(path.slice(idx).concat(next).map(tableName));
        }
      }
    }
    stack.delete(node);
  }

  for (const t of tables) {
    if (!visited.has(t.id)) dfs(t.id, [t.id]);
  }
  return cycles;
}

// 4. NAMING CONVENTION CHECKER & AUTO-FIXER
export function convertCase(input: string, style: CaseStyle): string {
  const words = input
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/[\s-]+/g, '_')
    .split('_')
    .map((w) => w.trim())
    .filter(Boolean);

  if (words.length === 0) return input;
  if (style === 'snake_case') return words.map((w) => w.toLowerCase()).join('_');
  if (style === 'PascalCase') return words.map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase()).join('');
  return words
    .map((w, i) => (i === 0 ? w.toLowerCase() : w[0].toUpperCase() + w.slice(1).toLowerCase()))
    .join('');
}

export function isMatchingCase(input: string, style: CaseStyle): boolean {
  return input === convertCase(input, style);
}

export interface NamingViolation {
  id: string;
  targetType: 'table' | 'column' | 'index';
  tableId: string;
  columnId?: string;
  indexId?: string;
  currentName: string;
  suggestedName: string;
  rule: string;
}

export function auditNamingConventions(
  tables: TableDef[],
  config: NamingConventionConfig
): NamingViolation[] {
  const violations: NamingViolation[] = [];

  for (const table of tables) {
    let expectedTable = convertCase(table.name, config.tableCase);
    if (config.tablePlural === 'plural' && !expectedTable.endsWith('s')) {
      expectedTable = `${expectedTable}s`;
    } else if (config.tablePlural === 'singular' && expectedTable.endsWith('s') && expectedTable.length > 2) {
      expectedTable = expectedTable.slice(0, -1);
    }

    if (table.name !== expectedTable) {
      violations.push({
        id: `nv-tbl-${table.id}`,
        targetType: 'table',
        tableId: table.id,
        currentName: table.name,
        suggestedName: expectedTable,
        rule: `Table must be ${config.tableCase} (${config.tablePlural})`,
      });
    }

    for (const col of table.columns) {
      const converted = convertCase(col.name, config.columnCase);
      if (col.name !== converted) {
        violations.push({
          id: `nv-col-${col.id}`,
          targetType: 'column',
          tableId: table.id,
          columnId: col.id,
          currentName: col.name,
          suggestedName: converted,
          rule: `Column must use ${config.columnCase}`,
        });
      } else if (col.isPrimaryKey && table.columns.filter((c) => c.isPrimaryKey).length === 1) {
        const expectedPk =
          config.pkPattern === 'id'
            ? convertCase('id', config.columnCase)
            : config.pkPattern === '{table}_id'
            ? convertCase(`${table.name}_id`, config.columnCase)
            : convertCase(`pk_${table.name}`, config.columnCase);
        if (col.name !== expectedPk) {
          violations.push({
            id: `nv-pk-${col.id}`,
            targetType: 'column',
            tableId: table.id,
            columnId: col.id,
            currentName: col.name,
            suggestedName: expectedPk,
            rule: `Single Primary Key should follow pattern "${config.pkPattern}"`,
          });
        }
      }
    }

    for (const idx of table.indexes) {
      const prefix = idx.isUnique ? config.uniquePrefix : config.indexPrefix;
      if (prefix && !idx.name.startsWith(prefix)) {
        violations.push({
          id: `nv-idx-${idx.id}`,
          targetType: 'index',
          tableId: table.id,
          indexId: idx.id,
          currentName: idx.name,
          suggestedName: `${prefix}${idx.name.replace(/^(idx_|uq_)/, '')}`,
          rule: `Index should start with "${prefix}"`,
        });
      }
    }
  }

  return violations;
}

// 5. DOCUMENTATION & DATA DICTIONARY GENERATORS
export function generateSchemaMarkdown(
  projectName: string,
  description: string,
  dialect: SqlDialect,
  tables: TableDef[],
  relationships: RelationshipDef[]
): string {
  const lines: string[] = [
    `# ${projectName}`,
    '',
    description || 'Database architecture specification.',
    '',
    `- **Target Dialect:** ${dialect.toUpperCase()}`,
    `- **Entities:** ${tables.length}`,
    `- **Relationships:** ${relationships.length}`,
    `- **Generated:** ${new Date().toISOString().split('T')[0]}`,
    '',
    '## Entity-Relationship Summary',
    '',
  ];

  const tableMap = new Map(tables.map((t) => [t.id, t]));
  if (relationships.length === 0) {
    lines.push('_No foreign-key relationships defined._', '');
  } else {
    lines.push('| Constraint | Parent (Source) | Child (Target) | Cardinality | On Delete | On Update |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const r of relationships) {
      const src = tableMap.get(r.sourceTableId);
      const tgt = tableMap.get(r.targetTableId);
      const sc = src?.columns.find((c) => c.id === r.sourceColumnId);
      const tc = tgt?.columns.find((c) => c.id === r.targetColumnId);
      lines.push(
        `| \`${r.name}\` | \`${src?.name}.${sc?.name}\` | \`${tgt?.name}.${tc?.name}\` | ${r.cardinality} | ${r.onDelete} | ${r.onUpdate} |`
      );
    }
    lines.push('');
  }

  lines.push('## Table Specifications', '');
  for (const table of tables) {
    lines.push(`### \`${table.name}\``);
    if (table.comment) lines.push('', table.comment);
    lines.push('');
    lines.push('| Column | Type | Keys | Nullable | Default | Description |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const col of table.columns) {
      const keys = [col.isPrimaryKey ? 'PK' : '', col.isForeignKey ? 'FK' : '', col.isUnique ? 'UQ' : '']
        .filter(Boolean)
        .join(', ');
      const typeStr = col.length ? `${col.dataType}(${col.length})` : col.dataType;
      lines.push(
        `| \`${col.name}\` | \`${typeStr}\` | ${keys || '—'} | ${col.isNullable ? 'YES' : 'NO'} | ${col.defaultValue ? `\`${col.defaultValue}\`` : '—'} | ${col.comment || '—'} |`
      );
    }
    if (table.indexes.length > 0) {
      lines.push('');
      lines.push('**Indexes:**');
      for (const idx of table.indexes) {
        const colNames = idx.columnIds
          .map((id) => table.columns.find((c) => c.id === id)?.name)
          .filter(Boolean)
          .join(', ');
        lines.push(`- \`${idx.name}\` (${idx.type}): \`(${colNames})\``);
      }
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function generateDataDictionaryCSV(tables: TableDef[]): string {
  const header = ['Table', 'Column', 'DataType', 'Length', 'PK', 'FK', 'Unique', 'Nullable', 'Default', 'Description'];
  const rows = [header.join(',')];
  const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;

  for (const t of tables) {
    for (const c of t.columns) {
      rows.push(
        [
          esc(t.name),
          esc(c.name),
          esc(c.dataType),
          esc(c.length || ''),
          c.isPrimaryKey ? 'YES' : 'NO',
          c.isForeignKey ? 'YES' : 'NO',
          c.isUnique ? 'YES' : 'NO',
          c.isNullable ? 'YES' : 'NO',
          esc(c.defaultValue || ''),
          esc(c.comment || ''),
        ].join(',')
      );
    }
  }
  return rows.join('\n');
}

// 6. SAMPLE DATA GENERATOR (WITH TOPOLOGICAL FK INTEGRITY)
function sampleValueForColumn(col: ColumnDef, rowIdx: number): string | number | boolean {
  const name = col.name.toLowerCase();
  const type = col.dataType.toUpperCase();

  if (type === 'UUID') {
    const hex = (rowIdx + 1).toString(16).padStart(4, '0');
    return `550e8400-e29b-41d4-a716-44665544${hex}`;
  }
  if (type === 'BOOLEAN') {
    return rowIdx % 2 === 0;
  }
  if (col.isPrimaryKey && ['INT', 'BIGINT', 'SMALLINT', 'SERIAL', 'BIGSERIAL'].includes(type)) {
    return rowIdx + 1;
  }
  if (name.includes('email')) return `user${rowIdx + 1}@example.org`;
  if (name.includes('full_name') || name === 'name') {
    const names = ['Elena Vance', 'Marcus Chen', 'Priya Nair', 'David Kowalski', 'Sofia Lindqvist', 'Noah Alvarez'];
    return names[rowIdx % names.length];
  }
  if (name.includes('sku')) return `SKU-${1000 + rowIdx}`;
  if (name.includes('mrn')) return `MRN-${80000 + rowIdx}`;
  if (name.includes('currency')) return 'USD';
  if (name.includes('status')) {
    const statuses = ['active', 'pending', 'completed', 'scheduled'];
    return statuses[rowIdx % statuses.length];
  }
  if (name.includes('tier')) return ['standard', 'pro', 'enterprise'][rowIdx % 3];
  if (name.includes('provider')) return ['stripe', 'adyen', 'ach'][rowIdx % 3];
  if (name.includes('direction')) return rowIdx % 2 === 0 ? 'DEBIT' : 'CREDIT';
  if (['INT', 'BIGINT', 'SMALLINT'].includes(type)) return (rowIdx + 1) * 10;
  if (['DECIMAL', 'NUMERIC', 'FLOAT', 'DOUBLE'].includes(type)) {
    return Number(((rowIdx + 1) * 24.5).toFixed(2));
  }
  if (type === 'DATE') return `2026-03-${String((rowIdx % 28) + 1).padStart(2, '0')}`;
  if (type.includes('TIME')) return `2026-03-${String((rowIdx % 28) + 1).padStart(2, '0')}T10:${String((rowIdx * 7) % 60).padStart(2, '0')}:00Z`;
  if (type.includes('JSON')) return JSON.stringify({ seq: rowIdx + 1, active: true });
  return `${col.name}_${rowIdx + 1}`;
}

export function generateSampleDataset(
  tables: TableDef[],
  relationships: RelationshipDef[],
  rowCount: number,
  dialect: SqlDialect
): { byTable: Record<string, Array<Record<string, unknown>>>; sqlInserts: string } {
  // Topological sort so parent tables generate PKs first
  const sorted: TableDef[] = [];
  const visited = new Set<string>();

  function visit(t: TableDef) {
    if (visited.has(t.id)) return;
    visited.add(t.id);
    const parentRels = relationships.filter((r) => r.targetTableId === t.id);
    for (const rel of parentRels) {
      const parent = tables.find((p) => p.id === rel.sourceTableId);
      if (parent && parent.id !== t.id) visit(parent);
    }
    sorted.push(t);
  }
  tables.forEach(visit);

  const byTable: Record<string, Array<Record<string, unknown>>> = {};

  for (const table of sorted) {
    const rows: Array<Record<string, unknown>> = [];
    for (let r = 0; r < rowCount; r++) {
      const row: Record<string, unknown> = {};
      for (const col of table.columns) {
        const fkRel = relationships.find(
          (rel) => rel.targetTableId === table.id && rel.targetColumnId === col.id
        );
        if (fkRel) {
          const parentTable = tables.find((p) => p.id === fkRel.sourceTableId);
          const parentCol = parentTable?.columns.find((c) => c.id === fkRel.sourceColumnId);
          const parentRows = parentTable ? byTable[parentTable.name] : undefined;
          if (parentRows && parentRows.length > 0 && parentCol) {
            const pickIdx = fkRel.cardinality === '1:1' ? r % parentRows.length : r % parentRows.length;
            row[col.name] = parentRows[pickIdx][parentCol.name];
            continue;
          }
        }
        row[col.name] = sampleValueForColumn(col, r);
      }
      rows.push(row);
    }
    byTable[table.name] = rows;
  }

  const sqlLines: string[] = [
    `-- Sample Seed Data (${dialect.toUpperCase()}, ${rowCount} rows/table)`,
    '',
  ];
  for (const table of sorted) {
    const rows = byTable[table.name] || [];
    if (rows.length === 0 || table.columns.length === 0) continue;
    const colNames = table.columns.map((c) => quoteIdent(c.name, dialect)).join(', ');
    for (const row of rows) {
      const vals = table.columns.map((c) => {
        const v = row[c.name];
        if (v === null || v === undefined) return 'NULL';
        if (typeof v === 'boolean') {
          return dialect === 'sqlite' || dialect === 'sqlserver' ? (v ? '1' : '0') : v ? 'TRUE' : 'FALSE';
        }
        if (typeof v === 'number') return String(v);
        return `'${String(v).replace(/'/g, "''")}'`;
      });
      sqlLines.push(`INSERT INTO ${quoteIdent(table.name, dialect)} (${colNames}) VALUES (${vals.join(', ')});`);
    }
    sqlLines.push('');
  }

  return { byTable, sqlInserts: sqlLines.join('\n') };
}
