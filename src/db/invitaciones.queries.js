const pool = require('./pool');

async function crearInvitacion({ empresaId, email, nombre, tokenHash, invitadoPor, expiresAt }) {
  const { rows } = await pool.query(
    `INSERT INTO invitaciones_vendedor (empresa_id, email, nombre, token_hash, invitado_por, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, empresa_id, email, nombre, estado, expires_at, created_at`,
    [empresaId, email.toLowerCase().trim(), nombre, tokenHash, invitadoPor, expiresAt]
  );
  return rows[0];
}

async function buscarInvitacionVigentePorTokenHash(tokenHash) {
  const { rows } = await pool.query(
    `SELECT * FROM invitaciones_vendedor
     WHERE token_hash = $1 AND estado = 'pendiente' AND expires_at > NOW()`,
    [tokenHash]
  );
  return rows[0] || null;
}

async function marcarInvitacionAceptada(id) {
  await pool.query(`UPDATE invitaciones_vendedor SET estado = 'aceptada' WHERE id = $1`, [id]);
}

async function revocarInvitacion(id, empresaId) {
  const { rows } = await pool.query(
    `UPDATE invitaciones_vendedor SET estado = 'revocada'
     WHERE id = $1 AND empresa_id = $2 AND estado = 'pendiente'
     RETURNING id`,
    [id, empresaId]
  );
  return rows[0] || null;
}

async function listarInvitacionesDeEmpresa(empresaId) {
  const { rows } = await pool.query(
    `SELECT id, email, nombre, estado, expires_at, created_at
     FROM invitaciones_vendedor
     WHERE empresa_id = $1
     ORDER BY created_at DESC`,
    [empresaId]
  );
  return rows;
}

async function contarInvitacionesPendientes(empresaId) {
  const { rows } = await pool.query(
    `SELECT COUNT(*)::int AS total FROM invitaciones_vendedor
     WHERE empresa_id = $1 AND estado = 'pendiente' AND expires_at > NOW()`,
    [empresaId]
  );
  return rows[0].total;
}

module.exports = {
  crearInvitacion,
  buscarInvitacionVigentePorTokenHash,
  marcarInvitacionAceptada,
  revocarInvitacion,
  listarInvitacionesDeEmpresa,
  contarInvitacionesPendientes,
};
