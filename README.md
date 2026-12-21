# tienda-prototipo

Tienda en línea con dos secciones: **accesorios** (moños, diademas, pasadores, lentes, joyería) y **juguetes didácticos** para niñxs.

- Tienda: https://damianrn.github.io/tienda-prototipo/
- Panel de admin: https://damianrn.github.io/tienda-prototipo/admin.html

## Qué hay en el repositorio

| Archivo / carpeta | Qué es |
|---|---|
| `index.html` | La tienda. Lee los productos de la API. |
| `admin.html` | Panel para agregar, editar, ocultar y borrar productos (con foto, precio y existencias). |
| `config.js` | La dirección de la API (`window.API_URL`). |
| `server/` | La API en Node.js + Express + MongoDB. |
| `render.yaml` | Configuración para publicar la API en Render. |

## Etapa 1: poner la API en línea

### 1. Base de datos en MongoDB Atlas (gratis)

1. Crea una cuenta en https://www.mongodb.com/cloud/atlas/register
2. Crea un clúster **M0 (Free)**.
3. En **Database Access** crea un usuario con contraseña (guárdala).
4. En **Network Access** agrega `0.0.0.0/0` (Render no tiene una IP fija en el plan gratis).
5. En **Connect › Drivers** copia la cadena de conexión. Se ve así:
   `mongodb+srv://USUARIO:CONTRASEÑA@cluster0.xxxxx.mongodb.net/tienda?retryWrites=true&w=majority`
   (cambia `<password>` por tu contraseña y agrega `/tienda` antes del `?`).

### 2. API en Render (gratis)

1. Entra a https://render.com con tu cuenta de GitHub.
2. **New › Blueprint** y elige este repositorio. Render lee `render.yaml`.
3. Te pedirá dos valores:
   - `MONGODB_URI`: la cadena de conexión del paso anterior.
   - `ADMIN_PASSWORD`: la contraseña que usarás para entrar al panel de admin (que sea larga).
4. Espera a que diga **Live** y copia la dirección del servicio, por ejemplo `https://tienda-api.onrender.com`.

### 3. Conectar la tienda

Pon esa dirección en `config.js`:

```js
window.API_URL = 'https://tienda-api.onrender.com';
```

En el plan gratis de Render el servidor se duerme tras 15 minutos sin visitas; la primera visita después tarda hasta un minuto en despertar.

## API

| Método | Ruta | Acceso |
|---|---|---|
| GET | `/api/salud` | público |
| GET | `/api/productos?categoria=accesorios\|juguetes` | público (solo productos visibles) |
| POST | `/api/admin/login` | contraseña de admin |
| GET / POST | `/api/admin/productos` | admin |
| PUT / DELETE | `/api/admin/productos/:id` | admin |
| POST | `/api/admin/ejemplos` | admin (carga 12 productos de ejemplo ocultos, solo si no hay ninguno) |

## Próximas etapas

2. Carrito y pedidos · 3. Pagos con Mercado Pago y correo de confirmación · 4. Cuentas de clientes, inventario y Redis.
