import assert from 'node:assert/strict';
import { SCHEMA_TEMPLATES, DEFAULT_NAMING_CONVENTION } from '../data/templates';
import { generateDDL, validateSchema, validateSqlScript } from './sqlEngine';
import { parseImportedProjectJson, parseSqlDDL, parseWorkspaceBackupJson } from './sqlParser';
import {
  analyzeNormalization,
  auditNamingConventions,
  compareSchemas,
  detectCycles,
  generateDataDictionaryCSV,
  generateSampleDataset,
  generateSchemaMarkdown,
} from './schemaAnalysis';
import type { SqlDialect } from '../types/schema';

function runTests() {
  const ecom = SCHEMA_TEMPLATES[0];

  // 1. Multi-dialect SQL generation
  const dialects: SqlDialect[] = ['postgresql', 'mysql', 'sqlite', 'sqlserver'];
  for (const dialect of dialects) {
    const ddl = generateDDL(ecom.tables, ecom.relationships, {
      dialect,
      includeDrop: true,
      includeCreate: true,
      includeIndexes: true,
      includeForeignKeysAsAlter: true,
      includeComments: true,
    });
    assert.ok(ddl.includes('CREATE TABLE'), `Expected CREATE TABLE for ${dialect}`);
    assert.ok(ddl.includes('DROP TABLE'), `Expected DROP TABLE for ${dialect}`);
    assert.ok(ddl.includes('CREATE'), `Expected indexes for ${dialect}`);
    if (dialect === 'sqlite') {
      assert.ok(!/^\s*ALTER\s+TABLE/im.test(ddl), 'SQLite must emit FKs inline rather than ALTER TABLE statements');
    } else {
      assert.ok(/^\s*ALTER\s+TABLE/im.test(ddl), `Expected ALTER TABLE FK for ${dialect}`);
    }
    const syntaxIssues = validateSqlScript(ddl, dialect);
    const errors = syntaxIssues.filter((i) => i.severity === 'error');
    assert.equal(errors.length, 0, `Unexpected SQL syntax errors for ${dialect}: ${JSON.stringify(errors)}`);
  }

  // 2. SQL parser roundtrip
  const pgDdl = generateDDL(ecom.tables, ecom.relationships, {
    dialect: 'postgresql',
    includeDrop: false,
    includeCreate: true,
    includeIndexes: true,
    includeForeignKeysAsAlter: true,
    includeComments: false,
  });
  const parsed = parseSqlDDL(pgDdl);
  assert.equal(parsed.tables.length, ecom.tables.length, 'Parsed table count should match template');
  assert.equal(parsed.relationships.length, ecom.relationships.length, 'Parsed FK count should match template');

  // 3. Invalid SQL syntax detection
  const badSqlIssues = validateSqlScript('CREATE TABLE foo (id INT;', 'postgresql');
  assert.ok(badSqlIssues.some((i) => i.code === 'UNCLOSED_PAREN'), 'Should detect unclosed parenthesis');
  const badSqliteAlter = validateSqlScript('ALTER TABLE orders ADD CONSTRAINT fk_c FOREIGN KEY (customer_id) REFERENCES customers(id);', 'sqlite');
  assert.ok(badSqliteAlter.some((i) => i.code === 'SQLITE_UNSUPPORTED_ALTER_FK'), 'Should flag SQLite ALTER FK');

  // 4. Schema validation
  const schemaIssues = validateSchema(ecom.tables, ecom.relationships, 'postgresql');
  assert.equal(schemaIssues.filter((i) => i.severity === 'error').length, 0, 'Template schema must have 0 errors');

  // 5. Schema comparison & migration SQL
  const modifiedTables = structuredClone(ecom.tables);
  modifiedTables[0].columns.push({
    id: 'c-new',
    name: 'phone_number',
    dataType: 'VARCHAR',
    length: '32',
    isPrimaryKey: false,
    isForeignKey: false,
    isUnique: false,
    isNullable: true,
  });
  const diff = compareSchemas(ecom.tables, modifiedTables, 'postgresql');
  assert.equal(diff.summary.modified, 1);
  assert.ok(diff.migrationSql.includes('ADD COLUMN "phone_number"'));

  // 6. Normalization analyzer
  const nfGood = analyzeNormalization(ecom.tables, ecom.relationships);
