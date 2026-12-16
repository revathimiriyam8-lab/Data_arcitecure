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
      }
      stmt += ';';
      parts.push(stmt);

      if (dialect === 'postgresql' && includeComments) {
        if (table.comment) {
          parts.push(`COMMENT ON TABLE ${qTable} IS '${table.comment.replace(/'/g, "''")}';`);
        }
        for (const col of table.columns) {
          if (col.comment) {
            parts.push(
              `COMMENT ON COLUMN ${qTable}.${quoteIdent(col.name, dialect)} IS '${col.comment.replace(/'/g, "''")}';`
            );
          }
        }
      }
      parts.push('');
    }
  }

  if (includeForeignKeysAsAlter && dialect !== 'sqlite' && relationships.length > 0) {
    const alterLines: string[] = [];
    for (const rel of relationships) {
      const srcTable = tableMap.get(rel.sourceTableId);
      const tgtTable = tableMap.get(rel.targetTableId);
      const srcCol = srcTable?.columns.find((c) => c.id === rel.sourceColumnId);
      const tgtCol = tgtTable?.columns.find((c) => c.id === rel.targetColumnId);
      if (!srcTable || !tgtTable || !srcCol || !tgtCol) continue;

      const cName = quoteIdent(rel.name || `fk_${tgtTable.name}_${srcTable.name}`, dialect);
      if (dialect === 'sqlserver') {
        alterLines.push(
          `ALTER TABLE ${quoteIdent(tgtTable.name, dialect)} ADD CONSTRAINT ${cName} FOREIGN KEY (${quoteIdent(tgtCol.name, dialect)}) REFERENCES ${quoteIdent(srcTable.name, dialect)} (${quoteIdent(srcCol.name, dialect)}) ON DELETE ${rel.onDelete} ON UPDATE ${rel.onUpdate};`
        );
      } else {
        alterLines.push(
          `ALTER TABLE ${quoteIdent(tgtTable.name, dialect)} ADD CONSTRAINT ${cName} FOREIGN KEY (${quoteIdent(tgtCol.name, dialect)}) REFERENCES ${quoteIdent(srcTable.name, dialect)} (${quoteIdent(srcCol.name, dialect)}) ON DELETE ${rel.onDelete} ON UPDATE ${rel.onUpdate};`
        );
      }
    }
    if (alterLines.length > 0) {
      parts.push('-- 3. Foreign Key Constraints (ALTER TABLE)');
      parts.push(...alterLines, '');
    }
  } else if (includeForeignKeysAsAlter && dialect === 'sqlite' && relationships.length > 0) {
    parts.push('-- Note: SQLite does not support ALTER TABLE ADD CONSTRAINT FOREIGN KEY; foreign keys were emitted inline above.', '');
  }

  if (includeIndexes) {
    const indexLines: string[] = [];
    for (const table of tables) {
      for (const idx of table.indexes) {
        const cols = idx.columnIds
          .map((cid) => table.columns.find((c) => c.id === cid))
          .filter((c): c is ColumnDef => Boolean(c));
        if (cols.length === 0) continue;

        const colList = cols.map((c) => quoteIdent(c.name, dialect)).join(', ');
        const uniqueKw = idx.isUnique || idx.type === 'UNIQUE' ? 'UNIQUE ' : '';
        const usingClause =
          dialect === 'postgresql' && idx.type && idx.type !== 'UNIQUE' && idx.type !== 'BTREE'
            ? ` USING ${idx.type}`
            : '';
        indexLines.push(
          `CREATE ${uniqueKw}INDEX ${quoteIdent(idx.name, dialect)} ON ${quoteIdent(table.name, dialect)}${usingClause} (${colList});`
        );
      }
    }
    if (indexLines.length > 0) {
      parts.push('-- 4. Index Definitions');
      parts.push(...indexLines, '');
    }
  }

  return parts.join('\n').trim() + '\n';
}

