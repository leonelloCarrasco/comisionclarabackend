-- ComisionClara — schema inicial (v1 / MVP)
--
-- Diferencia deliberada respecto al modelo de MercadoAlerta: acá una empresa
-- tiene VARIOS usuarios (un admin/gerente + N vendedores), no 1 usuario = 1
-- empresa. El admin es quien se registra y paga; los vendedores entran vía
-- invitación (ver invitaciones_vendedor) y nunca pagan ni administran nada.

CREATE TABLE empresas (
  id SERIAL PRIMARY KEY,
  rut VARCHAR(20) UNIQUE NOT NULL,
  nombre_empresa VARCHAR(255) NOT NULL,
  plan VARCHAR(50) NOT NULL DEFAULT 'trial',
  -- Precio que efectivamente paga ESTA empresa, congelado al momento de
  -- contratar (ver utils/planes.js) — si el precio de lista sube después,
  -- no afecta a empresas que ya contrataron. NULL mientras está en trial.
  monto_mensual NUMERIC,
  fecha_expiracion_trial TIMESTAMP,
  estado_pago VARCHAR(20) NOT NULL DEFAULT 'activo', -- activo | pendiente
  mercadopago_subscription_id VARCHAR(100),
  suscripcion_cancelada_en TIMESTAMP,
  acceso_hasta TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  nombre VARCHAR(100),
  apellido VARCHAR(100),
  empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  -- 'admin': se registró y paga, configura planes de comisión, invita
  -- vendedores, cierra el mes. 'vendedor': solo ve su propio avance.
  rol VARCHAR(20) NOT NULL DEFAULT 'vendedor' CHECK (rol IN ('admin', 'vendedor')),
  estado VARCHAR(30) NOT NULL DEFAULT 'activo', -- activo | deshabilitado
  acepta_terminos BOOLEAN NOT NULL DEFAULT false,
  acepta_terminos_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_users_empresa_id ON users (empresa_id);

-- Un vendedor entra a la app solo a través de una invitación que le manda el
-- admin — nunca hay auto-registro de vendedor. El token va hasheado en la
-- misma línea que password_reset_tokens de MercadoAlerta (nunca se guarda
-- el token plano en la base).
CREATE TABLE invitaciones_vendedor (
  id SERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  email VARCHAR(255) NOT NULL,
  nombre VARCHAR(100),
  token_hash VARCHAR(64) UNIQUE NOT NULL,
  invitado_por INTEGER REFERENCES users(id) ON DELETE SET NULL,
  estado VARCHAR(20) NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'aceptada', 'revocada', 'expirada')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_invitaciones_empresa_id ON invitaciones_vendedor (empresa_id);

CREATE TABLE password_reset_tokens (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  tipo VARCHAR(30) NOT NULL DEFAULT 'reset_password',
  token_hash VARCHAR(64) UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW()
);

-- MVP: un solo plan de comisión activo por empresa a la vez, compartido por
-- todos sus vendedores (ver análisis funcional — múltiples planes
-- simultáneos queda para v2). Al "editar" un plan no se versiona: los
-- cálculos ya guardados en comisiones_calculadas NO se recalculan
-- retroactivamente, solo las ventas nuevas usan los tramos actualizados.
CREATE TABLE planes_comision (
  id SERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  nombre VARCHAR(150) NOT NULL,
  meta_mensual NUMERIC NOT NULL CHECK (meta_mensual > 0),
  descuenta_devoluciones BOOLEAN NOT NULL DEFAULT true,
  activo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_planes_comision_empresa_id ON planes_comision (empresa_id);

-- Un plan activo por empresa, a la vez (aplicado vía índice parcial en vez
-- de trigger porque es una regla simple de unicidad condicional).
CREATE UNIQUE INDEX idx_un_plan_activo_por_empresa
  ON planes_comision (empresa_id) WHERE activo = true;

-- Tramos de la escalera de comisión. desde_pct/hasta_pct son % de la meta
-- mensual (ej. 0-80, 80-100, 100-null). hasta_pct NULL = sin techo (el
-- tramo más alto). Ver src/services/comisiones.service.js para cómo se
-- usan: una misma venta puede "cruzar" de un tramo a otro y se prorratea.
CREATE TABLE tramos_comision (
  id SERIAL PRIMARY KEY,
  plan_comision_id INTEGER NOT NULL REFERENCES planes_comision(id) ON DELETE CASCADE,
  orden INTEGER NOT NULL,
  desde_pct NUMERIC NOT NULL,
  hasta_pct NUMERIC, -- NULL = sin techo
  porcentaje_comision NUMERIC NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE (plan_comision_id, orden)
);

-- Registro de ventas, cargadas manualmente por CSV o traídas desde Bsale.
-- vendedor_id puede quedar NULL (venta sin asignar) — se muestra como
-- alerta en el panel del gerente hasta que se asigna a mano.
CREATE TABLE ventas (
  id SERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  vendedor_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  fecha DATE NOT NULL,
  monto NUMERIC NOT NULL CHECK (monto >= 0),
  cliente VARCHAR(255),
  origen VARCHAR(20) NOT NULL DEFAULT 'csv' CHECK (origen IN ('csv', 'bsale')),
  -- id de la venta en el sistema de origen (ej. Bsale) — permite no
  -- reimportar la misma venta dos veces. Para CSV normalmente queda NULL.
  codigo_externo VARCHAR(150),
  -- Derivado de `fecha` en formato 'YYYY-MM', denormalizado a propósito:
  -- casi toda consulta de comisiones filtra por período, y así se evita
  -- repetir date_trunc en cada query.
  periodo VARCHAR(7) NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_ventas_empresa_periodo ON ventas (empresa_id, periodo);
CREATE INDEX idx_ventas_vendedor_periodo ON ventas (vendedor_id, periodo);

-- Evita reimportar la misma venta de Bsale dos veces. Postgres permite
-- múltiples NULL en una columna UNIQUE, así que esto no molesta a las
-- ventas cargadas por CSV (que normalmente no traen codigo_externo).
CREATE UNIQUE INDEX idx_ventas_origen_codigo_externo
  ON ventas (empresa_id, origen, codigo_externo) WHERE codigo_externo IS NOT NULL;

-- Resultado del motor de cálculo para cada venta. Queda trazable a qué
-- tramo(s) se aplicaron — clave para poder explicarle al vendedor "por qué
-- te pagaron esto" sin que sea una caja negra. Una venta puede cruzar más
-- de un tramo (ver comisiones.service.js), por eso el detalle vive aparte
-- en comisiones_calculadas_detalle y esta tabla guarda el total por venta.
CREATE TABLE comisiones_calculadas (
  id SERIAL PRIMARY KEY,
  venta_id INTEGER NOT NULL UNIQUE REFERENCES ventas(id) ON DELETE CASCADE,
  vendedor_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_comision_id INTEGER NOT NULL REFERENCES planes_comision(id),
  monto_comision NUMERIC NOT NULL,
  periodo VARCHAR(7) NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

CREATE INDEX idx_comisiones_vendedor_periodo ON comisiones_calculadas (vendedor_id, periodo);

-- Detalle de en qué tramo(s) cayó cada venta y cuánto se pagó en cada uno
-- (una venta grande puede cruzar de un tramo a otro).
CREATE TABLE comisiones_calculadas_detalle (
  id SERIAL PRIMARY KEY,
  comision_calculada_id INTEGER NOT NULL REFERENCES comisiones_calculadas(id) ON DELETE CASCADE,
  tramo_id INTEGER NOT NULL REFERENCES tramos_comision(id),
  monto_en_tramo NUMERIC NOT NULL,
  porcentaje_aplicado NUMERIC NOT NULL,
  comision_en_tramo NUMERIC NOT NULL
);

-- Snapshot congelado de cada mes cerrado. Una vez cerrado un período, las
-- rutas de ventas/comisiones rechazan nuevas cargas o ediciones para ese
-- período (ver middleware requireEmpresaActiva y periodos.routes.js).
CREATE TABLE periodos_cierre (
  id SERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  periodo VARCHAR(7) NOT NULL,
  cerrado_por INTEGER REFERENCES users(id) ON DELETE SET NULL,
  total_ventas NUMERIC NOT NULL DEFAULT 0,
  total_comision NUMERIC NOT NULL DEFAULT 0,
  cerrado_at TIMESTAMP DEFAULT NOW(),
  UNIQUE (empresa_id, periodo)
);

-- Credenciales de integración con Bsale por empresa (v1: un token de API
-- por empresa). Ver src/services/bsale.service.js — hoy es un stub, la
-- tabla ya queda lista para cuando se conecte de verdad.
CREATE TABLE integraciones_bsale (
  id SERIAL PRIMARY KEY,
  empresa_id INTEGER NOT NULL UNIQUE REFERENCES empresas(id) ON DELETE CASCADE,
  access_token VARCHAR(255),
  activo BOOLEAN NOT NULL DEFAULT false,
  ultima_sincronizacion TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW()
);
