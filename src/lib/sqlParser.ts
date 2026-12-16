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

    // 3. CREATE [UNIQUE] INDEX
    const idxMatch = stmt.match(
      /^CREATE\s+(UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?(["`\[]?\w+["`\]]?)\s+ON\s+(?:["`\[]?\w+["`\]]?\.)?(["`\[]?\w+["`\]]?)(?:\s+USING\s+\w+)?\s*\(([^)]+)\)/i
    );
    if (idxMatch) {
      pendingIndexes.push({
        isUnique: Boolean(idxMatch[1]),
        indexName: unquote(idxMatch[2]),
        tableName: unquote(idxMatch[3]),
        colNames: idxMatch[4].split(',').map((c) => unquote(c)),
      });
      continue;
    }

    if (!/^(DROP\s+TABLE|COMMENT\s+ON|IF\s+OBJECT_ID)/i.test(stmt)) {
      warnings.push(`Ignored unsupported statement: "${stmt.slice(0, 50)}"`);
    }
  }

  // Resolve pending relationships
  const relationships: RelationshipDef[] = [];
  for (const fk of pendingFks) {
    const srcTable = tables.find((t) => t.name.toLowerCase() === fk.sourceTable.toLowerCase());
    const tgtTable = tables.find((t) => t.name.toLowerCase() === fk.targetTable.toLowerCase());
    const srcCol = srcTable?.columns.find((c) => c.name.toLowerCase() === fk.sourceCol.toLowerCase());
    const tgtCol = tgtTable?.columns.find((c) => c.name.toLowerCase() === fk.targetCol.toLowerCase());
    if (srcTable && tgtTable && srcCol && tgtCol) {
      tgtCol.isForeignKey = true;
      relationships.push({
        id: generateId('rel'),
        name: fk.name,
        sourceTableId: srcTable.id,
        sourceColumnId: srcCol.id,
        targetTableId: tgtTable.id,
        targetColumnId: tgtCol.id,
        cardinality: tgtCol.isUnique ? '1:1' : '1:N',
        onDelete: fk.onDelete,
        onUpdate: fk.onUpdate,
      });
    } else {
      warnings.push(`Could not resolve foreign key "${fk.name}" (${fk.targetTable}.${fk.targetCol} -> ${fk.sourceTable}.${fk.sourceCol}).`);
    }
  }

  // Resolve pending indexes
  for (const idx of pendingIndexes) {
    const table = tables.find((t) => t.name.toLowerCase() === idx.tableName.toLowerCase());
    if (!table) continue;
    const colIds = idx.colNames
      .map((cn) => table.columns.find((c) => c.name.toLowerCase() === cn.toLowerCase())?.id)
      .filter((id): id is string => Boolean(id));
    if (colIds.length > 0) {
      table.indexes.push({
        id: generateId('idx'),
        name: idx.indexName,
        columnIds: colIds,
        type: idx.isUnique ? 'UNIQUE' : 'BTREE',
        isUnique: idx.isUnique,
      });
    }
  }

  return { tables, relationships, warnings };
}

export function parseImportedProjectJson(rawJson: string, ownerId: string): SchemaProject {
  let parsed: Partial<SchemaProject>;
  try {
    parsed = JSON.parse(rawJson) as Partial<SchemaProject>;
  } catch {
    throw new Error('Invalid JSON syntax. Verify the file is valid JSON.');
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.tables)) {
    throw new Error('Invalid JSON schema file: missing "tables" array.');
  }

  const now = new Date().toISOString();
  const validDialects: SqlDialect[] = ['postgresql', 'mysql', 'sqlite', 'sqlserver'];
  const dialect: SqlDialect = validDialects.includes(parsed.dialect as SqlDialect)
    ? (parsed.dialect as SqlDialect)
    : 'postgresql';

  const tables: TableDef[] = parsed.tables.map((t, i) => ({
    id: t.id || generateId('tbl'),
    name: t.name || `table_${i + 1}`,
    schemaName: t.schemaName,
    comment: t.comment,
    accent: t.accent || 'emerald',
    position: t.position && typeof t.position.x === 'number' ? t.position : { x: 80 + (i % 3) * 350, y: 80 + Math.floor(i / 3) * 300 },
    columns: Array.isArray(t.columns) ? t.columns : [],
    indexes: Array.isArray(t.indexes) ? t.indexes : [],
  }));

  const relationships: RelationshipDef[] = Array.isArray(parsed.relationships) ? parsed.relationships : [];
  const namingConvention: NamingConventionConfig = parsed.namingConvention
    ? { ...DEFAULT_NAMING_CONVENTION, ...parsed.namingConvention }
    : { ...DEFAULT_NAMING_CONVENTION };

  return {
    id: generateId('proj'),
    ownerId,
    name: parsed.name ? `${parsed.name} (Imported)` : 'Imported Schema Project',
    description: parsed.description || 'Imported from JSON schema export.',
    folderId: null,
    isFavorite: false,
    dialect,
    tables,
    relationships,
    namingConvention,
    versions: Array.isArray(parsed.versions) ? parsed.versions : [],
    createdAt: now,
    updatedAt: now,
  };
}

