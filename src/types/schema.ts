export type SqlDialect = 'postgresql' | 'mysql' | 'sqlite' | 'sqlserver';

export type Cardinality = '1:1' | '1:N' | 'M:N';

export type ReferentialAction = 'CASCADE' | 'RESTRICT' | 'SET NULL' | 'NO ACTION';

export type IndexType = 'BTREE' | 'HASH' | 'GIN' | 'UNIQUE';

export type CaseStyle = 'snake_case' | 'camelCase' | 'PascalCase';

export interface ColumnDef {
  id: string;
  name: string;
  dataType: string;
  length?: string;
  isPrimaryKey: boolean;
  isForeignKey: boolean;
  isUnique: boolean;
  isNullable: boolean;
  isAutoIncrement?: boolean;
  defaultValue?: string;
  comment?: string;
}

export interface IndexDef {
  id: string;
  name: string;
  columnIds: string[];
  type: IndexType;
  isUnique: boolean;
}

export interface TableDef {
  id: string;
  name: string;
  schemaName?: string;
  comment?: string;
  accent?: 'emerald' | 'slate' | 'sky' | 'amber' | 'rose';
  position: { x: number; y: number };
  columns: ColumnDef[];
  indexes: IndexDef[];
}

export interface RelationshipDef {
  id: string;
  name: string;
  sourceTableId: string;
  sourceColumnId: string;
  targetTableId: string;
  targetColumnId: string;
  cardinality: Cardinality;
  onDelete: ReferentialAction;
  onUpdate: ReferentialAction;
}

export interface NamingConventionConfig {
  tableCase: CaseStyle;
  tablePlural: 'plural' | 'singular' | 'any';
  columnCase: CaseStyle;
  pkPattern: 'id' | '{table}_id' | 'pk_{table}';
  fkPattern: '{ref_table}_id' | 'fk_{ref_table}';
  indexPrefix: string;
  uniquePrefix: string;
}

export interface SchemaSnapshot {
  tables: TableDef[];
  relationships: RelationshipDef[];
}

export interface SchemaVersion {
  id: string;
  label: string;
  note: string;
  createdAt: string;
  tables: TableDef[];
  relationships: RelationshipDef[];
}

export interface SchemaProject {
  id: string;
  ownerId: string;
