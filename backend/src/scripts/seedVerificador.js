/**
 * Crea (o actualiza) una cuenta con rol VERIFICADOR.
 *
 * El verificador es el personal del terminal que escanea los QR de los boletos.
 * Entra con su pasaporte o cédula, como cualquier usuario.
 *
 * Uso:
 *   node src/scripts/seedVerificador.js --pasaporte VERIFICADOR01 --password <clave> \
 *        --email verificador@ejemplo.com [--nombre Verificador] [--apellido CulturalTrip] \
 *        [--telefono 0999999999] [--rutas "Quito-Ambato,Quito-Guayaquil"]
 *
 *   (o --cedula <cédula ecuatoriana> en lugar de --pasaporte)
 *
 * Si la cuenta ya existe, se le asigna el rol VERIFICADOR, se actualiza la
 * contraseña (si se indica) y las rutas (si se indican). Sin --rutas, el
 * verificador ve todas las rutas hasta que un administrador le asigne algunas
 * en Panel admin → Verificadores.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcrypt');
const User = require('../models/userModel');
const Ruta = require('../models/rutaModel');

function getArg(name) {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return undefined;
}

async function resolverRutas(texto) {
  if (!texto) return null;
  const pares = String(texto).split(',').map((p) => p.split('-').map((s) => s.trim())).filter((p) => p.length === 2);
  const ids = [];
  for (const [from, to] of pares) {
    const ruta = await Ruta.findOne({ from: new RegExp(`^${from}$`, 'i'), to: new RegExp(`^${to}$`, 'i') }).select('_id').lean();
    if (ruta) ids.push(ruta._id);
    else console.warn(`Ruta no encontrada: ${from} → ${to}`);
  }
  return ids;
}

async function main() {
  const pasaporte = getArg('pasaporte');
  const cedula = getArg('cedula');
  const password = getArg('password');
  const email = getArg('email');

  if (!pasaporte && !cedula) {
    console.error('Indica --pasaporte o --cedula.');
    process.exit(1);
  }
  if (!process.env.MONGO_URI) {
    console.error('Falta MONGO_URI en el entorno (.env).');
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000 });
  console.log('Conectado a', mongoose.connection.name);

  const filtro = pasaporte ? { pasaporte: String(pasaporte).trim() } : { cedula: String(cedula).replace(/\D/g, '') };
  const rutas = await resolverRutas(getArg('rutas'));
  let user = await User.findOne(filtro);

  if (user) {
    user.role = 'VERIFICADOR';
    user.estado = 'ACTIVO';
    if (password) user.password = await bcrypt.hash(password, 10);
    if (rutas) user.assignedRutas = rutas;
    await user.save();
    console.log(`Cuenta existente actualizada a VERIFICADOR: ${user.nombre} ${user.apellido}.`);
  } else {
    if (!password || !email) {
      console.error('La cuenta no existe: para crearla indica --password y --email.');
      process.exit(1);
    }
    user = await User.create({
      ...filtro,
      nombre: getArg('nombre') || 'Verificador',
      apellido: getArg('apellido') || 'CulturalTrip',
      email: String(email).trim().toLowerCase(),
      telefono: getArg('telefono') || '0999999999',
      paisOrigen: 'Ecuador',
      password: await bcrypt.hash(password, 10),
      role: 'VERIFICADOR',
      estado: 'ACTIVO',
      emailVerificado: true,
      emailVerificadoEn: new Date(),
      assignedRutas: rutas || []
    });
    console.log(`Verificador creado: ${user.nombre} ${user.apellido} (${pasaporte ? 'pasaporte' : 'cédula'} ${pasaporte || cedula}).`);
  }

  console.log(`Rutas asignadas: ${user.assignedRutas.length || 'ninguna (ve todas las rutas)'}`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('Error:', err.message);
  try { await mongoose.disconnect(); } catch (_) { /* noop */ }
  process.exit(1);
});
