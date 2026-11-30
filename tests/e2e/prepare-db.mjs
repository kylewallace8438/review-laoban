// Recreates the e2e database and applies migrations. Runs before the test server starts.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const url = new URL(process.env.DATABASE_URL);
const dbName = url.pathname.slice(1);
if (!dbName.endsWith("_e2e")) throw new Error(`Refusing to reset a non-e2e database: ${dbName}`);
const admin = new URL(url);
admin.pathname = "/postgres";

const adminSql = postgres(admin.toString(), { max: 1, onnotice: () => {} });
await adminSql.unsafe(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
await adminSql.unsafe(`CREATE DATABASE "${dbName}"`);
await adminSql.end();

const sql = postgres(url.toString(), { max: 1, onnotice: () => {} });
await migrate(drizzle(sql), { migrationsFolder: "./drizzle" });
await sql.end();
console.log(`e2e database ${dbName} ready`);
