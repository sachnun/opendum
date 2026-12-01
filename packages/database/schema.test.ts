import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "bun:test";

import { isTable, getTableName, SQL } from "drizzle-orm";
import { getTableConfig, IndexedColumn, type PgTable } from "drizzle-orm/pg-core";

import * as schema from "@opendum/database/schema/index";

type DefaultValue =
  | { kind: "none" }
  | { kind: "sql" }
  | { kind: "literal"; value: string | number | boolean }
  | { kind: "array"; value: unknown[] }
  | { kind: "unsupported"; value: string };

interface ParsedColumn {
  type: string;
  notNull: boolean;
  primary: boolean;
  defaultValue: DefaultValue;
}

interface ParsedTable {
  columns: Map<string, ParsedColumn>;
  uniques: Map<string, string[]>;
}

interface ParsedForeignKey {
  table: string;
  columns: string[];
  foreignTable: string;
  foreignColumns: string[];
  onDelete: string;
  onUpdate: string;
}

interface ParsedSchema {
  tables: Map<string, ParsedTable>;
  indexes: Map<string, { table: string; unique: boolean; columns: string[] }>;
  foreignKeys: Map<string, ParsedForeignKey>;
}

const drizzleDir = join(dirname(fileURLToPath(import.meta.url)), "drizzle");

const TYPE_BY_SQL: Record<string, string> = {
  text: "string",
  integer: "number",
  boolean: "boolean",
  timestamp: "date",
  jsonb: "json",
  "text[]": "array",
};

const PARSER_SKIPPED_STATEMENTS = [
  /^CREATE EXTENSION /,
  /^CREATE STATISTICS /,
  /^ANALYZE /,
  /^ALTER TABLE "[^"]+" SET \(/,
  /^ALTER TABLE "[^"]+" SET UNLOGGED$/,
  /^ALTER TABLE "[^"]+" SET \(fillfactor/,
];

function columnList(raw: string): string[] {
  return raw
    .split(",")
    .map((column) => column.trim().replace(/^"|"$/g, ""))
    .filter(Boolean);
}

function parseDefault(raw: string | undefined): DefaultValue {
  if (raw === undefined) return { kind: "none" };
  const value = raw.trim();

  if (value.endsWith("()")) return { kind: "sql" };
  if (value.startsWith("'") && value.endsWith("'")) {
    const inner = value.slice(1, -1);
    if (inner.startsWith("{") && inner.endsWith("}")) {
      return { kind: "array", value: columnList(inner.slice(1, -1)) };
    }
    return { kind: "literal", value: inner };
  }
  if (value === "true" || value === "false") return { kind: "literal", value: value === "true" };
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return { kind: "literal", value: Number(value) };

  return { kind: "unsupported", value };
}

const UNSUPPORTED_COLUMN: ParsedColumn = {
  type: "unsupported",
  notNull: false,
  primary: false,
  defaultValue: { kind: "none" },
};

function parseColumn(line: string): [string, ParsedColumn] {
  const match = line.match(/^"([^"]+)" ([a-z]+(?:\[\])?)(.*)$/);
  if (!match) return ["", UNSUPPORTED_COLUMN];

  const [, name, type, rawFlags] = match;
  if (!(type in TYPE_BY_SQL)) return [name, UNSUPPORTED_COLUMN];

  let flags = rawFlags;
  const primary = /\bPRIMARY KEY\b/.test(flags);
  flags = flags.replace(/\bPRIMARY KEY\b/, "");
  const notNull = /\bNOT NULL\b/.test(flags);
  flags = flags.replace(/\s*\bNOT NULL\b/, "");
  const defaultMatch = flags.match(/\bDEFAULT (.+)$/);

  return [
    name,
    {
      type: TYPE_BY_SQL[type],
      notNull,
      primary,
      defaultValue: parseDefault(defaultMatch?.[1]),
    },
  ];
}

function createTable(name: string, body: string, parsed: ParsedSchema): void {
  const table: ParsedTable = { columns: new Map(), uniques: new Map() };

  for (const rawLine of body.split("\n")) {
    const line = rawLine.trim().replace(/,$/, "");
    if (!line) continue;

    const unique = line.match(/^CONSTRAINT "([^"]+)" UNIQUE\(([^)]*)\)$/);
    if (unique) {
      table.uniques.set(unique[1], columnList(unique[2]));
      continue;
    }

    const [columnName, column] = parseColumn(line);
    table.columns.set(columnName, column);
  }

  parsed.tables.set(name, table);
}