export interface WorkspaceBackupPayload {
  format: 'dataarchitect-workspace-backup';
  version: 1;
  exportedAt: string;
  folders: SchemaFolder[];
  projects: SchemaProject[];
  activities: ActivityItem[];
  exports: ExportRecord[];
}

export function parseWorkspaceBackupJson(
  rawJson: string,
  targetOwnerId: string
): WorkspaceBackupPayload {
  let parsed: Partial<WorkspaceBackupPayload>;
  try {
    parsed = JSON.parse(rawJson) as Partial<WorkspaceBackupPayload>;
  } catch {
    throw new Error('Invalid backup file: malformed JSON.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Invalid backup file: expected JSON object.');
  }

  // Allow either full workspace backup OR single SchemaProject wrapped gracefully? No, validate workspace format clearly
  if (parsed.format !== 'dataarchitect-workspace-backup' || !Array.isArray(parsed.projects)) {
    throw new Error(
      'Unrecognized backup format. Select a DataArchitect workspace backup JSON file (format: "dataarchitect-workspace-backup").'
    );
  }

  const now = new Date().toISOString();
  const validDialects: SqlDialect[] = ['postgresql', 'mysql', 'sqlite', 'sqlserver'];

  const folderIdMap = new Map<string, string>();
  const folders: SchemaFolder[] = (Array.isArray(parsed.folders) ? parsed.folders : [])
    .filter((f) => f && typeof f.name === 'string' && f.name.trim())
    .map((f) => {
      const nextId = generateId('fld');
      if (f.id) folderIdMap.set(f.id, nextId);
      return {
        id: nextId,
        ownerId: targetOwnerId,
        name: f.name.trim(),
        createdAt: f.createdAt || now,
      };
    });

  const projectIdMap = new Map<string, string>();
  const projects: SchemaProject[] = parsed.projects
    .filter((p) => p && Array.isArray(p.tables))
    .map((p, idx) => {
      const nextId = generateId('proj');
      if (p.id) projectIdMap.set(p.id, nextId);
      const dialect: SqlDialect = validDialects.includes(p.dialect as SqlDialect)
        ? (p.dialect as SqlDialect)
        : 'postgresql';
      return {
        id: nextId,
        ownerId: targetOwnerId,
        name: (p.name && p.name.trim()) || `Restored Schema ${idx + 1}`,
        description: p.description || 'Restored from workspace backup.',
        folderId: p.folderId ? folderIdMap.get(p.folderId) || null : null,
        isFavorite: Boolean(p.isFavorite),
        dialect,
        tables: p.tables.map((t, ti) => ({
          id: t.id || generateId('tbl'),
          name: t.name || `table_${ti + 1}`,
          schemaName: t.schemaName,
          comment: t.comment,
          accent: t.accent || 'emerald',
          position:
            t.position && typeof t.position.x === 'number'
              ? t.position
              : { x: 80 + (ti % 3) * 350, y: 80 + Math.floor(ti / 3) * 300 },
          columns: Array.isArray(t.columns) ? t.columns : [],
          indexes: Array.isArray(t.indexes) ? t.indexes : [],
        })),
        relationships: Array.isArray(p.relationships) ? p.relationships : [],
        namingConvention: p.namingConvention
          ? { ...DEFAULT_NAMING_CONVENTION, ...p.namingConvention }
          : { ...DEFAULT_NAMING_CONVENTION },
        versions: Array.isArray(p.versions) ? p.versions : [],
        createdAt: p.createdAt || now,
        updatedAt: now,
      };
    });

  const activities: ActivityItem[] = (Array.isArray(parsed.activities) ? parsed.activities : [])
    .slice(0, 40)
    .map((a) => ({
      id: generateId('act'),
      userId: targetOwnerId,
      projectId: a.projectId ? projectIdMap.get(a.projectId) || a.projectId : 'workspace',
      projectName: a.projectName || 'Workspace',
      action: a.action || 'Restored event',
      detail: a.detail || '',
      timestamp: a.timestamp || now,
    }));

  const exports: ExportRecord[] = (Array.isArray(parsed.exports) ? parsed.exports : [])
    .slice(0, 40)
    .map((e) => ({
      id: generateId('exp'),
      userId: targetOwnerId,
      projectId: e.projectId ? projectIdMap.get(e.projectId) || e.projectId : '',
      projectName: e.projectName || 'Workspace',
      format: e.format || 'SQL',
      dialect: e.dialect || 'N/A',
      sizeBytes: typeof e.sizeBytes === 'number' ? e.sizeBytes : 0,
      contentPreview: e.contentPreview || '',
      fullContent: e.fullContent || '',
      fileName: e.fileName || 'export.txt',
      timestamp: e.timestamp || now,
    }));

  return {
    format: 'dataarchitect-workspace-backup',
    version: 1,
    exportedAt: parsed.exportedAt || now,
    folders,
    projects,
    activities,
    exports,
  };
}

