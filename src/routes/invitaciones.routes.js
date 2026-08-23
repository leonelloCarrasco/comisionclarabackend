const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const {
  crearInvitacion,
  buscarInvitacionVigentePorTokenHash,
  marcarInvitacionAceptada,
  revocarInvitacion,
  listarInvitacionesDeEmpresa,
  contarInvitacionesPendientes,
} = require('../db/invitaciones.queries');
const { crearUsuario, buscarUsuarioPorEmail, listarVendedoresDeEmpresa, deshabilitarVendedor } = require('../db/users.queries');
const { contarVendedoresActivos } = require('../db/empresas.queries');
const { enviarInvitacionVendedor } = require('../services/email.service');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireEmpresaActiva } = require('../middleware/requireEmpresaActiva.middleware');
const { requireAdmin } = require('../middleware/requireAdmin.middleware');
const { PLANES } = require('../utils/planes');

const router = express.Router();
const INVITACION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 días
const SALT_ROUNDS = 10;

function hashearToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

/**
 * POST /api/invitaciones — el admin invita a un vendedor por email.
 * No bloquea al superar el límite de vendedores incluidos en el plan; solo
 * avisa (el cobro por vendedor adicional es un ajuste manual de
 * facturación en v1 — ver utils/planes.js).
 */
router.post('/', requireAuth, requireEmpresaActiva, requireAdmin, async (req, res) => {
  try {
    const { email, nombre } = req.body;
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Email inválido.' });
    }

    const usuarioExistente = await buscarUsuarioPorEmail(email);
    if (usuarioExistente) {
      return res.status(409).json({ error: 'Ya existe una cuenta con ese email.' });
    }

    const empresaId = req.usuarioActual.empresa_id;
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + INVITACION_TTL_MS);

    const invitacion = await crearInvitacion({
      empresaId,
      email,
      nombre: nombre || null,
      tokenHash: hashearToken(token),
      invitadoPor: req.usuarioActual.id,
      expiresAt,
    });

    await enviarInvitacionVendedor({
      email,
      nombreEmpresa: req.usuarioActual.nombre_empresa,
      nombreInvitador: req.usuarioActual.nombre || 'El administrador',
      token,
    });

    const [activos, pendientes] = await Promise.all([
      contarVendedoresActivos(empresaId),
      contarInvitacionesPendientes(empresaId),
    ]);
    const limite = PLANES.pagado.limiteVendedoresIncluidos;
    const avisoLimite = activos + pendientes > limite
      ? `Ya superaste los ${limite} vendedores incluidos en tu plan — se ajustará el cobro mensual ($${PLANES.pagado.costoVendedorAdicional} por vendedor adicional).`
      : null;

    res.status(201).json({ invitacion, avisoLimite });
  } catch (err) {
    console.error('Error en POST /invitaciones:', err);
    res.status(500).json({ error: 'Error interno al crear la invitación.' });
  }
});

router.get('/', requireAuth, requireEmpresaActiva, requireAdmin, async (req, res) => {
  try {
    const invitaciones = await listarInvitacionesDeEmpresa(req.usuarioActual.empresa_id);
    res.json(invitaciones);
  } catch (err) {
    console.error('Error en GET /invitaciones:', err);
    res.status(500).json({ error: 'Error interno.' });
  }
});

router.delete('/:id', requireAuth, requireEmpresaActiva, requireAdmin, async (req, res) => {
  try {
    const revocada = await revocarInvitacion(Number(req.params.id), req.usuarioActual.empresa_id);
    if (!revocada) return res.status(404).json({ error: 'Invitación no encontrada o ya no está pendiente.' });
    res.json({ mensaje: 'Invitación revocada.' });
  } catch (err) {
    console.error('Error en DELETE /invitaciones/:id:', err);
    res.status(500).json({ error: 'Error interno.' });
  }
});

/** GET /api/invitaciones/:token/detalle — para precargar el form de aceptación (sin auth, es un link público). */
router.get('/:token/detalle', async (req, res) => {
  try {
    const invitacion = await buscarInvitacionVigentePorTokenHash(hashearToken(req.params.token));
    if (!invitacion) return res.status(404).json({ error: 'La invitación no existe o ya venció.' });
    res.json({ email: invitacion.email, nombre: invitacion.nombre });
  } catch (err) {
    console.error('Error en GET /invitaciones/:token/detalle:', err);
    res.status(500).json({ error: 'Error interno.' });
  }
});

/** POST /api/invitaciones/:token/aceptar — el vendedor completa su registro. Sin auth previa. */
router.post('/:token/aceptar', async (req, res) => {
  try {
    const { password, nombre, apellido, aceptaTerminos } = req.body;
    if (!password || password.length < 8) {
      return res.status(400).json({ error: 'La clave debe tener al menos 8 caracteres.' });
    }
    if (!aceptaTerminos) {
      return res.status(400).json({ error: 'Debes aceptar los términos y condiciones.' });
    }

    const invitacion = await buscarInvitacionVigentePorTokenHash(hashearToken(req.params.token));
    if (!invitacion) return res.status(400).json({ error: 'La invitación no existe o ya venció.' });

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const usuario = await crearUsuario({
      email: invitacion.email,
      passwordHash,
      nombre: nombre || invitacion.nombre,
      apellido,
      empresaId: invitacion.empresa_id,
      rol: 'vendedor',
      aceptaTerminos: true,
    });

    await marcarInvitacionAceptada(invitacion.id);

    const token = jwt.sign({ userId: usuario.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ token, usuario });
  } catch (err) {
    console.error('Error en POST /invitaciones/:token/aceptar:', err);
    res.status(500).json({ error: 'Error interno al aceptar la invitación.' });
  }
});

router.get('/vendedores', requireAuth, requireEmpresaActiva, requireAdmin, async (req, res) => {
  try {
    const vendedores = await listarVendedoresDeEmpresa(req.usuarioActual.empresa_id);
    res.json(vendedores);
  } catch (err) {
    console.error('Error en GET /invitaciones/vendedores:', err);
    res.status(500).json({ error: 'Error interno.' });
  }
});

router.delete('/vendedores/:id', requireAuth, requireEmpresaActiva, requireAdmin, async (req, res) => {
  try {
    const deshabilitado = await deshabilitarVendedor(Number(req.params.id), req.usuarioActual.empresa_id);
    if (!deshabilitado) return res.status(404).json({ error: 'Vendedor no encontrado.' });
    res.json({ mensaje: 'Vendedor deshabilitado.' });
  } catch (err) {
    console.error('Error en DELETE /invitaciones/vendedores/:id:', err);
    res.status(500).json({ error: 'Error interno.' });
  }
});

module.exports = router;
