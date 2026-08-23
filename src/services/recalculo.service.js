const { calcularComisionesPeriodo } = require('./comisiones.service');
const { listarVentasVendedorEnPeriodo } = require('../db/ventas.queries');
const { reemplazarComisionesDelPeriodo } = require('../db/comisiones.queries');
const { buscarPlanActivoDeEmpresa } = require('../db/planes-comision.queries');
const { estaPeriodoCerrado } = require('../db/periodos.queries');

/**
 * Recalcula TODAS las comisiones de un vendedor en un período, desde cero.
 * Se llama después de cualquier cambio que afecte el orden o el conjunto de
 * ventas del período (importar CSV, asignar una venta sin dueño) — no se
 * intenta hacer un cálculo incremental porque, al ser tramos marginales
 * (ver comisiones.service.js), una venta nueva puede correr el punto de
 * corte de todas las ventas que vinieron después.
 *
 * No hace nada (y avisa) si el período ya está cerrado — eso es lo que
 * hace que "cerrar el mes" sea una garantía real y no solo un botón visual.
 */
async function recalcularComisionesVendedor(empresaId, vendedorId, periodo) {
  if (await estaPeriodoCerrado(empresaId, periodo)) {
    return { recalculado: false, motivo: 'periodo_cerrado' };
  }

  const plan = await buscarPlanActivoDeEmpresa(empresaId);
  if (!plan) {
    return { recalculado: false, motivo: 'sin_plan_de_comision_activo' };
  }

  const ventas = await listarVentasVendedorEnPeriodo(vendedorId, periodo);
  const resultados = calcularComisionesPeriodo({
    ventas: ventas.map((v) => ({ id: v.id, monto: Number(v.monto) })),
    metaMensual: Number(plan.meta_mensual),
    tramos: plan.tramos,
  });

  await reemplazarComisionesDelPeriodo(vendedorId, periodo, resultados, plan.id);

  return { recalculado: true, ventasProcesadas: resultados.length };
}

module.exports = { recalcularComisionesVendedor };
