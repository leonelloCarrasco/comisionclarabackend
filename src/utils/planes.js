/**
 * Fuente única de verdad para el plan de precios — mismo criterio que
 * MercadoAlerta (utils/planes.js).
 *
 * A diferencia de MercadoAlerta, acá no hay tramos Basic/Full todavía: se
 * decidió deliberadamente lanzar con un solo plan pagado hasta tener datos
 * reales de qué variable correlaciona con el valor percibido (lo más
 * probable: cantidad de vendedores activos). Agregar tramos es un cambio
 * de este archivo + la lógica de checkout, no un rediseño de datos.
 *
 * limiteVendedoresIncluidos: hasta cuántos usuarios con rol 'vendedor'
 * cubre el precio base. Sobre ese número se cobra costoVendedorAdicional
 * por vendedor/mes (hoy es un ajuste manual en la facturación — no hay
 * prorrateo automático en v1, ver README "Fuera de alcance del MVP").
 *
 * monto: precio de lanzamiento vigente HOY. El precio que efectivamente
 * paga cada empresa queda "congelado" en empresas.monto_mensual al momento
 * de contratar — si el precio de lista sube después, no afecta a empresas
 * que ya contrataron (mismo mecanismo que MercadoAlerta).
 */
const PLANES = {
  trial: {
    nombreDisplay: 'Trial',
    descripcion: '14 días gratis para probar antes de decidir.',
    requierePago: false,
    monto: null,
    diasTrial: 14,
    limiteVendedoresIncluidos: 10,
  },
  pagado: {
    nombreDisplay: 'ComisionClara',
    descripcion: 'Hasta 10 vendedores incluidos.',
    requierePago: true,
    monto: 34990, // precio de lanzamiento, IVA incluido
    limiteVendedoresIncluidos: 10,
    costoVendedorAdicional: 2500, // por vendedor/mes sobre el límite incluido
  },
};

function obtenerPlan(nombrePlan) {
  if (typeof nombrePlan !== 'string' || !Object.hasOwn(PLANES, nombrePlan)) {
    return null;
  }
  return PLANES[nombrePlan];
}

module.exports = { PLANES, obtenerPlan };
