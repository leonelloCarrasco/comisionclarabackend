/**
 * STUB — sigue el mismo patrón que mercadopago.service.js de MercadoAlerta
 * (suscripción con cargo automático mensual). No se reimplementa acá la
 * integración completa porque las credenciales (MERCADOPAGO_ACCESS_TOKEN)
 * y el manejo de webhooks son específicos de la cuenta comercial — cuando
 * se conecte, esta función pasa a llamar la API real de MercadoPago igual
 * que en MercadoAlerta (services/mercadopago.service.js allá tiene la
 * referencia completa de firma de webhook, etc.).
 */

async function crearSuscripcion({ empresaId, email, monto, planNombre }) {
  console.log(`[mercadopago.service] (stub) Crearía suscripción de $${monto}/mes para empresa ${empresaId} (${email}) — plan "${planNombre}"`);
  return {
    creada: false,
    motivo: 'integración con MercadoPago no conectada todavía (stub)',
    init_point: null,
  };
}

module.exports = { crearSuscripcion };
