const express = require('express');

const { crearCierre, listarCierres, estaPeriodoCerrado } = require('../db/periodos.queries');
const { resumenComisionesPorVendedor } = require('../db/comisiones.queries');
const { listarVentasSinAsignar } = require('../db/ventas.queries');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireEmpresaActiva } = require('../middleware/requireEmpresaActiva.middleware');
const { requireAdmin } = require('../middleware/requireAdmin.middleware');

const router = express.Router();

/**
 * POST /api/periodos/cerrar — congela un período: calcula los totales
 * finales y los guarda en periodos_cierre. Después de esto, ventas.routes.js
 * y recalculo.service.js rechazan cualquier cambio a ese período (ver
 * estaPeriodoCerrado). No hay "reabrir" en v1 — si hay un error post-cierre,
 * se corrige con un ajuste manual fuera del sistema (queda para v2 el flujo
 * de ajustes con auditoría, ver análisis funcional).
 */
router.post('/cerrar', requireAuth, requireEmpresaActiva, requireAdmin, async (req, res) => {
  try {
    const { periodo } = req.body;
    if (!periodo || !/^\d{4}-\d{2}$/.test(periodo)) {
      return res.status(400).json({ error: 'periodo debe tener formato YYYY-MM.' });
    }

    const empresaId = req.usuarioActual.empresa_id;

    if (await estaPeriodoCerrado(empresaId, periodo)) {
      return res.status(409).json({ error: `El período ${periodo} ya está cerrado.` });
    }

    const sinAsignar = await listarVentasSinAsignar(empresaId, periodo);
    if (sinAsignar.length > 0) {
      return res.status(409).json({
        error: `Hay ${sinAsignar.length} venta(s) sin vendedor asignado en ${periodo}. Asígnalas antes de cerrar el mes.`,
        ventasSinAsignar: sinAsignar.length,
      });
    }

    const filas = await resumenComisionesPorVendedor(empresaId, periodo);
    const totalVentas = filas.reduce((acc, f) => acc + Number(f.total_ventas), 0);
    const totalComision = filas.reduce((acc, f) => acc + Number(f.total_comision), 0);

    const cierre = await crearCierre({
      empresaId,
      periodo,
      cerradoPor: req.usuarioActual.id,
      totalVentas,
      totalComision,
    });

    res.status(201).json({ cierre, detallePorVendedor: filas });
  } catch (err) {
    console.error('Error en POST /periodos/cerrar:', err);
    res.status(500).json({ error: 'Error interno al cerrar el período.' });
  }
});

router.get('/', requireAuth, requireEmpresaActiva, requireAdmin, async (req, res) => {
  try {
    const cierres = await listarCierres(req.usuarioActual.empresa_id);
    res.json(cierres);
  } catch (err) {
    console.error('Error en GET /periodos:', err);
    res.status(500).json({ error: 'Error interno.' });
  }
});

module.exports = router;
