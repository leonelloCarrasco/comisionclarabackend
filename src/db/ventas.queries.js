const pool = require('./pool');

/**
 * Inserta ventas en lote dentro de una transacción. Ventas de origen
 * 'bsale' con codigo_externo repetido se ignoran silenciosamente (ON
 * CONFLICT DO NOTHING) gracias al índice único de schema.sql — así una
 * resincronización no duplica nada. Devuelve solo las filas que sí se
 * insertaron (para saber cuántas eran nuevas de verdad).
 */
async function insertarVentasEnLote(ventas) {
  if (ventas.length === 0) return [];

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const insertadas = [];

    for (const venta of ventas) {
      const periodo = venta.fecha.slice(0, 7); // 'YYYY-MM-DD' -> 'YYYY-MM'
      const { rows } = await client.query(
        `INSERT INTO ventas (empresa_id, vendedor_id, fecha, monto, cliente, origen, codigo_externo, periodo)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (empresa_id, origen, codigo_externo) WHERE codigo_externo IS NOT NULL DO NOTHING
         RETURNING *`,
        [
          venta.empresaId,
          venta.vendedorId ?? null,
          venta.fecha,
          venta.monto,
          venta.cliente ?? null,
          venta.origen ?? 'csv',
          venta.codigoExterno ?? null,
          periodo,
        ]
      );
      if (rows[0]) insertadas.push(rows[0]);
    }

    await client.query('COMMIT');
    return insertadas;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Ventas de un vendedor en un período, ordenadas cronológicamente — este
 * orden es el input directo del motor de cálculo (ver comisiones.service.js),
 * por eso el ORDER BY es exactamente fecha, luego id como desempate estable.
 */
async function listarVentasVendedorEnPeriodo(vendedorId, periodo) {
  const { rows } = await pool.query(
    `SELECT * FROM ventas
     WHERE vendedor_id = $1 AND periodo = $2
     ORDER BY fecha ASC, id ASC`,
    [vendedorId, periodo]
  );
  return rows;
}

async function listarVendedoresConVentasEnPeriodo(empresaId, periodo) {
  const { rows } = await pool.query(
    `SELECT DISTINCT vendedor_id FROM ventas
     WHERE empresa_id = $1 AND periodo = $2 AND vendedor_id IS NOT NULL`,
    [empresaId, periodo]
  );
  return rows.map((r) => r.vendedor_id);
}

async function listarVentasSinAsignar(empresaId, periodo) {
  const { rows } = await pool.query(
    `SELECT * FROM ventas WHERE empresa_id = $1 AND periodo = $2 AND vendedor_id IS NULL ORDER BY fecha DESC`,
    [empresaId, periodo]
  );
  return rows;
}

async function asignarVendedorAVenta(ventaId, empresaId, vendedorId) {
  const { rows } = await pool.query(
    `UPDATE ventas SET vendedor_id = $3 WHERE id = $1 AND empresa_id = $2 RETURNING *`,
    [ventaId, empresaId, vendedorId]
  );
  return rows[0] || null;
}

async function ultimasVentasDeVendedor(vendedorId, limite = 10) {
  const { rows } = await pool.query(
    `SELECT * FROM ventas WHERE vendedor_id = $1 ORDER BY fecha DESC, id DESC LIMIT $2`,
    [vendedorId, limite]
  );
  return rows;
}

module.exports = {
  insertarVentasEnLote,
  listarVentasVendedorEnPeriodo,
  listarVendedoresConVentasEnPeriodo,
  listarVentasSinAsignar,
  asignarVendedorAVenta,
  ultimasVentasDeVendedor,
};
