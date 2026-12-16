import type {
  ColumnDef,
  RelationshipDef,
  SqlDialect,
  TableDef,
  ValidationIssue,
} from '../types/schema';

export interface SqlGenerateOptions {
  dialect: SqlDialect;
  includeDrop: boolean;
  includeCreate: boolean;
  includeIndexes: boolean;
  includeForeignKeysAsAlter: boolean;
  includeComments: boolean;
}

export const DEFAULT_SQL_OPTIONS: SqlGenerateOptions = {
  dialect: 'postgresql',
  includeDrop: false,
  includeCreate: true,
  includeIndexes: true,
  includeForeignKeysAsAlter: true,
  includeComments: true,
};

export function quoteIdent(name: string, dialect: SqlDialect): string {
  const clean = name.replace(/["`[\]]/g, '');
  switch (dialect) {
    case 'mysql':
      return `\`${clean}\``;
    case 'sqlserver':
      return `[${clean}]`;
    case 'postgresql':
    case 'sqlite':
    default:
      return `"${clean}"`;
  }
}

export function mapColumnType(col: ColumnDef, dialect: SqlDialect): string {
  const base = (col.dataType || 'VARCHAR').toUpperCase();
  const len = col.length?.trim();

  if (col.isAutoIncrement) {
    if (dialect === 'postgresql') {
      return base === 'BIGINT' ? 'BIGSERIAL' : 'SERIAL';
    }
    if (dialect === 'sqlite') {
      return 'INTEGER';
    }
    if (dialect === 'sqlserver') {
      return base === 'BIGINT' ? 'BIGINT IDENTITY(1,1)' : 'INT IDENTITY(1,1)';
    }
    if (dialect === 'mysql') {
      return base === 'BIGINT' ? 'BIGINT AUTO_INCREMENT' : 'INT AUTO_INCREMENT';
    }
  }

  switch (dialect) {
    case 'postgresql': {
      if (base === 'DATETIME') return 'TIMESTAMP';
      if (base === 'DOUBLE') return 'DOUBLE PRECISION';
      if (base === 'BYTEA' || base === 'BLOB') return 'BYTEA';
      if (base === 'VARCHAR') return `VARCHAR(${len || '255'})`;
      if (base === 'CHAR') return `CHAR(${len || '1'})`;
      if ((base === 'DECIMAL' || base === 'NUMERIC') && len) return `${base}(${len})`;
      return len ? `${base}(${len})` : base;
    }
    case 'mysql': {
      if (base === 'TIMESTAMPTZ') return 'DATETIME';
      if (base === 'TIMESTAMP') return 'TIMESTAMP';
      if (base === 'BOOLEAN') return 'TINYINT(1)';
      if (base === 'UUID') return 'CHAR(36)';
      if (base === 'JSONB') return 'JSON';
      if (base === 'BYTEA') return 'LONGBLOB';
      if (base === 'SERIAL') return 'INT AUTO_INCREMENT';
      if (base === 'BIGSERIAL') return 'BIGINT AUTO_INCREMENT';
      if (base === 'VARCHAR') return `VARCHAR(${len || '255'})`;
      if (base === 'CHAR') return `CHAR(${len || '1'})`;
      if ((base === 'DECIMAL' || base === 'NUMERIC') && len) return `DECIMAL(${len})`;
      return len ? `${base}(${len})` : base;
    }
    case 'sqlite': {
      if (['INT', 'BIGINT', 'SMALLINT', 'BOOLEAN', 'SERIAL', 'BIGSERIAL'].includes(base)) return 'INTEGER';
      if (['FLOAT', 'DOUBLE', 'DECIMAL', 'NUMERIC', 'REAL'].includes(base)) return 'REAL';
      if (['BYTEA', 'BLOB'].includes(base)) return 'BLOB';
      return 'TEXT';
    }
    case 'sqlserver': {
      if (base === 'TEXT') return 'NVARCHAR(MAX)';
      if (base === 'VARCHAR') return `NVARCHAR(${len || '255'})`;
      if (base === 'CHAR') return `NCHAR(${len || '1'})`;
      if (base === 'BOOLEAN') return 'BIT';
      if (base === 'UUID') return 'UNIQUEIDENTIFIER';
      if (base === 'TIMESTAMP' || base === 'TIMESTAMPTZ') return 'DATETIME2';
      if (base === 'JSON' || base === 'JSONB') return 'NVARCHAR(MAX)';
      if (base === 'BYTEA') return 'VARBINARY(MAX)';
      if (base === 'DOUBLE') return 'FLOAT';
      if ((base === 'DECIMAL' || base === 'NUMERIC') && len) return `DECIMAL(${len})`;
      return len ? `${base}(${len})` : base;
    }
  }
}

function mapDefaultValue(val: string | undefined, col: ColumnDef, dialect: SqlDialect): string | null {
  if (!val || !val.trim()) return null;
  const trimmed = val.trim();

  if (dialect === 'mysql' && /gen_random_uuid\(\)/i.test(trimmed)) {
    return '(UUID())';
  }
  if (dialect === 'sqlserver' && /gen_random_uuid\(\)/i.test(trimmed)) {
    return 'NEWID()';
  }
  if (dialect === 'sqlite' && /gen_random_uuid\(\)/i.test(trimmed)) {
    return null;
  }
  if (dialect === 'sqlserver' && /^true$/i.test(trimmed)) return '1';
  if (dialect === 'sqlserver' && /^false$/i.test(trimmed)) return '0';
  if (dialect === 'sqlite' && /^true$/i.test(trimmed)) return '1';
  if (dialect === 'sqlite' && /^false$/i.test(trimmed)) return '0';

  if (col.dataType === 'VARCHAR' || col.dataType === 'TEXT' || col.dataType === 'CHAR') {
    if (!trimmed.startsWith("'") && !/^(CURRENT_|NULL|UUID)/i.test(trimmed)) {
      return `'${trimmed.replace(/'/g, "''")}'`;
    }
  }
  return trimmed;
}

export function generateDropStatements(tables: TableDef[], dialect: SqlDialect): string {
  const reversed = [...tables].reverse();
  return reversed
    .map((t) => {
      const q = quoteIdent(t.name, dialect);
      if (dialect === 'postgresql') return `DROP TABLE IF EXISTS ${q} CASCADE;`;
      if (dialect === 'mysql') return `DROP TABLE IF EXISTS ${q};`;
      if (dialect === 'sqlite') return `DROP TABLE IF EXISTS ${q};`;
      return `IF OBJECT_ID(N'${t.name}', N'U') IS NOT NULL DROP TABLE ${q};`;
    })
    .join('\n');
}

export function generateDDL(
  tables: TableDef[],
  relationships: RelationshipDef[],
  options: SqlGenerateOptions
): string {
  const { dialect, includeDrop, includeCreate, includeIndexes, includeForeignKeysAsAlter, includeComments } = options;
  const parts: string[] = [];

  parts.push(
    `-- Generated by DataArchitect (${dialect.toUpperCase()} dialect)`,
    `-- Static DDL synthesis only. Review before executing in a target environment.`,
    ''
  );

  if (includeDrop && tables.length > 0) {
    parts.push('-- 1. Drop Existing Tables');
    parts.push(generateDropStatements(tables, dialect));
    parts.push('');
  }

  const tableMap = new Map(tables.map((t) => [t.id, t]));

  if (includeCreate) {
    parts.push('-- 2. Table Definitions');
    for (const table of tables) {
      const qTable = quoteIdent(table.name, dialect);
      const lines: string[] = [];
      const pkCols = table.columns.filter((c) => c.isPrimaryKey);

      for (const col of table.columns) {
        const qCol = quoteIdent(col.name, dialect);
        const sqlType = mapColumnType(col, dialect);
        const tokens: string[] = [`  ${qCol}`, sqlType];

        if (dialect === 'sqlite' && col.isPrimaryKey && col.isAutoIncrement && pkCols.length === 1) {
          tokens.push('PRIMARY KEY AUTOINCREMENT');
        } else {
          if (!col.isNullable || col.isPrimaryKey) {
            tokens.push('NOT NULL');
          } else if (dialect === 'mysql' || dialect === 'sqlserver') {
            tokens.push('NULL');
          }

          if (col.isUnique && !col.isPrimaryKey) {
            tokens.push('UNIQUE');
          }

          const mappedDefault = mapDefaultValue(col.defaultValue, col, dialect);
          if (mappedDefault !== null && !col.isAutoIncrement) {
            tokens.push(`DEFAULT ${mappedDefault}`);
          }
        }

        if (dialect === 'mysql' && includeComments && col.comment) {
          tokens.push(`COMMENT '${col.comment.replace(/'/g, "''")}'`);
        }

        lines.push(tokens.join(' '));
      }

      if (pkCols.length > 0 && !(dialect === 'sqlite' && pkCols.length === 1 && pkCols[0].isAutoIncrement)) {
        const pkList = pkCols.map((c) => quoteIdent(c.name, dialect)).join(', ');
        lines.push(`  CONSTRAINT ${quoteIdent(`pk_${table.name}`, dialect)} PRIMARY KEY (${pkList})`);
      }

      // Inline FKs when ALTER FK is disabled OR when dialect is SQLite (SQLite lacks ALTER TABLE ADD CONSTRAINT FOREIGN KEY)
      if (!includeForeignKeysAsAlter || dialect === 'sqlite') {
        const incomingRels = relationships.filter((r) => r.targetTableId === table.id);
        for (const rel of incomingRels) {
          const srcTable = tableMap.get(rel.sourceTableId);
          const srcCol = srcTable?.columns.find((c) => c.id === rel.sourceColumnId);
          const tgtCol = table.columns.find((c) => c.id === rel.targetColumnId);
          if (srcTable && srcCol && tgtCol) {
            const cName = quoteIdent(rel.name || `fk_${table.name}_${srcTable.name}`, dialect);
            const fkClause = `  CONSTRAINT ${cName} FOREIGN KEY (${quoteIdent(tgtCol.name, dialect)}) REFERENCES ${quoteIdent(srcTable.name, dialect)} (${quoteIdent(srcCol.name, dialect)}) ON DELETE ${rel.onDelete} ON UPDATE ${rel.onUpdate}`;
            lines.push(fkClause);
          }
        }
      }

      let stmt = `CREATE TABLE ${qTable} (\n${lines.join(',\n')}\n)`;
      if (dialect === 'mysql') {
        const commentPart = includeComments && table.comment ? ` COMMENT='${table.comment.replace(/'/g, "''")}'` : '';
        stmt += ` ENGINE=InnoDB DEFAULT CHARSET=utf8mb4${commentPart}`;