function parseSql(statements: string[]): ParsedSchema {
  const parsed: ParsedSchema = { tables: new Map(), indexes: new Map(), foreignKeys: new Map() };

  for (const statement of statements) {
    if (statement.startsWith("INSERT INTO ")) continue;
    if (statement.startsWith("DELETE FROM ")) continue;

    const tableMatch = statement.match(/^CREATE TABLE "([^"]+)" \(([\s\S]*)\)$/);
    if (tableMatch) {
      createTable(tableMatch[1], tableMatch[2], parsed);
      continue;
    }

    const foreignKey = statement.match(
      /^ALTER TABLE "([^"]+)" ADD CONSTRAINT "([^"]+)" FOREIGN KEY \(([^)]*)\) REFERENCES "public"\."([^"]+)"\(([^)]*)\) ON DELETE (.+?) ON UPDATE (.+)$/,
    );
    if (foreignKey) {
      parsed.foreignKeys.set(foreignKey[2], {
        table: foreignKey[1],
        columns: columnList(foreignKey[3]),
        foreignTable: foreignKey[4],
        foreignColumns: columnList(foreignKey[5]),
        onDelete: foreignKey[6],
        onUpdate: foreignKey[7],
      });
      continue;
    }

    const createIndex = statement.match(/^CREATE (UNIQUE )?INDEX "([^"]+)" ON "([^"]+)" USING \w+ \(([^)]*)\)$/);
    if (createIndex) {
      parsed.indexes.set(createIndex[2], {
        table: createIndex[3],
        unique: Boolean(createIndex[1]),
        columns: columnList(createIndex[4]),
      });
      continue;
    }

    const addColumn = statement.match(/^ALTER TABLE "([^"]+)" ADD COLUMN (.+)$/);
    if (addColumn) {
      const [columnName, column] = parseColumn(addColumn[2]);
      parsed.tables.get(addColumn[1])?.columns.set(columnName, column);
      continue;
    }

    const alterColumn = statement.match(/^ALTER TABLE "([^"]+)" ALTER COLUMN "([^"]+)" (DROP|SET) NOT NULL$/);
    if (alterColumn) {
      const column = parsed.tables.get(alterColumn[1])?.columns.get(alterColumn[2]);
      if (column) column.notNull = alterColumn[3] === "SET";
      continue;
    }

    const dropColumn = statement.match(/^ALTER TABLE "([^"]+)" DROP COLUMN "([^"]+)"$/);
    if (dropColumn) {
      parsed.tables.get(dropColumn[1])?.columns.delete(dropColumn[2]);
      continue;
    }

    const dropConstraint = statement.match(/^ALTER TABLE "([^"]+)" DROP CONSTRAINT "([^"]+)"$/);
    if (dropConstraint) {
      parsed.foreignKeys.delete(dropConstraint[2]);
      for (const [name] of parsed.indexes) {
        if (name === dropConstraint[2]) parsed.indexes.delete(name);
      }
      for (const table of parsed.tables.values()) {
        table.uniques.delete(dropConstraint[2]);
      }
      if (dropConstraint[2].endsWith("_pkey")) {
        for (const column of parsed.tables.get(dropConstraint[1])?.columns.values() ?? []) {
          column.primary = false;
        }
      }
      continue;
    }

    const addUnique = statement.match(
      /^ALTER TABLE "([^"]+)" ADD CONSTRAINT "([^"]+)" UNIQUE\(([^)]*)\)$/,
    );
    if (addUnique) {
      parsed.tables.get(addUnique[1])?.uniques.set(addUnique[2], columnList(addUnique[3]));
      continue;
    }

    const dropTable = statement.match(/^DROP TABLE "([^"]+)"( CASCADE)?$/);
    if (dropTable) {
      const name = dropTable[1];
      parsed.tables.delete(name);
      for (const [indexName, index] of parsed.indexes) {
        if (index.table === name) parsed.indexes.delete(indexName);
      }
      for (const [constraintName, foreignKey] of parsed.foreignKeys) {
        if (foreignKey.table === name) parsed.foreignKeys.delete(constraintName);
      }
      continue;
    }

    const dropIndex = statement.match(/^DROP INDEX "([^"]+)"$/);
    if (dropIndex) {
      parsed.indexes.delete(dropIndex[1]);
      continue;
    }

    continue;
  }

  return parsed;
}

