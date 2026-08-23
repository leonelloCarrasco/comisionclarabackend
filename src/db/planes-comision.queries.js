const pool = require('./pool');

/**
 * Crea un plan de comisión + sus tramos en una sola transacción, y
 * desactiva cualquier plan previamente activo de la empresa (MVP: un solo
 * plan activo a la vez — ver índice único parcial en schema.sql).
 */
async function crearPlanConTramos({ empresaId, nombre, metaMensual, descuentaDevoluciones, tramos }) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      `UPDATE planes_comision SET activo = false WHERE empresa_id = $1 AND activo = true`,
      [empresaId]
    );

    const { rows: planRows } = await client.query(
      `INSERT INTO planes_comision (empresa_id, nombre, meta_mensual, descuenta_devoluciones, activo)
       VALUES ($1, $2, $3, $4, true)
       RETURNING *`,
      [empresaId, nombre, metaMensual, descuentaDevoluciones]
    );
    const plan = planRows[0];

    const tramosCreados = [];
    for (const [index, tramo] of tramos.entries()) {
      const { rows } = await client.query(
        `INSERT INTO tramos_comision (plan_comision_id, orden, desde_pct, hasta_pct, porcentaje_comision)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [plan.id, index + 1, tramo.desdePct, tramo.hastaPct, tramo.porcentajeComision]
      );
      tramosCreados.push(rows[0]);
    }

    await client.query('COMMIT');
    return { ...plan, tramos: tramosCreados };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function buscarPlanActivoDeEmpresa(empresaId) {
  const { rows: planRows } = await pool.query(
    `SELECT * FROM planes_comision WHERE empresa_id = $1 AND activo = true`,
    [empresaId]
  );
  const plan = planRows[0];
  if (!plan) return null;

  const { rows: tramos } = await pool.query(
    `SELECT * FROM tramos_comision WHERE plan_comision_id = $1 ORDER BY orden ASC`,
    [plan.id]
  );
  return { ...plan, tramos };
}

async function buscarPlanPorId(planId) {
  const { rows } = await pool.query('SELECT * FROM planes_comision WHERE id = $1', [planId]);
  return rows[0] || null;
}

module.exports = {
  crearPlanConTramos,
  buscarPlanActivoDeEmpresa,
  buscarPlanPorId,
};
