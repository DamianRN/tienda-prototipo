// API de la tienda — etapa 1: catálogo de productos y panel de admin.
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const crypto = require('crypto');

const {
  MONGODB_URI,
  ADMIN_PASSWORD,
  ADMIN_SECRET,
  CORS_ORIGIN = '*',
  PORT = 3000,
} = process.env;

if (!MONGODB_URI || !ADMIN_PASSWORD || !ADMIN_SECRET) {
  console.error('Faltan variables de entorno: MONGODB_URI, ADMIN_PASSWORD y ADMIN_SECRET son obligatorias.');
  process.exit(1);
}

// ---------- Catálogo ----------
const CATEGORIAS = {
  accesorios: ['monos', 'diademas', 'pasadores', 'lentes', 'joyeria', 'otros'],
  juguetes: ['bloques', 'rompecabezas', 'letras-numeros', 'motricidad', 'otros'],
};
const MAX_IMAGEN = 600 * 1024; // ~600 KB por foto (el panel la reduce antes de subirla)

const productoSchema = new mongoose.Schema(
  {
    nombre: { type: String, required: [true, 'Ponle nombre al producto.'], trim: true, maxlength: [80, 'El nombre es muy largo.'] },
    descripcion: { type: String, trim: true, maxlength: 200, default: '' },
    precio: { type: Number, required: [true, 'Falta el precio.'], min: [0, 'El precio no puede ser negativo.'] },
    categoria: { type: String, required: [true, 'Elige la sección.'], enum: { values: Object.keys(CATEGORIAS), message: 'Sección no válida.' } },
    subcategoria: { type: String, default: 'otros' },
    edad: { type: String, trim: true, maxlength: 30, default: '' },
    stock: { type: Number, min: [0, 'Las piezas no pueden ser negativas.'], default: 0 },
    imagen: {
      type: String,
      default: '',
      validate: {
        validator: (v) => !v || ((/^data:image\/(jpeg|png|webp);base64,/.test(v) || /^https:\/\//.test(v)) && v.length <= MAX_IMAGEN),
        message: 'La imagen debe ser JPG, PNG o WebP de menos de 600 KB.',
      },
    },
    activo: { type: Boolean, default: true },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, r) {
        r.id = String(r._id);
        delete r._id;
        delete r.__v;
        return r;
      },
    },
  }
);
productoSchema.pre('validate', function (next) {
  const subs = CATEGORIAS[this.categoria];
  if (subs && !subs.includes(this.subcategoria)) this.subcategoria = 'otros';
  next();
});
const Producto = mongoose.model('Producto', productoSchema);

const CAMPOS = ['nombre', 'descripcion', 'precio', 'categoria', 'subcategoria', 'edad', 'stock', 'imagen', 'activo'];
const limpiar = (body = {}) => Object.fromEntries(CAMPOS.filter((k) => k in body).map((k) => [k, body[k]]));

// ---------- Sesión de admin (token firmado, sin dependencias) ----------
const firma = (p) => crypto.createHmac('sha256', ADMIN_SECRET).update(p).digest('base64url');
const igual = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
function crearToken() {
  const p = Buffer.from(JSON.stringify({ exp: Date.now() + 12 * 3600 * 1000 })).toString('base64url');
  return `${p}.${firma(p)}`;
}
function soloAdmin(req, res, next) {
  const t = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const [p, s] = t.split('.');
  if (!p || !s || !igual(firma(p), s)) return res.status(401).json({ error: 'Inicia sesión de nuevo.' });
  try {
    if (Date.now() > JSON.parse(Buffer.from(p, 'base64url')).exp) throw 0;
  } catch {
    return res.status(401).json({ error: 'Tu sesión expiró. Inicia sesión de nuevo.' });
  }
  next();
}

// Límite simple de intentos de login por IP
const intentos = new Map();
function limiteLogin(req, res, next) {
  const ip = req.ip;
  const ahora = Date.now();
  const r = intentos.get(ip) || { n: 0, desde: ahora };
  if (ahora - r.desde > 15 * 60 * 1000) { r.n = 0; r.desde = ahora; }
  if (r.n >= 10) return res.status(429).json({ error: 'Demasiados intentos. Espera 15 minutos.' });
  req.intento = r;
  intentos.set(ip, r);
  next();
}

// ---------- App ----------
const app = express();
app.set('trust proxy', 1);
app.use(cors({ origin: CORS_ORIGIN === '*' ? '*' : CORS_ORIGIN.split(',').map((s) => s.trim()) }));
app.use(express.json({ limit: '1mb' }));

