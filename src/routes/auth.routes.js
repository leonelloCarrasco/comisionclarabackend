const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const { crearUsuario, buscarUsuarioPorEmail, buscarUsuarioPorId, actualizarDatosUsuario, obtenerPasswordHash, actualizarPasswordUsuario } = require('../db/users.queries');
const { crearEmpresa, buscarEmpresaPorRut } = require('../db/empresas.queries');
const {
  crearTokenReset,
  buscarTokenResetVigente,
  marcarTokenResetUsado,
  invalidarTokensResetDeUsuario,
} = require('../db/password-reset.queries');
const { enviarRecuperacionClave } = require('../services/email.service');
const { validarRut, normalizarRut } = require('../utils/rut');
const { requireAuth } = require('../middleware/auth.middleware');
const { PLANES } = require('../utils/planes');

const router = express.Router();
const SALT_ROUNDS = 10;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hora

function generarTokenAleatorio() {
  return crypto.randomBytes(32).toString('hex');
}

function hashearToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function generarJwt(userId) {
  return jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: '7d' });
}

function emailValido(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * POST /api/auth/register
 * Registra la EMPRESA y su usuario admin en un solo paso. A diferencia de
 * MercadoAlerta, acá no hay confirmación de email como paso obligatorio
 * (se dejó fuera del alcance del MVP a propósito — ver README) y arranca
 * directo en trial de 14 días.
 */
router.post('/register', async (req, res) => {
  try {
    const { rut, nombreEmpresa, email, password, nombre, apellido, aceptaTerminos } = req.body;

    if (!rut || !validarRut(rut)) {
      return res.status(400).json({ error: 'RUT de empresa inválido.' });
    }
    if (!nombreEmpresa || nombreEmpresa.trim().length < 2) {
      return res.status(400).json({ error: 'Falta el nombre de la empresa.' });
    }
    if (!emailValido(email)) {
      return res.status(400).json({ error: 'Email inválido.' });
    }
    if (!password || password.length < 8) {
      return res.status(400).json({ error: 'La clave debe tener al menos 8 caracteres.' });
    }
    if (!aceptaTerminos) {
      return res.status(400).json({ error: 'Debes aceptar los términos y condiciones.' });
    }

    const rutNormalizado = normalizarRut(rut);

    const empresaExistente = await buscarEmpresaPorRut(rutNormalizado);
    if (empresaExistente) {
      return res.status(409).json({ error: 'Ya existe una empresa registrada con ese RUT.' });
    }
    const usuarioExistente = await buscarUsuarioPorEmail(email);
    if (usuarioExistente) {
      return res.status(409).json({ error: 'Ya existe una cuenta con ese email.' });
    }

    const fechaExpiracionTrial = new Date(Date.now() + PLANES.trial.diasTrial * 24 * 60 * 60 * 1000);

    const empresa = await crearEmpresa({
      rut: rutNormalizado,
      nombreEmpresa: nombreEmpresa.trim(),
      plan: 'trial',
      montoMensual: null,
      fechaExpiracionTrial,
    });

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const usuario = await crearUsuario({
      email,
      passwordHash,
      nombre,
      apellido,
      empresaId: empresa.id,
      rol: 'admin',
      aceptaTerminos: true,
    });

    const token = generarJwt(usuario.id);
    res.status(201).json({
      token,
      usuario: { ...usuario, empresaNombre: empresa.nombre_empresa },
      trial: { diasTrial: PLANES.trial.diasTrial, expira: fechaExpiracionTrial },
    });
  } catch (err) {
    console.error('Error en POST /auth/register:', err);
    res.status(500).json({ error: 'Error interno al registrar la empresa.' });
  }
});

/**
 * POST /api/auth/login — sirve tanto para admin como para vendedor, el rol
 * viene en la fila de users y el frontend redirige según corresponda.
 */
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!emailValido(email) || !password) {
      return res.status(400).json({ error: 'Email o clave inválidos.' });
    }

    const usuario = await buscarUsuarioPorEmail(email);
    if (!usuario) {
      return res.status(401).json({ error: 'Email o clave incorrectos.' });
    }
    if (usuario.estado !== 'activo') {
      return res.status(403).json({ error: 'Esta cuenta fue deshabilitada.' });
    }

    const claveValida = await bcrypt.compare(password, usuario.password_hash);
    if (!claveValida) {
      return res.status(401).json({ error: 'Email o clave incorrectos.' });
    }

    const token = generarJwt(usuario.id);
    res.json({
      token,
      usuario: {
        id: usuario.id,
        email: usuario.email,
        nombre: usuario.nombre,
        apellido: usuario.apellido,
        rol: usuario.rol,
        empresaId: usuario.empresa_id,
      },
    });
  } catch (err) {
    console.error('Error en POST /auth/login:', err);
    res.status(500).json({ error: 'Error interno al iniciar sesión.' });
  }
});

