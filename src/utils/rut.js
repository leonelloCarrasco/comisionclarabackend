/**
 * Utilidades para validar (dígito verificador, módulo 11) y normalizar RUTs
 * chilenos. Reutilizado tal cual de MercadoAlerta — es lógica genérica de
 * RUT, sin dependencia de Mercado Público (acá no hay validación contra
 * ChileCompra, a diferencia de MercadoAlerta).
 */

function limpiarRut(rutCrudo) {
  return String(rutCrudo || '').replace(/[.\s]/g, '').toUpperCase();
}

function calcularDigitoVerificador(cuerpo) {
  let suma = 0;
  let multiplicador = 2;

  for (let i = cuerpo.length - 1; i >= 0; i--) {
    suma += Number(cuerpo[i]) * multiplicador;
    multiplicador = multiplicador === 7 ? 2 : multiplicador + 1;
  }

  const resto = 11 - (suma % 11);
  if (resto === 11) return '0';
  if (resto === 10) return 'K';
  return String(resto);
}

function validarRut(rutCrudo) {
  const limpio = limpiarRut(rutCrudo);
  const match = limpio.match(/^(\d{7,8})-?([\dK])$/);
  if (!match) return false;

  const [, cuerpo, dv] = match;
  return calcularDigitoVerificador(cuerpo) === dv;
}

function normalizarRut(rutCrudo) {
  const limpio = limpiarRut(rutCrudo);
  const match = limpio.match(/^(\d{7,8})-?([\dK])$/);
  if (!match) return limpio;
  const [, cuerpo, dv] = match;
  return `${cuerpo}-${dv}`;
}

module.exports = { validarRut, normalizarRut };
