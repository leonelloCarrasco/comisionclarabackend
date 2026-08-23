/**
 * STUB — v1 no trae proveedor de email conectado todavía. Cada función
 * arma el contenido y hoy solo lo deja en consola; conectar un proveedor
 * real (Resend, SendGrid, el mismo que uses en MercadoAlerta) es reemplazar
 * el cuerpo de `enviar()` sin tocar los llamadores.
 */
const FRONTEND_URL = process.env.FRONTEND_URL || 'https://comisionclara.cl';

async function enviar({ to, subject, html }) {
  // TODO: conectar proveedor real de email.
  console.log(`[email.service] (stub) Enviaría a ${to} — asunto: "${subject}"`);
  console.log(html);
  return { enviado: false, motivo: 'proveedor de email no conectado (stub)' };
}

async function enviarInvitacionVendedor({ email, nombreEmpresa, nombreInvitador, token }) {
  const link = `${FRONTEND_URL}/aceptar-invitacion.html?token=${token}`;
  return enviar({
    to: email,
    subject: `${nombreInvitador} te invitó a ComisionClara`,
    html: `
      <p>Te invitaron a unirte al equipo de ventas de <b>${nombreEmpresa}</b> en ComisionClara.</p>
      <p>Ahí vas a poder ver tu avance de meta y tu comisión acumulada en tiempo real.</p>
      <p><a href="${link}">Aceptar invitación</a></p>
      <p style="color:#71695A;font-size:12px;">Este link vence en 7 días.</p>
    `,
  });
}

async function enviarRecuperacionClave({ email, token }) {
  const link = `${FRONTEND_URL}/reset-password.html?token=${token}`;
  return enviar({
    to: email,
    subject: 'Recupera tu clave de ComisionClara',
    html: `<p>Para elegir una nueva clave, entra a este link (vence en 1 hora):</p><p><a href="${link}">${link}</a></p>`,
  });
}

async function enviarAvisoTramoAlcanzado({ email, nombreVendedor, porcentajeMeta, porcentajeComision }) {
  return enviar({
    to: email,
    subject: `Subiste de tramo — vas ${porcentajeMeta}% de tu meta`,
    html: `<p>Hola ${nombreVendedor}, con tus últimas ventas ya vas en ${porcentajeMeta}% de tu meta del mes. Desde ahora tu comisión sube a ${porcentajeComision}%.</p>`,
  });
}

async function enviarAvisoCierreListo({ email, nombreEmpresa, periodo }) {
  return enviar({
    to: email,
    subject: `El cierre de ${periodo} está listo para revisar`,
    html: `<p>Las comisiones de ${nombreEmpresa} para el período ${periodo} ya están calculadas y listas para que cierres el mes.</p>`,
  });
}

module.exports = {
  enviarInvitacionVendedor,
  enviarRecuperacionClave,
  enviarAvisoTramoAlcanzado,
  enviarAvisoCierreListo,
};
