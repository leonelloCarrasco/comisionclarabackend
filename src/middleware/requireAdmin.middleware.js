/**
 * Debe usarse DESPUÉS de requireEmpresaActiva (necesita req.usuarioActual
 * ya seteado). Bloquea a vendedores de rutas exclusivas del admin
 * (configurar plan de comisión, invitar vendedores, cerrar el mes, etc.).
 */
function requireAdmin(req, res, next) {
  if (!req.usuarioActual || req.usuarioActual.rol !== 'admin') {
    return res.status(403).json({ error: 'Esta acción requiere permisos de administrador.' });
  }
  next();
}

module.exports = { requireAdmin };
