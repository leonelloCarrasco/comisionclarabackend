const { buscarUsuarioPorId } = require('../db/users.queries');

/**
 * Debe usarse DESPUÉS de requireAuth (necesita req.userId ya seteado).
 * Aplica tanto a admin como a vendedor: si la EMPRESA no está activa
 * (trial vencido o pago pendiente), nadie de esa empresa puede usar la app
 * — mismo criterio que MercadoAlerta.
 */
async function requireEmpresaActiva(req, res, next) {
  try {
    const usuario = await buscarUsuarioPorId(req.userId);
    if (!usuario) {
      return res.status(401).json({ error: 'Usuario no encontrado' });
    }
    if (usuario.estado !== 'activo') {
      return res.status(403).json({ error: 'Tu cuenta fue deshabilitada. Contacta al administrador de tu empresa.' });
    }

    if (usuario.estado_pago !== 'activo') {
      return res.status(402).json({
        error: 'La empresa tiene un pago pendiente. El administrador debe completar el pago para seguir usando ComisionClara.',
      });
    }

    if (usuario.plan === 'trial' && usuario.fecha_expiracion_trial && new Date(usuario.fecha_expiracion_trial) < new Date()) {
      return res.status(402).json({
        error: 'El período de prueba de 14 días terminó. El administrador debe elegir un plan para seguir usando ComisionClara.',
        trialVencido: true,
      });
    }

    if (usuario.suscripcion_cancelada_en && usuario.acceso_hasta && new Date(usuario.acceso_hasta) < new Date()) {
      return res.status(402).json({
        error: 'La suscripción cancelada ya no está vigente.',
        accesoCanceladoTerminado: true,
      });
    }

    // Disponible para las rutas siguientes, evita una segunda consulta.
    req.usuarioActual = usuario;

    next();
  } catch (err) {
    console.error('Error en requireEmpresaActiva:', err);
    res.status(500).json({ error: 'Error interno' });
  }
}

module.exports = { requireEmpresaActiva };
