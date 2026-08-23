const pool = require('./pool');

async function crearUsuario({ email, passwordHash, nombre, apellido, empresaId, rol, aceptaTerminos }) {
  const { rows } = await pool.query(
    `INSERT INTO users (email, password_hash, nombre, apellido, empresa_id, rol, estado, acepta_terminos, acepta_terminos_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'activo', $7, CASE WHEN $7 THEN NOW() ELSE NULL END)
     RETURNING id, email, nombre, apellido, empresa_id, rol, estado, created_at`,
    [email.toLowerCase().trim(), passwordHash, nombre, apellido, empresaId, rol, Boolean(aceptaTerminos)]
  );
  return rows[0];
}

async function buscarUsuarioPorEmail(email) {
  const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email.toLowerCase().trim()]);
  return rows[0] || null;
}

async function buscarUsuarioPorId(id) {
  const { rows } = await pool.query(
    `SELECT u.*, e.plan, e.estado_pago, e.fecha_expiracion_trial, e.acceso_hasta,
            e.suscripcion_cancelada_en, e.nombre_empresa, e.rut AS empresa_rut
     FROM users u
     JOIN empresas e ON e.id = u.empresa_id
     WHERE u.id = $1`,
    [id]
  );
  return rows[0] || null;
}

async function listarVendedoresDeEmpresa(empresaId) {
  const { rows } = await pool.query(
    `SELECT id, email, nombre, apellido, estado, created_at
     FROM users
     WHERE empresa_id = $1 AND rol = 'vendedor'
     ORDER BY created_at DESC`,
    [empresaId]
  );
  return rows;
}

async function actualizarDatosUsuario(userId, nombre, apellido) {
  const { rows } = await pool.query(
    `UPDATE users SET nombre = $2, apellido = $3 WHERE id = $1
     RETURNING id, email, nombre, apellido, rol, empresa_id`,
    [userId, nombre, apellido]
  );
  return rows[0] || null;
}

async function obtenerPasswordHash(userId) {
  const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
  return rows[0]?.password_hash || null;
}

async function actualizarPasswordUsuario(userId, passwordHash) {
  await pool.query('UPDATE users SET password_hash = $2 WHERE id = $1', [userId, passwordHash]);
}

async function deshabilitarVendedor(vendedorId, empresaId) {
  const { rows } = await pool.query(
    `UPDATE users SET estado = 'deshabilitado'
     WHERE id = $1 AND empresa_id = $2 AND rol = 'vendedor'
     RETURNING id`,
    [vendedorId, empresaId]
  );
  return rows[0] || null;
}

module.exports = {
  crearUsuario,
  buscarUsuarioPorEmail,
  buscarUsuarioPorId,
  listarVendedoresDeEmpresa,
  deshabilitarVendedor,
  actualizarDatosUsuario,
  obtenerPasswordHash,
  actualizarPasswordUsuario,
};
