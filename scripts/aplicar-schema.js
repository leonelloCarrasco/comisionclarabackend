/**
 * Aplica src/db/schema.sql completo contra DATABASE_URL. Pensado para
 * instalación limpia (base de datos nueva y vacía) — no es un runner de
 * migraciones incrementales, es la fuente única de verdad del MVP.
 *
 * Uso: node scripts/aplicar-schema.js
 */
const fs = require('fs');
const path = require('path');
const pool = require('../src/db/pool');

async function main() {
  const sql = fs.readFileSync(path.join(__dirname, '../src/db/schema.sql'), 'utf8');
  console.log('Aplicando schema.sql...');
  await pool.query(sql);
  console.log('✅ Schema aplicado correctamente.');
  await pool.end();
}

main().catch((err) => {
  console.error('❌ Error aplicando el schema:', err);
  process.exit(1);
});
