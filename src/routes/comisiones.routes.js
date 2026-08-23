const express = require('express');

const { resumenComisionesPorVendedor, totalComisionVendedorEnPeriodo } = require('../db/comisiones.queries');
const { buscarPlanActivoDeEmpresa } = require('../db/planes-comision.queries');
const { ultimasVentasDeVendedor } = require('../db/ventas.queries');
const { resumirEstadoVendedor } = require('../services/comisiones.service');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireEmpresaActiva } = require('../middleware/requireEmpresaActiva.middleware');
const { requireAdmin } = require('../middleware/requireAdmin.middleware');

const router = express.Router();

function periodoActual() {
  return new Date().toISOString().slice(0, 7);
}

/** GET /api/comisiones/resumen?periodo=YYYY-MM — panel del gerente. */
router.get('/resumen', requireAuth, requireEmpresaActiva, requireAdmin, async (req, res) => {
  try {
    const periodo = req.query.periodo || periodoActual();
    const filas = await resumenComisionesPorVendedor(req.usuarioActual.empresa_id, periodo);

    const totales = filas.reduce(
      (acc, fila) => ({
        totalVentas: acc.totalVentas + Number(fila.total_ventas),
        totalComision: acc.totalComision + Number(fila.total_comision),
      }),
      { totalVentas: 0, totalComision: 0 }
    );

    res.json({ periodo, vendedores: filas, totales });
  } catch (err) {
    console.error('Error en GET /comisiones/resumen:', err);
    res.status(500).json({ error: 'Error interno.' });
  }
});

/** GET /api/comisiones/mi-avance — panel del vendedor: su propio estado del mes. */
router.get('/mi-avance', requireAuth, requireEmpresaActiva, async (req, res) => {
  try {
    const periodo = req.query.periodo || periodoActual();
    const vendedorId = req.usuarioActual.id;
    const empresaId = req.usuarioActual.empresa_id;

    const plan = await buscarPlanActivoDeEmpresa(empresaId);
    if (!plan) {
      return res.status(404).json({ error: 'Tu empresa todavía no configuró un plan de comisión.' });
    }

    const resumenFilas = await resumenComisionesPorVendedor(empresaId, periodo);
    const miFila = resumenFilas.find((f) => f.vendedor_id === vendedorId) || { total_ventas: 0, total_comision: 0 };

    const estado = resumirEstadoVendedor({
      totalVentas: Number(miFila.total_ventas),
      metaMensual: Number(plan.meta_mensual),
      tramos: plan.tramos,
      comisionTotal: Number(miFila.total_comision),
    });

    res.json({ periodo, ...estado });
  } catch (err) {
    console.error('Error en GET /comisiones/mi-avance:', err);
    res.status(500).json({ error: 'Error interno.' });
  }
});

/** GET /api/comisiones/mis-ventas — últimas ventas propias del vendedor. */
router.get('/mis-ventas', requireAuth, requireEmpresaActiva, async (req, res) => {
  try {
    const ventas = await ultimasVentasDeVendedor(req.usuarioActual.id, 15);
    res.json(ventas);
  } catch (err) {
    console.error('Error en GET /comisiones/mis-ventas:', err);
    res.status(500).json({ error: 'Error interno.' });
  }
});

module.exports = router;
