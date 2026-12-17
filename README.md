# DataArchitect — Data Modeling Studio

DataArchitect is a visual database modeling and architecture design platform that helps developers create database schemas, manage relationships, visualize entity structures, and generate SQL scripts.

It provides an interactive ER diagram editor and database design workspace without requiring an actual database server.

## Features

### Project Dashboard
- Create database design projects
- Recent schema projects
- Project folders
- Favorite schemas
- Search and filtering
- Schema version history

### Visual Schema Designer
- Interactive ER diagram canvas
- Create and edit tables
- Add and remove columns
- Data type selection
- Primary key management
- Foreign key management
- Unique and nullable constraints
- Default values
- Index definitions
- One-to-one relationships
- One-to-many relationships
- Many-to-many relationships
- Drag-and-drop table positioning

### SQL Generator
- PostgreSQL SQL generation
- MySQL SQL generation
- SQLite SQL generation
- SQL Server SQL generation
- CREATE TABLE statements
- ALTER TABLE statements
- DROP TABLE statements
- Index generation
- Constraint generation
- SQL preview and export

### Advanced Tools
- Schema comparison
- Schema validation
- Database normalization tools
- Data dictionary generator
- Relationship inspector
- Naming convention management
- Documentation generator
- Sample data generation
- JSON schema import and export
- SQL file import for supported syntax

## Authentication
- User registration
- Login and logout
- Protected application routes
- Local session management
- Profile settings

Authentication is designed for local demonstration purposes, not production enterprise security.

## Technology Stack
- React
- TypeScript
- Vite
- Tailwind CSS
- React Flow
- IndexedDB
- LocalStorage
- Python optional for local processing

## Storage
Schema projects and configurations are saved locally. SQL scripts are generated as downloadable files. No database connection is required.

## Installation

```bash
git clone <repository-url>
cd dataarchitect
npm install
npm run dev
```

## Build

```bash
npm run build
```

## Project Goal

To provide a complete visual database architecture environment for designing, documenting, validating, and generating database schemas.

## License

This project is developed for educational and portfolio purposes.