const ok = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

app.get('/', (_req, res) => res.json({ ok: true, servicio: 'tienda-api' }));
app.get('/api/salud', (_req, res) => res.json({ ok: true, db: mongoose.connection.readyState === 1 }));
app.get('/api/categorias', (_req, res) => res.json(CATEGORIAS));

// Público: solo productos activos
app.get('/api/productos', ok(async (req, res) => {
  const filtro = { activo: true };
  if (CATEGORIAS[req.query.categoria]) filtro.categoria = req.query.categoria;
  res.json(await Producto.find(filtro).sort({ createdAt: -1 }));
}));

// Admin
app.post('/api/admin/login', limiteLogin, (req, res) => {
  if (!igual(req.body?.password || '', ADMIN_PASSWORD)) {
    req.intento.n++;
    return res.status(401).json({ error: 'Contraseña incorrecta.' });
  }
  intentos.delete(req.ip);
  res.json({ token: crearToken() });
});

app.get('/api/admin/productos', soloAdmin, ok(async (_req, res) => {
  res.json(await Producto.find().sort({ createdAt: -1 }));
}));

app.post('/api/admin/productos', soloAdmin, ok(async (req, res) => {
  res.status(201).json(await Producto.create(limpiar(req.body)));
}));

app.put('/api/admin/productos/:id', soloAdmin, ok(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'No existe ese producto.' });
  const p = await Producto.findById(req.params.id);
  if (!p) return res.status(404).json({ error: 'No existe ese producto.' });
  p.set(limpiar(req.body));
  res.json(await p.save());
}));

app.delete('/api/admin/productos/:id', soloAdmin, ok(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'No existe ese producto.' });
  const r = await Producto.findByIdAndDelete(req.params.id);
  if (!r) return res.status(404).json({ error: 'No existe ese producto.' });
  res.json({ ok: true });
}));

// Carga los 12 productos del prototipo, solo si no hay ninguno
const EJEMPLOS = [
  ['Moño de satén', 'Varios colores', 'accesorios', 'monos'],
  ['Diadema acolchada', 'Terciopelo', 'accesorios', 'diademas'],
  ['Pasadores de perla', 'Set de piezas', 'accesorios', 'pasadores'],
  ['Lentes de sol', 'Con estuche', 'accesorios', 'lentes'],
  ['Aretes de aro', 'Joyería de fantasía fina', 'accesorios', 'joyeria'],
  ['Pulsera con dijes', 'Ajustable', 'accesorios', 'joyeria'],
  ['Bloques de madera', '', 'juguetes', 'bloques', '2+ años'],
  ['Ábaco de colores', '', 'juguetes', 'letras-numeros', '3+ años'],
  ['Rompecabezas de formas', '', 'juguetes', 'rompecabezas', '2+ años'],
  ['Torre de aros apilables', '', 'juguetes', 'motricidad', '1+ año'],
  ['Pizarrón con letras magnéticas', '', 'juguetes', 'letras-numeros', '3+ años'],
  ['Ensartado de cuentas', '', 'juguetes', 'motricidad', '4+ años'],
];
app.post('/api/admin/ejemplos', soloAdmin, ok(async (_req, res) => {
  if (await Producto.countDocuments()) return res.status(409).json({ error: 'Ya hay productos; no cargué los de ejemplo.' });
  const docs = EJEMPLOS.map(([nombre, descripcion, categoria, subcategoria, edad = '']) => ({
    nombre, descripcion, categoria, subcategoria, edad, precio: 0, stock: 0, activo: false,
  }));
  res.status(201).json(await Producto.insertMany(docs));
}));

app.use((_req, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));
app.use((err, _req, res, _next) => {
  if (err.name === 'ValidationError' || err.name === 'CastError') {
    return res.status(400).json({ error: Object.values(err.errors || {}).map((e) => e.message).join(' ') || 'Datos no válidos.' });
  }
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'La foto es demasiado pesada.' });
  console.error(err);
  res.status(500).json({ error: 'Algo falló en el servidor.' });
});

mongoose
  .connect(MONGODB_URI)
  .then(() => app.listen(PORT, () => console.log(`API lista en el puerto ${PORT}`)))
  .catch((e) => {
    console.error('No se pudo conectar a MongoDB:', e.message);
    process.exit(1);
  });
