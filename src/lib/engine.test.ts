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
  assert.ok(nfGood.some((f) => f.severity === 'pass'), 'Clean commerce template should pass normalization checks');

  const dirtyTables = structuredClone(ecom.tables);
  dirtyTables[0].columns.push(
    { id: 'p1', name: 'phone1', dataType: 'VARCHAR', isPrimaryKey: false, isForeignKey: false, isUnique: false, isNullable: true },
    { id: 'p2', name: 'phone2', dataType: 'VARCHAR', isPrimaryKey: false, isForeignKey: false, isUnique: false, isNullable: true }
  );
  const nfBad = analyzeNormalization(dirtyTables, ecom.relationships);
  assert.ok(nfBad.some((f) => f.normalForm === '1NF' && f.severity === 'warning'), 'Should detect repeating phone1/phone2 group');

  // 7. Cycle detection
  const cycles = detectCycles(ecom.tables, ecom.relationships);
  assert.equal(cycles.length, 0, 'E-Commerce schema should be acyclic');

  // 8. Naming convention audit
  const violations = auditNamingConventions(
    [
      {
        id: 't1',
        name: 'UserAccount',
        position: { x: 0, y: 0 },
        columns: [
          { id: 'c1', name: 'UserId', dataType: 'INT', isPrimaryKey: true, isForeignKey: false, isUnique: true, isNullable: false },
        ],
        indexes: [],
      },
    ],
    DEFAULT_NAMING_CONVENTION
  );
  assert.ok(violations.length >= 2, 'Should flag PascalCase table and column under snake_case convention');

  // 9. Docs, CSV Dictionary, Sample Data, and JSON import
  const md = generateSchemaMarkdown('Commerce', 'Test', 'postgresql', ecom.tables, ecom.relationships);
  assert.ok(md.includes('## Table Specifications'));
  const csv = generateDataDictionaryCSV(ecom.tables);
  assert.ok(csv.includes('"customers","email"'));
  const sample = generateSampleDataset(ecom.tables, ecom.relationships, 5, 'postgresql');
  assert.equal(sample.byTable['customers'].length, 5);
  assert.ok(sample.sqlInserts.includes('INSERT INTO "orders"'));

  const imported = parseImportedProjectJson(
    JSON.stringify({ name: 'Roundtrip', dialect: 'mysql', tables: ecom.tables, relationships: ecom.relationships }),
    'usr-1'
  );
  assert.equal(imported.tables.length, ecom.tables.length);
  assert.equal(imported.dialect, 'mysql');

  // 10. Workspace Backup & Restore Validation
  const backupJson = JSON.stringify({
    format: 'dataarchitect-workspace-backup',
    version: 1,
    exportedAt: '2026-01-01T00:00:00.000Z',
    folders: [{ id: 'fld-old', ownerId: 'other', name: 'Core', createdAt: '2026-01-01T00:00:00.000Z' }],
    projects: [
      {
        id: 'proj-old',
        ownerId: 'other',
        name: 'Commerce Backup',
        description: 'Backed up schema',
        folderId: 'fld-old',
        isFavorite: true,
        dialect: 'postgresql',
        tables: ecom.tables,
        relationships: ecom.relationships,
        versions: [],
      },
    ],
    activities: [],
    exports: [],
  });

  const restored = parseWorkspaceBackupJson(backupJson, 'usr-target');
  assert.equal(restored.folders.length, 1);
  assert.equal(restored.projects.length, 1);
  assert.equal(restored.projects[0].ownerId, 'usr-target');
  assert.equal(restored.projects[0].folderId, restored.folders[0].id, 'Folder references must remap cleanly');
  assert.throws(() => parseWorkspaceBackupJson('{"name":"single"}', 'usr-target'), /Unrecognized backup format/);
  assert.throws(() => parseWorkspaceBackupJson('{not valid json', 'usr-target'), /malformed JSON/);

  console.log('All DataArchitect engine tests passed (10/10 suites).');
}

runTests();
