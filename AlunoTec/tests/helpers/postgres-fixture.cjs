/* PostgreSQL real em WebAssembly, sem rede, contas reais ou credenciais. */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const {
  createRequire
} = require("node:module");
const backendRequire = createRequire(path.resolve(__dirname, "../../backend/package.json"));
const {
  PGlite
} = backendRequire("@electric-sql/pglite");
const {
  createPostgresDatabase
} = require("../../backend/database.js");
async function createFixture({
  initialized = true
} = {}) {
  const engine = new PGlite();
  const secret = crypto.randomBytes(32).toString("hex");
  let queue = Promise.resolve();
  let counter = 0;
  const calls = [];
  function pool() {
    return {
      async connect() {
        const previous = queue;
        let release;
        queue = new Promise(resolve => {
          release = resolve;
        });
        await previous;
        const id = ++counter;
        return {
          async query(sql, values = []) {
            calls.push({
              client: id,
              sql
            });
            const result = !values.length && sql.includes(";") ? (await engine.exec(sql)).at(-1) : await engine.query(sql, values);
            const rows = (result?.rows || []).map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, typeof value === "bigint" ? Number(value) : value])));
            return {
              rows,
              rowCount: result?.affectedRows || rows.length
            };
          },
          release
        };
      },
      async query(sql, values) {
        const client = await this.connect();
        try {
          return await client.query(sql, values);
        } finally {
          client.release();
        }
      },
      async end() {}
    };
  }
  await engine.exec("SET search_path TO alunotec,pg_catalog");
  if (initialized) {
    await engine.exec(fs.readFileSync(path.resolve(__dirname, "../../backend/supabase-central-schema.sql"), "utf8"));
    await engine.query("INSERT INTO app_metadata(key,value) VALUES('code_secret',$1),('migration_complete','1')", [secret]);
  }
  return {
    secret,
    calls,
    engine,
    db: createPostgresDatabase(pool(), "supabase-ficticio"),
    otherDatabase: () => createPostgresDatabase(pool(), "supabase-ficticio"),
    close: () => engine.close()
  };
}
module.exports = {
  createFixture
};
