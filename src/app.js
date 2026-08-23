const express = require('express');
const cors = require('cors');
const pool = require('./db/pool');

const authRoutes = require('./routes/auth.routes');
const invitacionesRoutes = require('./routes/invitaciones.routes');
const planesComisionRoutes = require('./routes/planes-comision.routes');
const ventasRoutes = require('./routes/ventas.routes');
const comisionesRoutes = require('./routes/comisiones.routes');
const periodosRoutes = require('./routes/periodos.routes');

const app = express();

// Necesario detrás de un proxy/CDN en producción (Render, Railway,
// Cloudflare, nginx) — mismo motivo que en MercadoAlerta (rate limiting e
// IP real). Ajustar el número si hay más de un proxy encadenado.
app.set('trust proxy', 1);

const ORIGENES_PERMITIDOS = [
  'https://comisionclara.cl',
  'https://www.comisionclara.cl',
  'http://localhost:3000',
  'http://127.0.0.1:5500',
  'http://127.0.0.1:5501',
  'http://localhost:5500',
  'http://localhost:8000',
  'http://127.0.0.1:8000',
];

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || ORIGENES_PERMITIDOS.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('No autorizado por CORS'));
    }
  },
}));
app.use(express.json());
app.use(express.static('public'));

app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', db: 'connected', timestamp: new Date().toISOString() });
  } catch (err) {
    console.error('[health] Error de conexión a la base de datos:', err.message);
    res.status(503).json({ status: 'error', db: 'disconnected' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/invitaciones', invitacionesRoutes);
app.use('/api/planes-comision', planesComisionRoutes);
app.use('/api/ventas', ventasRoutes);
app.use('/api/comisiones', comisionesRoutes);
app.use('/api/periodos', periodosRoutes);

module.exports = app;
