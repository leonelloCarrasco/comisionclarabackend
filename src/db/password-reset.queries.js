const pool = require('./pool');

async function crearTokenReset(userId, tokenHash, expiresAt) {
  const { rows } = await pool.query(
    `INSERT INTO password_reset_tokens (user_id, tipo, token_hash, expires_at)
     VALUES ($1, 'reset_password', $2, $3)
     RETURNING *`,
    [userId, tokenHash, expiresAt]
  );
  return rows[0];
}

async function buscarTokenResetVigente(tokenHash) {
  const { rows } = await pool.query(
    `SELECT * FROM password_reset_tokens
     WHERE token_hash = $1 AND tipo = 'reset_password' AND used_at IS NULL AND expires_at > NOW()`,
    [tokenHash]
  );
  return rows[0] || null;
}

async function marcarTokenResetUsado(id) {
  await pool.query('UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1', [id]);
}

async function invalidarTokensResetDeUsuario(userId) {
  await pool.query(
    `UPDATE password_reset_tokens SET used_at = NOW()
     WHERE user_id = $1 AND tipo = 'reset_password' AND used_at IS NULL`,
    [userId]
  );
}

module.exports = {
  crearTokenReset,
  buscarTokenResetVigente,
  marcarTokenResetUsado,
  invalidarTokensResetDeUsuario,
};