export function validateSchema(
  tables: TableDef[],
  relationships: RelationshipDef[],
  dialect: SqlDialect
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const tableNames = new Map<string, string>();

  for (const table of tables) {
    const lowerName = table.name.trim().toLowerCase();
    if (!lowerName) {
      issues.push({
        id: `val-empty-tname-${table.id}`,
        severity: 'error',
        code: 'EMPTY_TABLE_NAME',
        message: 'A table has an empty name.',
        tableId: table.id,
      });
    } else if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(table.name.trim())) {
      issues.push({
        id: `val-bad-tname-${table.id}`,
        severity: 'warning',
        code: 'INVALID_IDENTIFIER',
        message: `Table "${table.name}" contains characters outside standard SQL identifiers.`,
        tableId: table.id,
      });
    }

    if (tableNames.has(lowerName)) {
      issues.push({
        id: `val-dup-tname-${table.id}`,
        severity: 'error',
        code: 'DUPLICATE_TABLE',
        message: `Duplicate table name "${table.name}".`,
        tableId: table.id,
      });
    } else {
      tableNames.set(lowerName, table.id);
    }

    if (table.columns.length === 0) {
      issues.push({
        id: `val-no-cols-${table.id}`,
        severity: 'error',
        code: 'EMPTY_TABLE',
        message: `Table "${table.name}" has no columns defined.`,
        tableId: table.id,
      });
    }

    const hasPk = table.columns.some((c) => c.isPrimaryKey);
    if (!hasPk) {
      issues.push({
        id: `val-no-pk-${table.id}`,
        severity: 'warning',
        code: 'MISSING_PRIMARY_KEY',
        message: `Table "${table.name}" has no Primary Key column.`,
        tableId: table.id,
      });
    }

    const colNames = new Set<string>();
    for (const col of table.columns) {
      const cLower = col.name.trim().toLowerCase();
      if (!cLower) {
        issues.push({
          id: `val-empty-cname-${col.id}`,
          severity: 'error',
          code: 'EMPTY_COLUMN_NAME',
          message: `Table "${table.name}" contains a column with an empty name.`,
          tableId: table.id,
          columnId: col.id,
        });
      } else if (colNames.has(cLower)) {
        issues.push({
          id: `val-dup-cname-${col.id}`,
          severity: 'error',
          code: 'DUPLICATE_COLUMN',
          message: `Duplicate column "${col.name}" in table "${table.name}".`,
          tableId: table.id,
          columnId: col.id,
        });
      }
      colNames.add(cLower);

      if (col.isPrimaryKey && col.isNullable) {
        issues.push({
          id: `val-pk-null-${col.id}`,
          severity: 'error',
          code: 'NULLABLE_PRIMARY_KEY',
          message: `Primary Key "${table.name}.${col.name}" cannot be nullable.`,
          tableId: table.id,
          columnId: col.id,
        });
      }

      if (dialect === 'sqlite' && col.isAutoIncrement && !col.isPrimaryKey) {
        issues.push({
          id: `val-sqlite-ai-${col.id}`,
          severity: 'warning',
          code: 'SQLITE_AUTOINCREMENT_PK',
          message: `SQLite AUTOINCREMENT requires "${table.name}.${col.name}" to be the single INTEGER PRIMARY KEY.`,
          tableId: table.id,
          columnId: col.id,
        });
      }
    }
  }

  const tableMap = new Map(tables.map((t) => [t.id, t]));
  for (const rel of relationships) {
    const src = tableMap.get(rel.sourceTableId);
    const tgt = tableMap.get(rel.targetTableId);
    const srcCol = src?.columns.find((c) => c.id === rel.sourceColumnId);
    const tgtCol = tgt?.columns.find((c) => c.id === rel.targetColumnId);

    if (!src || !tgt || !srcCol || !tgtCol) {
      issues.push({
        id: `val-dangling-rel-${rel.id}`,
        severity: 'error',
        code: 'DANGLING_RELATIONSHIP',
        message: `Relationship "${rel.name}" references a missing table or column.`,
        relationshipId: rel.id,
      });
      continue;
    }

    if (srcCol.dataType.toUpperCase() !== tgtCol.dataType.toUpperCase()) {
      issues.push({
        id: `val-fk-type-${rel.id}`,
        severity: 'warning',
        code: 'FK_TYPE_MISMATCH',
        message: `Type mismatch on "${rel.name}": ${src.name}.${srcCol.name} (${srcCol.dataType}) vs ${tgt.name}.${tgtCol.name} (${tgtCol.dataType}).`,
        relationshipId: rel.id,
      });
    }

    if (rel.cardinality === 'M:N') {
      issues.push({
        id: `val-mn-${rel.id}`,
        severity: 'info',
        code: 'LOGICAL_MANY_TO_MANY',
        message: `Relationship "${rel.name}" (${src.name} ↔ ${tgt.name}) is M:N. Materialize a junction table before physical deployment.`,
        relationshipId: rel.id,
      });
    }
  }

  return issues;
}

