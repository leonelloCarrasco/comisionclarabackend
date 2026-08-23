/**
 * STUB — integración con Bsale (ver análisis técnico: priorizada por ser
 * el sistema de facturación más común entre el cliente objetivo de
 * ComisionClara — PyMEs de 5-30 personas, retail/servicios).
 *
 * Lo que falta para que esto sea real:
 *   1. Flujo de conexión: el admin pega su token de API de Bsale (Config >
 *      Integraciones en Bsale) y se guarda en integraciones_bsale.access_token.
 *   2. `sincronizarVentas` debe llamar al endpoint de documentos/ventas de
 *      Bsale (GET /v1/documents.json, paginado), mapear cada documento a
 *      {fecha, monto, cliente, vendedorEmail, codigoExterno: id_documento_bsale}
 *      y pasarlo a ventas.queries#insertarVentasEnLote con origen: 'bsale'
 *      (el índice único en la tabla ventas evita duplicar si se corre de nuevo).
 *   3. Mapeo de vendedor: Bsale identifica al vendedor por su propio ID
 *      interno, no por email — hay que guardar ese mapeo (tabla nueva
 *      vendedores_bsale_map: user_id <-> id_vendedor_bsale) la primera vez
 *      que el admin lo configura.
 *   4. Correr `sincronizarVentas` en un cron (node-cron, mismo patrón que
 *      MercadoAlerta en src/jobs/) cada cierto tiempo, no solo a demanda.
 *
 * Hasta que esto se conecte, la carga vía CSV (csv-import.service.js) es
 * la única vía de ingesta de ventas — cubre el 100% del MVP sin bloquear
 * el lanzamiento por esta integración.
 */

async function sincronizarVentas(empresaId) {
  console.log(`[bsale.service] (stub) Se pidió sincronizar ventas de Bsale para empresa ${empresaId} — integración pendiente de conectar.`);
  return { sincronizado: false, motivo: 'integración con Bsale no conectada todavía (stub)', ventasNuevas: 0 };
}

module.exports = { sincronizarVentas };
