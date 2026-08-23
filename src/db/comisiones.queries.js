const pool = require('./pool');

/**
 * Reemplaza el cálculo de comisiones de un vendedor para un período
 * completo (borra lo anterior de ese período y vuelve a insertar) — se usa
 * cada vez que entran ventas nuevas o se reasigna una venta, porque el
 * cálculo de un tramo cruzado depende del ORDEN de todas las ventas del
 * período, no solo de la venta que acaba de cambiar (ver comisiones.service.js).
 * No toca períodos ya cerrados (ver periodos.routes.js, que bloquea eso
 * antes de llegar acá).
 */
async function reemplazarComisionesDelPeriodo(vendedorId, periodo, resultadosCalculo, planComisionId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      `DELETE FROM comisiones_calculadas WHERE vendedor_id = $1 AND periodo = $2`,
      [vendedorId, periodo]
    );

    for (const resultado of resultadosCalculo) {
      const { rows } = await client.query(
        `INSERT INTO comisiones_calculadas (venta_id, vendedor_id, plan_comision_id, monto_comision, periodo)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [resultado.ventaId, vendedorId, planComisionId, resultado.montoComision, periodo]
      );
      const comisionCalculadaId = rows[0].id;

      for (const detalle of resultado.detalle) {
        await client.query(
          `INSERT INTO comisiones_calculadas_detalle (comision_calculada_id, tramo_id, monto_en_tramo, porcentaje_aplicado, comision_en_tramo)
           VALUES ($1, $2, $3, $4, $5)`,
          [comisionCalculadaId, detalle.tramoId, detalle.montoEnTramo, detalle.porcentaje, detalle.comisionEnTramo]
        );
      }
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function totalComisionVendedorEnPeriodo(vendedorId, periodo) {
  const { rows } = await pool.query(
    `SELECT COALESCE(SUM(monto_comision), 0)::numeric AS total
     FROM comisiones_calculadas WHERE vendedor_id = $1 AND periodo = $2`,
    [vendedorId, periodo]
  );
  return Number(rows[0].total);
}

/**
 * Resumen por vendedor para el panel del gerente: total ventas, comisión,
 * nombre. LEFT JOIN porque un vendedor sin ventas en el período igual debe
 * aparecer en la tabla (en $0).
 */
async function resumenComisionesPorVendedor(empresaId, periodo) {
  const { rows } = await pool.query(
    `SELECT
       u.id AS vendedor_id,
       u.nombre,
       u.apellido,
       COALESCE(SUM(v.monto), 0)::numeric AS total_ventas,
       COALESCE(SUM(c.monto_comision), 0)::numeric AS total_comision
     FROM users u
     LEFT JOIN ventas v ON v.vendedor_id = u.id AND v.periodo = $2
     LEFT JOIN comisiones_calculadas c ON c.vendedor_id = u.id AND c.periodo = $2
     WHERE u.empresa_id = $1 AND u.rol = 'vendedor' AND u.estado = 'activo'
     GROUP BY u.id, u.nombre, u.apellido
     ORDER BY total_ventas DESC`,
    [empresaId, periodo]
  );
  return rows;
}

module.exports = {
  reemplazarComisionesDelPeriodo,
  totalComisionVendedorEnPeriodo,
  resumenComisionesPorVendedor,
};
