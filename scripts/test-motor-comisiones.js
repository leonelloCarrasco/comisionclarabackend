/**
 * Verifica el motor de cálculo de comisiones con casos concretos, incluido
 * el caso más delicado (una venta que cruza más de un tramo). Correr con:
 *   npm run test:motor-comisiones
 *
 * No usa un framework de testing a propósito — mismo criterio que los
 * scripts sueltos de MercadoAlerta (scripts/test-email-*.js, etc.).
 */
const { calcularComisionesPeriodo, resumirEstadoVendedor } = require('../src/services/comisiones.service');

let fallas = 0;

function verificar(nombre, condicion) {
  if (condicion) {
    console.log(`  ✓ ${nombre}`);
  } else {
    console.error(`  ✗ ${nombre}`);
    fallas++;
  }
}

const TRAMOS = [
  { id: 1, orden: 1, desde_pct: 0, hasta_pct: 80, porcentaje_comision: 2 },
  { id: 2, orden: 2, desde_pct: 80, hasta_pct: 100, porcentaje_comision: 3 },
  { id: 3, orden: 3, desde_pct: 100, hasta_pct: null, porcentaje_comision: 5 },
];
const META = 8_000_000;

console.log('\nCaso 1 — una venta que NO cruza tramos (queda toda en el primer tramo)');
{
  const resultado = calcularComisionesPeriodo({
    ventas: [{ id: 1, monto: 1_000_000 }],
    metaMensual: META,
    tramos: TRAMOS,
  });
  verificar('comisión = 1.000.000 * 2% = 20.000', resultado[0].montoComision === 20000);
  verificar('un solo tramo en el detalle', resultado[0].detalle.length === 1);
}

console.log('\nCaso 2 — el ejemplo del comentario: venta que cruza los 3 tramos');
{
  const resultado = calcularComisionesPeriodo({
    ventas: [{ id: 1, monto: 3_000_000 }],
    metaMensual: META,
    tramos: TRAMOS,
    acumuladoInicial: 6_000_000, // 75% de la meta ya vendido antes de esta venta
  });
  const { detalle, montoComision } = resultado[0];
  verificar('cruza exactamente 3 tramos', detalle.length === 3);
  verificar('tramo 1: 400.000 al 2%', detalle[0].montoEnTramo === 400000 && detalle[0].comisionEnTramo === 8000);
  verificar('tramo 2: 1.600.000 al 3%', detalle[1].montoEnTramo === 1600000 && detalle[1].comisionEnTramo === 48000);
  verificar('tramo 3: 1.000.000 al 5%', detalle[2].montoEnTramo === 1000000 && detalle[2].comisionEnTramo === 50000);
  verificar('comisión total = 8.000 + 48.000 + 50.000 = 106.000', montoComision === 106000);
}

console.log('\nCaso 3 — varias ventas en el período, el acumulado se arrastra entre una y otra');
{
  const resultado = calcularComisionesPeriodo({
    ventas: [
      { id: 1, monto: 5_000_000 }, // 0 -> 5.0M, todo en tramo 1 (2%)
      { id: 2, monto: 4_000_000 }, // 5.0M -> 9.0M, cruza tramo 1->2->3
    ],
    metaMensual: META,
    tramos: TRAMOS,
  });
  verificar('primera venta: 5.000.000 * 2% = 100.000', resultado[0].montoComision === 100000);
  verificar('acumulado se arrastra: acumuladoAntes de la 2da venta = 5.000.000', resultado[1].acumuladoAntes === 5000000);
  verificar('segunda venta cruza 3 tramos', resultado[1].detalle.length === 3);
}

console.log('\nCaso 4 — resumen de estado del vendedor para el panel');
{
  const resumen = resumirEstadoVendedor({
    totalVentas: 11_200_000,
    metaMensual: META,
    tramos: TRAMOS,
    comisionTotal: 412300,
  });
  verificar('pctMeta = 140', resumen.pctMeta === 140);
  verificar('ya está en el tramo más alto (sin siguiente tramo)', resumen.siguienteTramo === null);
  verificar('porcentaje del tramo actual = 5%', resumen.porcentajeTramoActual === 5);
}

console.log('\nCaso 5 — resumen de estado bajo la meta, con próximo tramo pendiente');
{
  const resumen = resumirEstadoVendedor({
    totalVentas: 6_000_000, // 75% de meta
    metaMensual: META,
    tramos: TRAMOS,
    comisionTotal: 120000,
  });
  verificar('está en tramo 1 (2%)', resumen.porcentajeTramoActual === 2);
  verificar('le faltan 400.000 para el tramo 2', resumen.siguienteTramo?.faltante === 400000);
}

console.log(`\n${fallas === 0 ? '✅ Todos los casos pasaron' : `❌ ${fallas} caso(s) fallaron`}\n`);
process.exit(fallas === 0 ? 0 : 1);
