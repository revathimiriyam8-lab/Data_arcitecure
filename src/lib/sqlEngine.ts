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
