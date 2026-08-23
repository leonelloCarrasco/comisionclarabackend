const pool = require('./pool');

async function buscarCierre(empresaId, periodo) {
  const { rows } = await pool.query(
    `SELECT * FROM periodos_cierre WHERE empresa_id = $1 AND periodo = $2`,
    [empresaId, periodo]
  );
  return rows[0] || null;
}

async function estaPeriodoCerrado(empresaId, periodo) {
  const cierre = await buscarCierre(empresaId, periodo);
  return Boolean(cierre);
}

async function crearCierre({ empresaId, periodo, cerradoPor, totalVentas, totalComision }) {
  const { rows } = await pool.query(
    `INSERT INTO periodos_cierre (empresa_id, periodo, cerrado_por, total_ventas, total_comision)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [empresaId, periodo, cerradoPor, totalVentas, totalComision]
  );
  return rows[0];
}

async function listarCierres(empresaId) {
  const { rows } = await pool.query(
    `SELECT * FROM periodos_cierre WHERE empresa_id = $1 ORDER BY periodo DESC`,
    [empresaId]
  );
  return rows;
}

module.exports = {
  buscarCierre,
  estaPeriodoCerrado,
  crearCierre,
  listarCierres,
};