export function validateSqlScript(sqlText: string, dialect: SqlDialect): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const trimmed = sqlText.trim();
  if (!trimmed) {
    issues.push({
      id: 'sql-empty',
      severity: 'warning',
      code: 'EMPTY_SCRIPT',
      message: 'SQL script is empty.',
      line: 1,
    });
    return issues;
  }

  // Check balanced parentheses and quotes across non-comment text
  let parenDepth = 0;
  let inSingleQuote = false;
  let line = 1;
  const lines = sqlText.split('\n');

  for (let li = 0; li < lines.length; li++) {
    const rawLine = lines[li];
    const stripped = rawLine.replace(/--.*$/, '');
    for (let ci = 0; ci < stripped.length; ci++) {
      const ch = stripped[ci];
      if (ch === "'" && stripped[ci - 1] !== '\\') {
        inSingleQuote = !inSingleQuote;
      } else if (!inSingleQuote) {
        if (ch === '(') parenDepth++;
        if (ch === ')') parenDepth--;
        if (parenDepth < 0) {
          issues.push({
            id: `sql-paren-neg-${li}`,
            severity: 'error',
            code: 'UNEXPECTED_PAREN',
            message: `Line ${li + 1}: Unexpected closing parenthesis ")".`,
            line: li + 1,
          });
          parenDepth = 0;
        }
      }
    }
    line = li + 1;
  }

  if (inSingleQuote) {
    issues.push({
      id: 'sql-unclosed-quote',
      severity: 'error',
      code: 'UNCLOSED_STRING',
      message: 'Unclosed single-quoted string literal detected.',
      line,
    });
  }

  if (parenDepth > 0) {
    issues.push({
      id: 'sql-unclosed-paren',
      severity: 'error',
      code: 'UNCLOSED_PAREN',
      message: `${parenDepth} unclosed opening parenthesis "(" detected.`,
      line,
    });
  }

  // Statement-level validation for supported DDL features
  const cleaned = sqlText
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--.*$/gm, '');
  const statements = cleaned
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);

  if (statements.length === 0) {
    issues.push({
      id: 'sql-no-stmts',
      severity: 'info',
      code: 'COMMENTS_ONLY',
      message: 'Script contains only comments.',
    });
    return issues;
  }

  const supportedHead = /^(CREATE\s+(?:UNIQUE\s+)?(?:TABLE|INDEX)|ALTER\s+TABLE|DROP\s+TABLE|COMMENT\s+ON|IF\s+OBJECT_ID|INSERT\s+INTO)/i;

  statements.forEach((stmt, idx) => {
    if (!supportedHead.test(stmt)) {
      issues.push({
        id: `sql-unsupported-${idx}`,
        severity: 'warning',
        code: 'UNRECOGNIZED_DDL',
        message: `Statement #${idx + 1} ("${stmt.slice(0, 32)}...") is outside supported DDL syntax (CREATE/ALTER/DROP/INDEX/COMMENT).`,
      });
    }
    if (dialect === 'sqlite' && /^ALTER\s+TABLE\s+[\s\S]*ADD\s+CONSTRAINT[\s\S]*FOREIGN\s+KEY/i.test(stmt)) {
      issues.push({
        id: `sql-sqlite-alter-fk-${idx}`,
        severity: 'error',
        code: 'SQLITE_UNSUPPORTED_ALTER_FK',
        message: `Statement #${idx + 1}: SQLite does not support ALTER TABLE ADD CONSTRAINT FOREIGN KEY.`,
      });
    }
  });

  if (!trimmed.endsWith(';') && !trimmed.endsWith('\n') && statements.length > 0) {
    issues.push({
      id: 'sql-missing-semi',
      severity: 'info',
      code: 'TRAILING_SEMICOLON',
      message: 'Consider ending the final SQL statement with a semicolon ";".',
    });
  }

  return issues;
}
