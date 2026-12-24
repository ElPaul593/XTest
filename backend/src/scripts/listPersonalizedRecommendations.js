// Read-only report: from backend/, run `npm run recommendations:personalized`.
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });

const mongoose = require('mongoose');
const Calificacion = require('../models/calificacionModel');
const LugarTuristico = require('../models/lugarTuristicoModel');
const LugaresRecomendados = require('../models/lugaresRecomendadosModel');
require('../models/userModel');
const { getProvinciaFromCedula, getProvinciaFromCiudad } = require('../utils/provinciaUtils');

function normalize(value) {
  return String(value || '').trim().toLocaleLowerCase();
}

async function findCurrentlyEligiblePlaces() {
  const places = await LugarTuristico.find({}, { nombre: 1, ciudad: 1, tipo: 1 }).lean();
  if (places.length === 0) return [];

  const placesById = new Map(places.map((place) => [String(place._id), place]));
  const ratings = await Calificacion.find({
    tipo: 'lugarTuristico',
    referencia: { $in: places.map((place) => place._id) }
  })
    .select('referencia calificacion usuario')
    .populate('usuario', 'provincia cedula')
    .lean();

  const grouped = new Map();
  for (const rating of ratings) {
    const place = placesById.get(String(rating.referencia));
    const provinciaOrigen = rating.usuario?.provincia
      || getProvinciaFromCedula(rating.usuario?.cedula);
    const provinciaDestino = getProvinciaFromCiudad(place?.ciudad);

    if (!place || !provinciaOrigen || !provinciaDestino) continue;

    const key = `${normalize(provinciaOrigen)}:${String(place._id)}`;
    if (!grouped.has(key)) {
      grouped.set(key, {
        provinciaOrigen: String(provinciaOrigen).trim(),
        provinciaDestino,
        ciudad: place.ciudad,
        lugar: place.nombre,
        tipo: place.tipo,
        totalCalificaciones: 0,
        sumaCalificaciones: 0
      });
    }

    const result = grouped.get(key);
    result.totalCalificaciones += 1;
    result.sumaCalificaciones += rating.calificacion;
  }

  return [...grouped.values()]
    .map(({ sumaCalificaciones, ...result }) => ({
      ...result,
      promedio: sumaCalificaciones / result.totalCalificaciones
    }))
    .sort((a, b) => (
      a.provinciaOrigen.localeCompare(b.provinciaOrigen, 'es')
      || a.ciudad.localeCompare(b.ciudad, 'es')
      || b.promedio - a.promedio
      || a.lugar.localeCompare(b.lugar, 'es')
    ));
}

async function findCachedRecommendations() {
  const cached = await LugaresRecomendados.find({})
    .select('lugarTuristico provinciaOrigen ciudadDestino totalCalificaciones score fechaCalculo')
    .populate('lugarTuristico', 'nombre ciudad')
    .lean();

  const grouped = new Map();
  for (const recommendation of cached) {
    const place = recommendation.lugarTuristico;
    if (!place) continue;

    const key = [
      normalize(recommendation.provinciaOrigen),
      normalize(recommendation.ciudadDestino),
      String(place._id)
    ].join(':');

    if (!grouped.has(key)) {
      grouped.set(key, {
        provinciaOrigen: recommendation.provinciaOrigen,
        ciudadDestino: recommendation.ciudadDestino,
        lugar: place.nombre,
        totalRegistros: 0,
        scoreMaximo: Number.isFinite(recommendation.score) ? recommendation.score : 0,
        fechaCalculoMasReciente: null
      });
    }

    const result = grouped.get(key);
    result.totalRegistros += 1;
    if (Number.isFinite(recommendation.score)) {
      result.scoreMaximo = Math.max(result.scoreMaximo, recommendation.score);
    }

    const calculatedAt = new Date(recommendation.fechaCalculo);
    if (
      Number.isFinite(calculatedAt.getTime())
      && (!result.fechaCalculoMasReciente || calculatedAt > result.fechaCalculoMasReciente)
    ) {
      result.fechaCalculoMasReciente = calculatedAt;
    }
  }

  return [...grouped.values()]
    .sort((a, b) => (
      a.provinciaOrigen.localeCompare(b.provinciaOrigen, 'es')
      || a.ciudadDestino.localeCompare(b.ciudadDestino, 'es')
      || b.scoreMaximo - a.scoreMaximo
      || a.lugar.localeCompare(b.lugar, 'es')
    ));
}

function printReport(cached, eligible) {
  console.log(`\nRecomendaciones personalizadas guardadas en caché (${cached.length} combinaciones):`);
  console.log('  La caché puede quedar desactualizada; compárala con la sección de calificaciones actuales.');
  if (cached.length === 0) {
    console.log('  No hay recomendaciones guardadas todavía.');
  } else {
    for (const item of cached) {
      console.log(
        `  ${item.provinciaOrigen} -> ${item.ciudadDestino}: ${item.lugar}`
        + ` (registros: ${item.totalRegistros}, score máx.: ${item.scoreMaximo.toFixed(2)},`
        + ` calculada: ${item.fechaCalculoMasReciente?.toISOString() || 'sin fecha'})`
      );
    }
  }

  console.log(
    `\nLugares actualmente elegibles por calificaciones de la misma provincia (${eligible.length} combinaciones):`
  );
  if (eligible.length === 0) {
    console.log('  No hay lugares con calificaciones que habiliten recomendaciones personalizadas.');
  } else {
    for (const item of eligible) {
      console.log(
        `  ${item.provinciaOrigen} -> ${item.ciudad}: ${item.lugar}`
        + ` (calificaciones: ${item.totalCalificaciones}, promedio: ${item.promedio.toFixed(2)})`
      );
    }
  }
}

async function main() {
  const mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error('Define MONGO_URI o MONGODB_URI en el entorno o en backend/.env.');
  }

  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 8000 });
  try {
    const [cached, eligible] = await Promise.all([
      findCachedRecommendations(),
      findCurrentlyEligiblePlaces()
    ]);
    printReport(cached, eligible);
  } finally {
    await mongoose.disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('No se pudieron consultar las recomendaciones:', error.message);
    process.exitCode = 1;
  });
}
