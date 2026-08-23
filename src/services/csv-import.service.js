const { parse } = require('csv-parse/sync');

/**
 * Formato esperado de la plantilla CSV (columnas exactas, en español, para
 * que el gerente que la llena a mano no tenga que pensar en inglés):
 *
 *   fecha,monto,cliente,vendedor_email
 *   2026-09-03,680000,Ferretería Lo Prado,camila@empresa.cl
 *
 * - fecha: YYYY-MM-DD
 * - monto: número sin puntos de miles ni símbolo $
 * - cliente: opcional
 * - vendedor_email: opcional — si no calza con ningún vendedor de la
 *   empresa, la venta queda sin asignar (vendedor_id NULL) y aparece en el
 *   panel del gerente como "por revisar" (ver análisis funcional).
 *
 * @param {Buffer} buffer - contenido crudo del archivo subido (multer)
 * @returns {{filasValidas: Array, errores: Array<{fila:number, motivo:string}>}}
 */
function parsearCsvVentas(buffer) {
  const registros = parse(buffer, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
  });

  const filasValidas = [];
  const errores = [];

  registros.forEach((fila, index) => {
    const numeroFila = index + 2; // +1 por índice base 0, +1 por la fila de encabezado
    const fecha = fila.fecha?.trim();
    const montoTexto = fila.monto?.trim();
    const monto = Number(montoTexto);

    if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      errores.push({ fila: numeroFila, motivo: `fecha inválida: "${fila.fecha}" (debe ser YYYY-MM-DD)` });
      return;
    }
    if (!montoTexto || Number.isNaN(monto) || monto < 0) {
      errores.push({ fila: numeroFila, motivo: `monto inválido: "${fila.monto}"` });
      return;
    }

    filasValidas.push({
      fecha,
      monto,
      cliente: fila.cliente?.trim() || null,
      vendedorEmail: fila.vendedor_email?.trim().toLowerCase() || null,
    });
  });

  return { filasValidas, errores };
}

module.exports = { parsearCsvVentas };
