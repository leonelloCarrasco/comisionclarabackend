const express = require('express');
const multer = require('multer');

const { parsearCsvVentas } = require('../services/csv-import.service');
const { recalcularComisionesVendedor } = require('../services/recalculo.service');
const { insertarVentasEnLote, listarVentasSinAsignar, asignarVendedorAVenta } = require('../db/ventas.queries');
const { estaPeriodoCerrado } = require('../db/periodos.queries');
const pool = require('../db/pool');
const { requireAuth } = require('../middleware/auth.middleware');
const { requireEmpresaActiva } = require('../middleware/requireEmpresaActiva.middleware');
const { requireAdmin } = require('../middleware/requireAdmin.middleware');

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

/**
 * Busca el id de un vendedor de la empresa por email — usado para mapear
 * la columna vendedor_email del CSV a un vendedor real. Case-insensitive.
 */
async function buscarVendedorIdPorEmail(empresaId, email) {
  if (!email) return null;
  const { rows } = await pool.query(
    `SELECT id FROM users WHERE empresa_id = $1 AND rol = 'vendedor' AND email = $2 AND estado = 'activo'`,
    [empresaId, email.toLowerCase()]
  );
  return rows[0]?.id ?? null;
}

/**
 * POST /api/ventas/importar-csv — sube un archivo CSV con la plantilla
 * definida en csv-import.service.js. Ventas cuyo período ya esté cerrado
 * se rechazan una por una (no se aborta el lote completo por eso).
 */
router.post('/importar-csv', requireAuth, requireEmpresaActiva, requireAdmin, upload.single('archivo'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Falta el archivo CSV.' });
    }

    const { filasValidas, errores } = parsearCsvVentas(req.file.buffer);
    const empresaId = req.usuarioActual.empresa_id;

    const ventasParaInsertar = [];
    const rechazadasPorCierre = [];

    for (const fila of filasValidas) {
      const periodo = fila.fecha.slice(0, 7);
      if (await estaPeriodoCerrado(empresaId, periodo)) {
        rechazadasPorCierre.push({ fila, motivo: `el período ${periodo} ya está cerrado` });
        continue;
      }
      const vendedorId = await buscarVendedorIdPorEmail(empresaId, fila.vendedorEmail);
      ventasParaInsertar.push({
        empresaId,
        vendedorId,
        fecha: fila.fecha,
        monto: fila.monto,
        cliente: fila.cliente,
        origen: 'csv',
        codigoExterno: null,
      });
    }

    const insertadas = await insertarVentasEnLote(ventasParaInsertar);

    // Recalcula comisiones de cada vendedor afectado, uno por uno.
    const vendedoresAfectados = [...new Set(insertadas.map((v) => v.vendedor_id).filter(Boolean))];
    const periodosAfectados = [...new Set(insertadas.map((v) => v.periodo))];
    for (const vendedorId of vendedoresAfectados) {
      for (const periodo of periodosAfectados) {
        await recalcularComisionesVendedor(empresaId, vendedorId, periodo);
      }
    }

    res.status(201).json({
      ventasImportadas: insertadas.length,
      sinAsignar: insertadas.filter((v) => !v.vendedor_id).length,
      erroresDeFormato: errores,
      rechazadasPorPeriodoCerrado: rechazadasPorCierre,
    });
  } catch (err) {
    console.error('Error en POST /ventas/importar-csv:', err);
    res.status(500).json({ error: 'Error interno al importar el CSV.' });
  }
});

router.get('/sin-asignar', requireAuth, requireEmpresaActiva, requireAdmin, async (req, res) => {
  try {
    const periodo = req.query.periodo || new Date().toISOString().slice(0, 7);
    const ventas = await listarVentasSinAsignar(req.usuarioActual.empresa_id, periodo);
    res.json(ventas);
  } catch (err) {
    console.error('Error en GET /ventas/sin-asignar:', err);
    res.status(500).json({ error: 'Error interno.' });
  }
});

router.patch('/:id/asignar-vendedor', requireAuth, requireEmpresaActiva, requireAdmin, async (req, res) => {
  try {
    const { vendedorId } = req.body;
    if (!vendedorId) return res.status(400).json({ error: 'Falta vendedorId.' });

    const empresaId = req.usuarioActual.empresa_id;
    const venta = await asignarVendedorAVenta(Number(req.params.id), empresaId, vendedorId);
    if (!venta) return res.status(404).json({ error: 'Venta no encontrada.' });

    const resultado = await recalcularComisionesVendedor(empresaId, vendedorId, venta.periodo);
    res.json({ venta, recalculo: resultado });
  } catch (err) {
    console.error('Error en PATCH /ventas/:id/asignar-vendedor:', err);
    res.status(500).json({ error: 'Error interno.' });
  }
});

module.exports = router;
