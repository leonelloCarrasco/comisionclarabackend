const pool = require('./pool');

async function crearEmpresa({ rut, nombreEmpresa, plan, montoMensual, fechaExpiracionTrial }) {
  const { rows } = await pool.query(
    `INSERT INTO empresas (rut, nombre_empresa, plan, monto_mensual, fecha_expiracion_trial)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING *`,
    [rut, nombreEmpresa, plan, montoMensual, fechaExpiracionTrial]
  );
  return rows[0];
}

async function buscarEmpresaPorRut(rut) {
  const { rows } = await pool.query('SELECT * FROM empresas WHERE rut = $1', [rut]);
  return rows[0] || null;
}

async function buscarEmpresaPorId(id) {
  const { rows } = await pool.query('SELECT * FROM empresas WHERE id = $1', [id]);
  return rows[0] || null;
}

async function actualizarEstadoPagoEmpresa(empresaId, estadoPago) {
  await pool.query('UPDATE empresas SET estado_pago = $2 WHERE id = $1', [empresaId, estadoPago]);
}

async function guardarSuscripcionMercadoPago(empresaId, { subscriptionId, plan, montoMensual }) {
  const { rows } = await pool.query(
    `UPDATE empresas
     SET mercadopago_subscription_id = $2, plan = $3, monto_mensual = $4, estado_pago = 'activo'
     WHERE id = $1
     RETURNING *`,
    [empresaId, subscriptionId, plan, montoMensual]
  );
  return rows[0];
}

async function contarVendedoresActivos(empresaId) {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS total FROM users WHERE empresa_id = $1 AND rol = 'vendedor' AND estado = 'activo'`,
    [empresaId]
  );
  return rows[0].total;
}

module.exports = {
  crearEmpresa,
  buscarEmpresaPorRut,
  buscarEmpresaPorId,
  actualizarEstadoPagoEmpresa,
  guardarSuscripcionMercadoPago,
  contarVendedoresActivos,
};
