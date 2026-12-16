import type { NamingConventionConfig, SchemaTemplate } from '../types/schema';

export const DEFAULT_NAMING_CONVENTION: NamingConventionConfig = {
  tableCase: 'snake_case',
  tablePlural: 'plural',
  columnCase: 'snake_case',
  pkPattern: 'id',
  fkPattern: '{ref_table}_id',
  indexPrefix: 'idx_',
  uniquePrefix: 'uq_',
};

export const CANONICAL_DATA_TYPES: Record<string, string[]> = {
  Numeric: ['INT', 'BIGINT', 'SMALLINT', 'DECIMAL', 'NUMERIC', 'FLOAT', 'DOUBLE', 'BOOLEAN'],
  Text: ['VARCHAR', 'TEXT', 'CHAR'],
  DateTime: ['TIMESTAMP', 'TIMESTAMPTZ', 'DATE', 'TIME'],
  Structured: ['UUID', 'JSON', 'JSONB', 'BYTEA'],
};

export const SCHEMA_TEMPLATES: SchemaTemplate[] = [
  {
    id: 'tpl-ecommerce',
    name: 'E-Commerce Core',
    category: 'Commerce',
    description: 'Customers, product catalog, orders, line items, and payment settlements with indexed foreign keys.',
    dialect: 'postgresql',
    tables: [
      {
        id: 't-customers',
        name: 'customers',
        comment: 'Registered customer accounts and billing profiles',
        accent: 'emerald',
        position: { x: 60, y: 80 },
        columns: [
          { id: 'c-cust-id', name: 'id', dataType: 'UUID', isPrimaryKey: true, isForeignKey: false, isUnique: true, isNullable: false, defaultValue: 'gen_random_uuid()', comment: 'Unique customer identifier' },
          { id: 'c-cust-email', name: 'email', dataType: 'VARCHAR', length: '255', isPrimaryKey: false, isForeignKey: false, isUnique: true, isNullable: false, comment: 'Normalized lowercase email' },
          { id: 'c-cust-name', name: 'full_name', dataType: 'VARCHAR', length: '140', isPrimaryKey: false, isForeignKey: false, isUnique: false, isNullable: false },
          { id: 'c-cust-tier', name: 'loyalty_tier', dataType: 'VARCHAR', length: '32', isPrimaryKey: false, isForeignKey: false, isUnique: false, isNullable: false, defaultValue: "'standard'" },
          { id: 'c-cust-created', name: 'created_at', dataType: 'TIMESTAMPTZ', isPrimaryKey: false, isForeignKey: false, isUnique: false, isNullable: false, defaultValue: 'CURRENT_TIMESTAMP' },
        ],
        indexes: [
          { id: 'idx-cust-email', name: 'uq_customers_email', columnIds: ['c-cust-email'], type: 'UNIQUE', isUnique: true },
        ],
      },
      {
        id: 't-orders',
        name: 'orders',
        comment: 'Customer purchase orders and fulfillment lifecycle',
        accent: 'slate',
        position: { x: 420, y: 60 },
        columns: [
          { id: 'c-ord-id', name: 'id', dataType: 'UUID', isPrimaryKey: true, isForeignKey: false, isUnique: true, isNullable: false, defaultValue: 'gen_random_uuid()' },
          { id: 'c-ord-cust', name: 'customer_id', dataType: 'UUID', isPrimaryKey: false, isForeignKey: true, isUnique: false, isNullable: false, comment: 'Purchasing customer' },
          { id: 'c-ord-status', name: 'status', dataType: 'VARCHAR', length: '32', isPrimaryKey: false, isForeignKey: false, isUnique: false, isNullable: false, defaultValue: "'pending'" },
          { id: 'c-ord-total', name: 'total_amount', dataType: 'DECIMAL', length: '12,2', isPrimaryKey: false, isForeignKey: false, isUnique: false, isNullable: false, defaultValue: '0.00' },
          { id: 'c-ord-placed', name: 'placed_at', dataType: 'TIMESTAMPTZ', isPrimaryKey: false, isForeignKey: false, isUnique: false, isNullable: false, defaultValue: 'CURRENT_TIMESTAMP' },
        ],
        indexes: [
          { id: 'idx-ord-cust', name: 'idx_orders_customer_id', columnIds: ['c-ord-cust'], type: 'BTREE', isUnique: false },
          { id: 'idx-ord-status', name: 'idx_orders_status', columnIds: ['c-ord-status'], type: 'BTREE', isUnique: false },
        ],
      },
      {
        id: 't-products',
        name: 'products',
        comment: 'Sellable catalog SKUs and unit pricing',
        accent: 'sky',
        position: { x: 60, y: 380 },
        columns: [
          { id: 'c-prod-id', name: 'id', dataType: 'UUID', isPrimaryKey: true, isForeignKey: false, isUnique: true, isNullable: false, defaultValue: 'gen_random_uuid()' },
          { id: 'c-prod-sku', name: 'sku', dataType: 'VARCHAR', length: '64', isPrimaryKey: false, isForeignKey: false, isUnique: true, isNullable: false },
          { id: 'c-prod-title', name: 'title', dataType: 'VARCHAR', length: '200', isPrimaryKey: false, isForeignKey: false, isUnique: false, isNullable: false },
          { id: 'c-prod-price', name: 'unit_price', dataType: 'DECIMAL', length: '10,2', isPrimaryKey: false, isForeignKey: false, isUnique: false, isNullable: false },
          { id: 'c-prod-stock', name: 'stock_qty', dataType: 'INT', isPrimaryKey: false, isForeignKey: false, isUnique: false, isNullable: false, defaultValue: '0' },
        ],
        indexes: [
          { id: 'idx-prod-sku', name: 'uq_products_sku', columnIds: ['c-prod-sku'], type: 'UNIQUE', isUnique: true },
        ],
      },
      {
        id: 't-order-items',
        name: 'order_items',
        comment: 'Line-item breakdown linking orders and products',
        accent: 'emerald',
        position: { x: 420, y: 360 },
        columns: [
          { id: 'c-oi-id', name: 'id', dataType: 'UUID', isPrimaryKey: true, isForeignKey: false, isUnique: true, isNullable: false, defaultValue: 'gen_random_uuid()' },
          { id: 'c-oi-order', name: 'order_id', dataType: 'UUID', isPrimaryKey: false, isForeignKey: true, isUnique: false, isNullable: false },
          { id: 'c-oi-prod', name: 'product_id', dataType: 'UUID', isPrimaryKey: false, isForeignKey: true, isUnique: false, isNullable: false },
          { id: 'c-oi-qty', name: 'quantity', dataType: 'INT', isPrimaryKey: false, isForeignKey: false, isUnique: false, isNullable: false, defaultValue: '1' },
          { id: 'c-oi-price', name: 'line_price', dataType: 'DECIMAL', length: '10,2', isPrimaryKey: false, isForeignKey: false, isUnique: false, isNullable: false },
        ],
        indexes: [
          { id: 'idx-oi-order', name: 'idx_order_items_order_id', columnIds: ['c-oi-order'], type: 'BTREE', isUnique: false },
        ],
      },
      {
        id: 't-payments',
        name: 'payments',
        comment: 'Payment gateway settlement records',
        accent: 'amber',
        position: { x: 780, y: 120 },
        columns: [
          { id: 'c-pay-id', name: 'id', dataType: 'UUID', isPrimaryKey: true, isForeignKey: false, isUnique: true, isNullable: false, defaultValue: 'gen_random_uuid()' },
