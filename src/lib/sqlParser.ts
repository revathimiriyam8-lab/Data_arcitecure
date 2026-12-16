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