function loadSql(): ParsedSchema {
  const files = readdirSync(drizzleDir)
    .filter((name) => name.endsWith(".sql"))
    .sort();
  expect(files.length > 0, `expected committed migrations in ${drizzleDir}`).toBeTruthy();

  const statements = files.flatMap((file) =>
    readFileSync(join(drizzleDir, file), "utf8")
      .split("--> statement-breakpoint")
      .map((statement) => statement.trim().replace(/;$/, ""))
      .filter(Boolean),
  );

  return parseSql(
    statements.filter(
      (statement) => !PARSER_SKIPPED_STATEMENTS.some((pattern) => pattern.test(statement)),
    ),
  );
}

function normalizeDefault(value: unknown): DefaultValue {
  if (value === undefined) return { kind: "none" };
  if (value instanceof SQL) return { kind: "sql" };
  if (Array.isArray(value)) return { kind: "array", value };
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return { kind: "literal", value };
  }

  return { kind: "unsupported", value: String(value) };
}

function drizzleTables(): PgTable[] {
  return Object.values(schema).filter(isTable);
}

function columnName(column: unknown): string {
  if (column instanceof IndexedColumn && typeof column.name === "string") return column.name;
  return "";
}

function named<T extends object>(name: string, value: T): T & { name: string } {
  return { name, ...value };
}

function compare(left: string, right: string): number {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

function sorted<T>(values: T[], key: (value: T) => string): T[] {
  return [...values].sort((left, right) => compare(key(left), key(right)));
}

const sql = loadSql();
const tablesByName = new Map(drizzleTables().map((table) => [getTableName(table), table]));

test("committed migrations define exactly the drizzle tables", () => {
  expect(sorted([...sql.tables.keys()], (name) => name)).toEqual(sorted([...tablesByName.keys()], (name) => name));
});

test("table columns match the drizzle schema", () => {
  for (const [name, table] of tablesByName) {
    const config = getTableConfig(table);
    const expected = [...config.columns]
      .map((column) => ({
        name: column.name,
        type: column.dataType,
        notNull: column.notNull,
        primary: column.primary,
        defaultValue: normalizeDefault(column.default),
      }))
      .sort((left, right) => compare(left.name, right.name));
    const actual = [...(sql.tables.get(name)?.columns ?? new Map())]
      .map(([columnName, column]) => named(columnName, column))
      .sort((left, right) => compare(left.name, right.name));

    expect(actual, `column mismatch for table ${name} (sql=${JSON.stringify([...(sql.tables.get(name)?.columns ?? new Map())].find(([k]) => k === "dpopBoundAccessTokens"))})`).toEqual(expected);
  }
});

test("unique constraints match the drizzle schema", () => {
  for (const [name, table] of tablesByName) {
    const config = getTableConfig(table);
    const expected = config.columns
      .filter((column) => column.isUnique)
      .map((column) => ({ name: column.uniqueName, columns: [column.name] }))
      .sort((left, right) => compare(String(left.name), String(right.name)));
    const actual = [...(sql.tables.get(name)?.uniques ?? new Map())]
      .map(([constraintName, columns]) => ({ name: constraintName, columns }))
      .sort((left, right) => compare(String(left.name), String(right.name)));

    expect(actual, `unique constraint mismatch for table ${name}`).toEqual(expected);
  }
});

test("indexes match the drizzle schema", () => {
  const expected = drizzleTables()
    .flatMap((table) =>
      getTableConfig(table).indexes.map((index) => ({
        name: String(index.config.name),
        table: getTableName(table),
        unique: index.config.unique,
        columns: index.config.columns.map(columnName),
      })),
    )
    .sort((left, right) => compare(String(left.name), String(right.name)));
  const actual = [...sql.indexes]
    .map(([indexName, index]) => named(indexName, index))
    .sort((left, right) => compare(String(left.name), String(right.name)));

  expect(actual).toEqual(expected);
});

test("foreign keys match the drizzle schema", () => {
  const expected = drizzleTables()
    .flatMap((table) =>
      getTableConfig(table).foreignKeys.map((foreignKey) => {
        const reference = foreignKey.reference();

        return {
          name: foreignKey.getName(),
          table: getTableName(table),
          columns: reference.columns.map((column) => column.name),
          foreignTable: getTableName(reference.foreignTable),
          foreignColumns: reference.foreignColumns.map((column) => column.name),
          onDelete: foreignKey.onDelete ?? "no action",
          onUpdate: foreignKey.onUpdate ?? "no action",
        };
      }),
    )
    .sort((left, right) => compare(String(left.name), String(right.name)));
  const actual = [...sql.foreignKeys]
    .map(([constraintName, foreignKey]) => named(constraintName, foreignKey))
    .sort((left, right) => compare(left.name, right.name));

  expect(actual).toEqual(expected);
});
