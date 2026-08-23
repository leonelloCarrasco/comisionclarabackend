/**
 * Motor de cálculo de comisiones — el módulo más delicado del producto
 * (ver conversación de diseño: "errores acá = pérdida de confianza directa
 * del cliente"). Por eso vive separado de la base de datos como funciones
 * puras: mismo input siempre da el mismo output, fácil de testear sin
 * levantar Postgres (ver scripts/test-motor-comisiones.js).
 *
 * REGLA DE NEGOCIO CENTRAL: los tramos son ESCALONADOS Y MARGINALES sobre
 * el acumulado del vendedor en el período, no sobre cada venta de forma
 * aislada. Ejemplo con meta $8.000.000 y tramos 0-80%→2%, 80-100%→3%,
 * 100%+→5%:
 *
 *   Si el vendedor lleva $6.000.000 acumulados (75% de meta) y hace una
 *   venta de $3.000.000, esa venta ÚNICA cruza tres tramos:
 *     - $400.000 (hasta completar el 80% = $6.400.000) → comisión 2%
 *     - $1.600.000 (del 80% al 100% = $6.400.000 a $8.000.000) → comisión 3%
 *     - $1.000.000 (el resto, sobre el 100%) → comisión 5%
 *
 * Por eso el cálculo NO es "clasificar la venta en un tramo", es prorratear
 * cada venta contra los tramos que cruza, en el orden cronológico en que
 * ocurrieron dentro del período.
 */

const EPSILON = 0.005; // margen para evitar ruido de punto flotante en las comparaciones

function redondear(valor) {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

/**
 * Convierte los tramos (definidos como % de la meta) a montos absolutos en
 * pesos, según la meta mensual del plan.
 *
 * @param {Array<{id:number, orden:number, desde_pct:number, hasta_pct:number|null, porcentaje_comision:number}>} tramos
 * @param {number} metaMensual
 */
function tramosAMontosAbsolutos(tramos, metaMensual) {
  return [...tramos]
    .sort((a, b) => a.orden - b.orden)
    .map((tramo) => ({
      id: tramo.id,
      desde: metaMensual * (Number(tramo.desde_pct) / 100),
      hasta: tramo.hasta_pct === null || tramo.hasta_pct === undefined
        ? Infinity
        : metaMensual * (Number(tramo.hasta_pct) / 100),
      porcentajeComision: Number(tramo.porcentaje_comision),
    }));
}

/**
 * Calcula la comisión de cada venta de un vendedor en un período, tramo por
 * tramo, de forma marginal sobre el acumulado.
 *
 * @param {Object} params
 * @param {Array<{id:number, monto:number}>} params.ventas - YA ordenadas
 *   cronológicamente (por fecha, luego por id como desempate estable). El
 *   caller es responsable del orden — este módulo no ordena por sí mismo
 *   para dejar explícito de dónde viene el criterio de orden.
 * @param {number} params.metaMensual
 * @param {Array} params.tramos
 * @param {number} [params.acumuladoInicial] - acumulado previo del
 *   vendedor en el período antes de estas ventas (0 si se calcula el
 *   período completo desde cero, que es el caso normal).
 *
 * @returns {Array<{ventaId:number, montoComision:number, detalle:Array<{tramoId:number, montoEnTramo:number, porcentaje:number, comisionEnTramo:number}>, acumuladoAntes:number, acumuladoDespues:number}>}
 */
function calcularComisionesPeriodo({ ventas, metaMensual, tramos, acumuladoInicial = 0 }) {
  if (!Array.isArray(ventas)) throw new Error('ventas debe ser un array');
  if (!Array.isArray(tramos) || tramos.length === 0) throw new Error('tramos no puede estar vacío');
  if (!(metaMensual > 0)) throw new Error('metaMensual debe ser mayor a 0');

  const tramosAbsolutos = tramosAMontosAbsolutos(tramos, metaMensual);

  let acumuladoAntes = acumuladoInicial;
  const resultados = [];

  for (const venta of ventas) {
    const montoVenta = Number(venta.monto);
    const acumuladoDespues = acumuladoAntes + montoVenta;
    const detalle = [];
    let comisionVenta = 0;

    for (const tramo of tramosAbsolutos) {
      const inicioSolape = Math.max(acumuladoAntes, tramo.desde);
      const finSolape = Math.min(acumuladoDespues, tramo.hasta);
      const montoEnTramo = finSolape - inicioSolape;

      if (montoEnTramo > EPSILON) {
        const comisionEnTramo = montoEnTramo * (tramo.porcentajeComision / 100);
        comisionVenta += comisionEnTramo;
        detalle.push({
          tramoId: tramo.id,
          montoEnTramo: redondear(montoEnTramo),
          porcentaje: tramo.porcentajeComision,
          comisionEnTramo: redondear(comisionEnTramo),
        });
      }
    }

    resultados.push({
      ventaId: venta.id,
      montoComision: redondear(comisionVenta),
      detalle,
      acumuladoAntes: redondear(acumuladoAntes),
      acumuladoDespues: redondear(acumuladoDespues),
    });

    acumuladoAntes = acumuladoDespues;
  }

  return resultados;
}

/**
 * Resume el estado de un vendedor en el período: total vendido, % de meta
 * alcanzado, comisión total, y cuánto le falta para el próximo tramo (lo
 * que alimenta el "next-tier" del panel del vendedor).
 */
function resumirEstadoVendedor({ totalVentas, metaMensual, tramos, comisionTotal }) {
  const tramosAbsolutos = tramosAMontosAbsolutos(tramos, metaMensual);
  const pctMeta = redondear((totalVentas / metaMensual) * 100);

  const tramoActual = tramosAbsolutos.find(
    (t) => totalVentas >= t.desde - EPSILON && totalVentas < t.hasta - EPSILON
  ) ?? tramosAbsolutos[tramosAbsolutos.length - 1];

  const indiceActual = tramosAbsolutos.findIndex((t) => t.id === tramoActual.id);
  const siguienteTramo = tramosAbsolutos[indiceActual + 1] ?? null;

  return {
    totalVentas: redondear(totalVentas),
    metaMensual,
    pctMeta,
    comisionTotal: redondear(comisionTotal),
    porcentajeTramoActual: tramoActual.porcentajeComision,
    siguienteTramo: siguienteTramo
      ? {
          porcentaje: siguienteTramo.porcentajeComision,
          faltante: redondear(siguienteTramo.desde - totalVentas),
        }
      : null, // ya está en el tramo más alto
  };
}

module.exports = {
  calcularComisionesPeriodo,
  resumirEstadoVendedor,
  tramosAMontosAbsolutos,
};
