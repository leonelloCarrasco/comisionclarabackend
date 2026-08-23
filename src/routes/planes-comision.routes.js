const express = require('express');

const { crearPlanConTramos, buscarPlanActivoDeEmpresa } = require('../db/planes-comision.queries');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireEmpresaActiva } = require('../middleware/requireEmpresaActiva.middleware');
const { requireAdmin } = require('../middleware/requireAdmin.middleware');

const router = express.Router();

/**
 * Valida que los tramos formen una escalera coherente: ordenados, sin
 * huecos ni solapes, y que el último tramo no tenga techo (hastaPct null).
 * Esto es lo que evita que un error de tipeo en el formulario del admin
 * genere un plan de comisión que calcule cualquier cosa.
 */
function validarTramos(tramos) {
  if (!Array.isArray(tramos) || tramos.length === 0) {
    return 'Debes definir al menos un tramo.';
  }

  const ordenados = [...tramos].sort((a, b) => a.desdePct - b.desdePct);

  for (let i = 0; i < ordenados.length; i++) {
    const tramo = ordenados[i];
    if (typeof tramo.desdePct !== 'number' || tramo.desdePct < 0) {
      return `Tramo ${i + 1}: "desde" debe ser un número mayor o igual a 0.`;
    }
    if (typeof tramo.porcentajeComision !== 'number' || tramo.porcentajeComision < 0) {
      return `Tramo ${i + 1}: el porcentaje de comisión debe ser un número mayor o igual a 0.`;
    }
    const esUltimo = i === ordenados.length - 1;
    if (esUltimo && tramo.hastaPct !== null && tramo.hastaPct !== undefined) {
      return 'El último tramo no debe tener techo (debe cubrir "en adelante").';
    }
    if (!esUltimo) {
      if (typeof tramo.hastaPct !== 'number') {
        return `Tramo ${i + 1}: falta el "hasta" (solo el último tramo puede quedar abierto).`;
      }
      const siguiente = ordenados[i + 1];
      if (tramo.hastaPct !== siguiente.desdePct) {
        return `Hay un hueco o solape entre el tramo ${i + 1} y el ${i + 2} — el "hasta" de uno debe ser igual al "desde" del siguiente.`;
      }
    }
  }

  if (ordenados[0].desdePct !== 0) {
    return 'El primer tramo debe empezar en 0%.';
  }

  return null;
}

/**
 * POST /api/planes-comision — crea (o reemplaza) el plan de comisión
 * activo de la empresa. MVP: un solo plan activo a la vez — crear uno
 * nuevo desactiva el anterior (ver planes-comision.queries.js). Las
 * comisiones YA calculadas con el plan anterior no se recalculan.
 */
router.post('/', requireAuth, requireEmpresaActiva, requireAdmin, async (req, res) => {
  try {
    const { nombre, metaMensual, descuentaDevoluciones, tramos } = req.body;

    if (!nombre || nombre.trim().length < 2) {
      return res.status(400).json({ error: 'Falta el nombre del plan.' });
    }
    if (typeof metaMensual !== 'number' || metaMensual <= 0) {
      return res.status(400).json({ error: 'La meta mensual debe ser un número mayor a 0.' });
    }
    const errorTramos = validarTramos(tramos);
    if (errorTramos) {
      return res.status(400).json({ error: errorTramos });
    }

    const plan = await crearPlanConTramos({
      empresaId: req.usuarioActual.empresa_id,
      nombre: nombre.trim(),
      metaMensual,
      descuentaDevoluciones: descuentaDevoluciones !== false,
      tramos,
    });

    res.status(201).json(plan);
  } catch (err) {
    console.error('Error en POST /planes-comision:', err);
    res.status(500).json({ error: 'Error interno al guardar el plan de comisión.' });
  }
});

router.get('/activo', requireAuth, requireEmpresaActiva, async (req, res) => {
  try {
    const plan = await buscarPlanActivoDeEmpresa(req.usuarioActual.empresa_id);
    if (!plan) return res.status(404).json({ error: 'La empresa todavía no tiene un plan de comisión configurado.' });
    res.json(plan);
  } catch (err) {
    console.error('Error en GET /planes-comision/activo:', err);
    res.status(500).json({ error: 'Error interno.' });
  }
});

module.exports = router;
