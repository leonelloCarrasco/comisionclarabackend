# comisionclara-backend

Backend de ComisionClara — gestión de comisiones y metas de venta para PyMEs
chilenas. Mismo stack y convenciones que `mercadoalertabackend` (Node +
Express 5, PostgreSQL con `pg` sin ORM, JWT + bcrypt, carpetas
`routes/ · services/ · db/ · middleware/`).

## Diferencia clave respecto a MercadoAlerta

MercadoAlerta usa el modelo "1 usuario = 1 empresa". **Acá una empresa tiene
varios usuarios**: un admin (se registra y paga) y N vendedores (entran solo
por invitación del admin, nunca se auto-registran, nunca pagan). Ver
`src/db/schema.sql` para el detalle de `users.rol`.

## Setup

```bash
npm install
cp .env.example .env   # completar DATABASE_URL y JWT_SECRET como mínimo
node scripts/aplicar-schema.js   # crea todas las tablas en una BD nueva y vacía
npm run test:motor-comisiones    # verifica el motor de cálculo antes de levantar el server
npm run dev
```

## Estructura

- `src/services/comisiones.service.js` — el motor de cálculo. Funciones
  puras, sin DB, deliberadamente aislado porque es la pieza más delicada
  del producto (ver `scripts/test-motor-comisiones.js`). Maneja el caso de
  una venta que cruza más de un tramo de la escalera de comisión.
- `src/services/recalculo.service.js` — conecta el motor puro con la base
  de datos. Se llama después de cualquier cambio que afecte el cálculo
  (importar ventas, asignar un vendedor a una venta sin dueño).
- `src/db/schema.sql` — fuente única de verdad del esquema. No hay
  migraciones incrementales todavía porque es un proyecto nuevo; el día que
  se necesite alterar el schema en producción, ahí recién se arma
  `migrations/002_...sql` seguido del patrón numerado de MercadoAlerta.

## Qué quedó como stub (a propósito, para no bloquear el lanzamiento)

- **`src/services/email.service.js`** — arma el contenido pero solo loguea
  a consola. Conectar un proveedor real (mismo que uses en MercadoAlerta)
  es reemplazar el cuerpo de `enviar()`.
- **`src/services/bsale.service.js`** — la integración prioritaria (ver
  análisis técnico), pero no conectada todavía. La carga de ventas por CSV
  (`src/services/csv-import.service.js`) cubre el 100% del MVP mientras
  tanto — ver comentarios en el archivo para lo que falta.
- **`src/services/mercadopago.service.js`** — mismo criterio: hoy el
  registro funciona en trial (14 días) sin necesitar cobro real.

## Fuera de alcance del MVP (deliberado — ver definición de alcance)

- Múltiples planes de comisión simultáneos (por producto, por categoría de
  cliente).
- Versionado de reglas con vigencia retroactiva — al editar un plan, las
  comisiones ya calculadas NO se recalculan con las reglas nuevas.
- Ajustes manuales post-cierre con registro de auditoría — hoy un período
  cerrado queda fijo, sin flujo de corrección dentro del sistema.
- WhatsApp/Telegram como canal de notificación (solo hay email, y como stub).
- Cobro automático prorrateado por vendedor adicional sobre el límite del
  plan — hoy es un aviso en la API (`avisoLimite` en
  `POST /api/invitaciones`), el ajuste de cobro es manual.

## Precios

Ver `src/utils/planes.js` — un solo plan pagado ($34.990/mes, hasta 10
vendedores incluidos) más trial de 14 días, sin tramos Basic/Full todavía
(decisión deliberada: esperar datos reales de uso antes de segmentar).
