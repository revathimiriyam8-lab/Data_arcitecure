import type {
  ActivityItem,
  ColumnDef,
  ExportRecord,
  IndexDef,
  NamingConventionConfig,
  ReferentialAction,
  RelationshipDef,
  SchemaFolder,
  SchemaProject,
  SqlDialect,
  TableDef,
} from '../types/schema';
import { DEFAULT_NAMING_CONVENTION } from '../data/templates';
import { generateId } from './storage';

export interface SqlParseResult {
  tables: TableDef[];
  relationships: RelationshipDef[];
  warnings: string[];
}

function unquote(ident: string): string {
  return ident.trim().replace(/^["`[]|["`\]]$/g, '').trim();
}

function splitTopLevelCommas(body: string): string[] {
  const parts: string[] = [];
  let current = '';
  let depth = 0;
  let inSingleQuote = false;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "'" && body[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      current += ch;
    } else if (!inSingleQuote) {
      if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      if (ch === ',' && depth === 0) {
        if (current.trim()) parts.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function normalizeAction(raw?: string): ReferentialAction {
  const up = (raw || '').toUpperCase().trim();
  if (up === 'CASCADE') return 'CASCADE';
  if (up === 'SET NULL') return 'SET NULL';
  if (up === 'NO ACTION') return 'NO ACTION';
  return 'RESTRICT';
}

export function parseSqlDDL(sqlText: string): SqlParseResult {
  const warnings: string[] = [];
  const cleaned = sqlText
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--.*$/gm, '');

  const statements = cleaned
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

  const tables: TableDef[] = [];
  const pendingFks: Array<{
    targetTable: string;
    targetCol: string;
    sourceTable: string;
    sourceCol: string;
    name: string;
    onDelete: ReferentialAction;
    onUpdate: ReferentialAction;
  }> = [];
  const pendingIndexes: Array<{
    tableName: string;
    indexName: string;
    colNames: string[];
    isUnique: boolean;
  }> = [];

  for (const stmt of statements) {
    // 1. CREATE TABLE
    const createMatch = stmt.match(
      /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:["`\[]?\w+["`\]]?\.)?(["`\[]?\w+["`\]]?)\s*\(([\s\S]*)\)/i
    );
    if (createMatch) {
      const tableName = unquote(createMatch[1]);
      const body = createMatch[2];
      const items = splitTopLevelCommas(body);
      const columns: ColumnDef[] = [];
      const tablePkNames: string[] = [];
      const indexes: IndexDef[] = [];

      for (const item of items) {
        // Table-level PRIMARY KEY
        const pkMatch = item.match(/^(?:CONSTRAINT\s+["`\[]?\w+["`\]]?\s+)?PRIMARY\s+KEY\s*\(([^)]+)\)/i);
        if (pkMatch) {
          const cols = pkMatch[1].split(',').map((c) => unquote(c));
          tablePkNames.push(...cols);
          continue;
        }

        // Table-level FOREIGN KEY
        const fkMatch = item.match(
          /^(?:CONSTRAINT\s+(["`\[]?\w+["`\]]?)\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s+REFERENCES\s+(?:["`\[]?\w+["`\]]?\.)?(["`\[]?\w+["`\]]?)\s*\(([^)]+)\)(?:\s+ON\s+DELETE\s+(CASCADE|RESTRICT|SET\s+NULL|NO\s+ACTION))?(?:\s+ON\s+UPDATE\s+(CASCADE|RESTRICT|SET\s+NULL|NO\s+ACTION))?/i
        );
        if (fkMatch) {
          const fkName = fkMatch[1] ? unquote(fkMatch[1]) : `fk_${tableName}_${unquote(fkMatch[3])}`;
          const tgtCol = unquote(fkMatch[2].split(',')[0]);
          const srcTable = unquote(fkMatch[3]);
          const srcCol = unquote(fkMatch[4].split(',')[0]);
          pendingFks.push({
            targetTable: tableName,
            targetCol: tgtCol,
            sourceTable: srcTable,
            sourceCol: srcCol,
            name: fkName,
            onDelete: normalizeAction(fkMatch[5]),
            onUpdate: normalizeAction(fkMatch[6]),
          });
          continue;
        }

        // Table-level UNIQUE
        const uqMatch = item.match(/^(?:CONSTRAINT\s+(["`\[]?\w+["`\]]?)\s+)?UNIQUE\s*\(([^)]+)\)/i);
        if (uqMatch) {
          const colNames = uqMatch[2].split(',').map((c) => unquote(c));
          colNames.forEach((cn) => {
            const target = columns.find((c) => c.name.toLowerCase() === cn.toLowerCase());
            if (target) target.isUnique = true;
          });
          continue;
        }

        // Skip CHECK constraints gracefully
        if (/^(?:CONSTRAINT\s+["`\[]?\w+["`\]]?\s+)?CHECK\s*\(/i.test(item)) {
          continue;
        }

        // Column definition
        const colMatch = item.match(/^(["`\[]?\w+["`\]]?)\s+([A-Za-z0-9_]+)(?:\s*\(([^)]+)\))?([\s\S]*)$/i);
        if (!colMatch) {
          warnings.push(`Skipped unrecognized clause in ${tableName}: "${item.slice(0, 48)}"`);
          continue;
        }

        const colName = unquote(colMatch[1]);
        let rawType = colMatch[2].toUpperCase();
        const length = colMatch[3]?.trim();
        const rest = colMatch[4] || '';

        const isAutoIncrement =
          /AUTO_INCREMENT|AUTOINCREMENT|IDENTITY|SERIAL/i.test(rawType + ' ' + rest);
        if (rawType === 'SERIAL') rawType = 'INT';
        if (rawType === 'BIGSERIAL') rawType = 'BIGINT';
        if (rawType === 'NVARCHAR') rawType = 'VARCHAR';
        if (rawType === 'TINYINT' && length === '1') rawType = 'BOOLEAN';

        const isPrimaryKey = /\bPRIMARY\s+KEY\b/i.test(rest);
        const isNotNull = /\bNOT\s+NULL\b/i.test(rest) || isPrimaryKey;
        const isUnique = /\bUNIQUE\b/i.test(rest) || isPrimaryKey;

        const defMatch = rest.match(/\bDEFAULT\s+('(?:[^'\\]|\\.)*'|\([^)]+\)|[^\s,]+)/i);
        const defaultValue = defMatch ? defMatch[1] : undefined;

        const inlineRefMatch = rest.match(
          /\bREFERENCES\s+(?:["`\[]?\w+["`\]]?\.)?(["`\[]?\w+["`\]]?)\s*\(([^)]+)\)(?:\s+ON\s+DELETE\s+(CASCADE|RESTRICT|SET\s+NULL|NO\s+ACTION))?/i
        );
        if (inlineRefMatch) {
          pendingFks.push({
            targetTable: tableName,
            targetCol: colName,
            sourceTable: unquote(inlineRefMatch[1]),
            sourceCol: unquote(inlineRefMatch[2]),
            name: `fk_${tableName}_${unquote(inlineRefMatch[1])}`,
            onDelete: normalizeAction(inlineRefMatch[3]),
            onUpdate: 'CASCADE',
          });
        }

        columns.push({
          id: generateId('col'),
          name: colName,
          dataType: rawType,
          length: rawType === 'BOOLEAN' ? undefined : length,
          isPrimaryKey,
          isForeignKey: Boolean(inlineRefMatch),
          isUnique,
          isNullable: !isNotNull,
          isAutoIncrement,
          defaultValue,
        });
      }

      for (const pkName of tablePkNames) {
        const col = columns.find((c) => c.name.toLowerCase() === pkName.toLowerCase());
        if (col) {
          col.isPrimaryKey = true;
          col.isNullable = false;
        }
      }

      const colIdx = tables.length % 3;
      const rowIdx = Math.floor(tables.length / 3);
      tables.push({
        id: generateId('tbl'),
        name: tableName,
        accent: (['emerald', 'slate', 'sky', 'amber'] as const)[tables.length % 4],
        position: { x: 60 + colIdx * 360, y: 60 + rowIdx * 320 },
        columns,
        indexes,
      });
      continue;
    }

    // 2. ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY
    const alterFkMatch = stmt.match(
      /^ALTER\s+TABLE\s+(?:["`\[]?\w+["`\]]?\.)?(["`\[]?\w+["`\]]?)\s+ADD\s+(?:CONSTRAINT\s+(["`\[]?\w+["`\]]?)\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s+REFERENCES\s+(?:["`\[]?\w+["`\]]?\.)?(["`\[]?\w+["`\]]?)\s*\(([^)]+)\)(?:\s+ON\s+DELETE\s+(CASCADE|RESTRICT|SET\s+NULL|NO\s+ACTION))?(?:\s+ON\s+UPDATE\s+(CASCADE|RESTRICT|SET\s+NULL|NO\s+ACTION))?/i
    );
    if (alterFkMatch) {
      pendingFks.push({
        targetTable: unquote(alterFkMatch[1]),
        name: alterFkMatch[2] ? unquote(alterFkMatch[2]) : `fk_${unquote(alterFkMatch[1])}_${unquote(alterFkMatch[4])}`,
        targetCol: unquote(alterFkMatch[3].split(',')[0]),
        sourceTable: unquote(alterFkMatch[4]),
        sourceCol: unquote(alterFkMatch[5].split(',')[0]),
        onDelete: normalizeAction(alterFkMatch[6]),
        onUpdate: normalizeAction(alterFkMatch[7]),
      });
      continue;
    }