router.get('/me', requireAuth, async (req, res) => {
  try {
    const usuario = await buscarUsuarioPorId(req.userId);
    if (!usuario) return res.status(404).json({ error: 'Usuario no encontrado.' });

    res.json({
      id: usuario.id,
      email: usuario.email,
      nombre: usuario.nombre,
      apellido: usuario.apellido,
      rol: usuario.rol,
      empresaId: usuario.empresa_id,
      empresaNombre: usuario.nombre_empresa,
      rut: usuario.empresa_rut,
      plan: usuario.plan,
      estadoPago: usuario.estado_pago,
      fechaExpiracionTrial: usuario.fecha_expiracion_trial,
    });
  } catch (err) {
    console.error('Error en GET /auth/me:', err);
    res.status(500).json({ error: 'Error interno.' });
  }
});

router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    // Respuesta genérica siempre — no revelar si el email existe o no.
    const respuestaGenerica = { mensaje: 'Si el email existe, te llegará un link para recuperar tu clave.' };

    if (!emailValido(email)) return res.json(respuestaGenerica);

    const usuario = await buscarUsuarioPorEmail(email);
    if (!usuario) return res.json(respuestaGenerica);

    await invalidarTokensResetDeUsuario(usuario.id);
    const token = generarTokenAleatorio();
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
    await crearTokenReset(usuario.id, hashearToken(token), expiresAt);
    await enviarRecuperacionClave({ email: usuario.email, token });

    res.json(respuestaGenerica);
  } catch (err) {
    console.error('Error en POST /auth/forgot-password:', err);
    res.status(500).json({ error: 'Error interno.' });
  }
});

router.post('/reset-password', async (req, res) => {
  try {
    const { token, password } = req.body;
    if (!token || !password || password.length < 8) {
      return res.status(400).json({ error: 'Datos inválidos.' });
    }

    const tokenRow = await buscarTokenResetVigente(hashearToken(token));
    if (!tokenRow) {
      return res.status(400).json({ error: 'El link de recuperación es inválido o ya venció.' });
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    const pool = require('../db/pool');
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [passwordHash, tokenRow.user_id]);
    await marcarTokenResetUsado(tokenRow.id);

    res.json({ mensaje: 'Clave actualizada correctamente.' });
  } catch (err) {
    console.error('Error en POST /auth/reset-password:', err);
    res.status(500).json({ error: 'Error interno.' });
  }
});

/**
 * PUT /api/auth/me — el usuario (admin o vendedor) edita su propio nombre y
 * apellido. El email NO es editable acá a propósito (mismo criterio que
 * MercadoAlerta: es el identificador de login, cambiarlo es un caso aparte).
 */
router.put('/me', requireAuth, async (req, res) => {
  try {
    const { nombre, apellido } = req.body;
    if (!nombre || !apellido) {
      return res.status(400).json({ error: 'Nombre y apellido son obligatorios.' });
    }
    if (nombre.trim().length > 100 || apellido.trim().length > 100) {
      return res.status(400).json({ error: 'Nombre y apellido no pueden superar los 100 caracteres.' });
    }

    const usuario = await actualizarDatosUsuario(req.userId, nombre.trim(), apellido.trim());
    if (!usuario) return res.status(404).json({ error: 'Usuario no encontrado.' });

    res.json({ usuario });
  } catch (err) {
    console.error('Error en PUT /auth/me:', err);
    res.status(500).json({ error: 'Error interno al actualizar el perfil.' });
  }
});

/** PUT /api/auth/me/password — cambia la clave, pidiendo la actual como confirmación. */
router.put('/me/password', requireAuth, async (req, res) => {
  try {
    const { passwordActual, passwordNueva } = req.body;
    if (!passwordActual || !passwordNueva) {
      return res.status(400).json({ error: 'La clave actual y la nueva son obligatorias.' });
    }
    if (passwordNueva.length < 8) {
      return res.status(400).json({ error: 'La nueva clave debe tener al menos 8 caracteres.' });
    }

    const hashActual = await obtenerPasswordHash(req.userId);
    if (!hashActual) return res.status(404).json({ error: 'Usuario no encontrado.' });

    const claveOk = await bcrypt.compare(passwordActual, hashActual);
    if (!claveOk) return res.status(400).json({ error: 'La clave actual no es correcta.' });

    const nuevoHash = await bcrypt.hash(passwordNueva, SALT_ROUNDS);
    await actualizarPasswordUsuario(req.userId, nuevoHash);
    res.json({ mensaje: 'Clave actualizada correctamente.' });
  } catch (err) {
    console.error('Error en PUT /auth/me/password:', err);
    res.status(500).json({ error: 'Error interno al cambiar la clave.' });
  }
});

module.exports = router;
