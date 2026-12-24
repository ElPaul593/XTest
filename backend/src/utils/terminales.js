/**
 * Terminales terrestres de salida y llegada por ciudad.
 *
 * CulturalTrip opera buses privados con una estación fija en cada ciudad: el
 * pasajero no sube "en Quito", sube en el Terminal Terrestre Quitumbe. Hasta
 * ahora el trayecto se calculaba entre los centros de las ciudades ("Quito,
 * Ecuador" → "Ambato, Ecuador"), así que el mapa no decía dónde había que
 * presentarse.
 *
 * `consulta` es el texto que se manda a Google Directions como origen/destino:
 * con el nombre del terminal, Google sitúa el punto en la estación y el
 * trayecto arranca allí. Si Google no encuentra un terminal concreto,
 * `mapsService` vuelve a calcular con el nombre de la ciudad, como antes.
 *
 * Ciudades sin terminal propio en esta lista usan su parada principal en el
 * centro de la ciudad.
 */

const TERMINALES = {
  Quito: {
    nombre: 'Terminal Terrestre Quitumbe',
    direccion: 'Av. Cóndor Ñan y Av. Mariscal Sucre, sur de Quito',
    principal: true
  },
  Guayaquil: { nombre: 'Terminal Terrestre de Guayaquil', direccion: 'Av. Benjamín Rosales, junto al aeropuerto' },
  Cuenca: { nombre: 'Terminal Terrestre de Cuenca', direccion: 'Av. España y Sebastián de Benalcázar' },
  Ambato: { nombre: 'Terminal Terrestre de Ambato', direccion: 'Av. de las Américas y Av. Colombia' },
  Riobamba: { nombre: 'Terminal Terrestre de Riobamba', direccion: 'Av. Daniel León Borja y Av. La Prensa' },
  Latacunga: { nombre: 'Terminal Terrestre de Latacunga', direccion: 'Av. 5 de Junio y Av. Eloy Alfaro' },
  Ibarra: { nombre: 'Terminal Terrestre de Ibarra', direccion: 'Av. Teodoro Gómez de la Torre y Espejo' },
  Otavalo: { nombre: 'Terminal Terrestre de Otavalo', direccion: 'Calle Atahualpa y Neptalí Ordóñez' },
  'Tulcán': { nombre: 'Terminal Terrestre de Tulcán', direccion: 'Av. Bolívar y Arellano' },
  Loja: { nombre: 'Terminal Terrestre Reina del Cisne', direccion: 'Av. 8 de Diciembre, norte de Loja' },
  Machala: { nombre: 'Terminal Terrestre de Machala', direccion: 'Vía a Pasaje, Machala' },
  Manta: { nombre: 'Terminal Terrestre de Manta', direccion: 'Av. 4 de Noviembre, Manta' },
  Portoviejo: { nombre: 'Terminal Terrestre de Portoviejo', direccion: 'Av. Universitaria, Portoviejo' },
  Esmeraldas: { nombre: 'Terminal Terrestre de Esmeraldas', direccion: 'Vía a Atacames, Esmeraldas' },
  'Santo Domingo': { nombre: 'Terminal Terrestre de Santo Domingo', direccion: 'Av. Abraham Calazacón' },
  Babahoyo: { nombre: 'Terminal Terrestre de Babahoyo', direccion: 'Av. Universitaria, Babahoyo' },
  Quevedo: { nombre: 'Terminal Terrestre de Quevedo', direccion: 'Av. Walter Andrade, Quevedo' },
  Tena: { nombre: 'Terminal Terrestre de Tena', direccion: 'Av. del Chofer y Av. Jumandy' },
  Puyo: { nombre: 'Terminal Terrestre de Puyo', direccion: 'Av. Alberto Zambrano, Puyo' },
  Macas: { nombre: 'Terminal Terrestre de Macas', direccion: 'Calle Amazonas y 10 de Agosto' },
  'Lago Agrio': { nombre: 'Terminal Terrestre de Lago Agrio', direccion: 'Av. Quito, Nueva Loja' },
  'Francisco de Orellana': { nombre: 'Terminal Terrestre del Coca', direccion: 'Vía a Lago Agrio, El Coca' },
  Zamora: { nombre: 'Terminal Terrestre de Zamora', direccion: 'Av. Héroes de Paquisha, Zamora' },
  'Baños': { nombre: 'Terminal Terrestre de Baños', direccion: 'Av. Amazonas y Maldonado' },
  'Santa Elena': { nombre: 'Terminal Terrestre Regional Sumpa', direccion: 'Vía Guayaquil–Salinas, Santa Elena' },
  Guaranda: { nombre: 'Terminal Terrestre de Guaranda', direccion: 'Av. Elisa Mariño de Carvajal' },
  Azogues: { nombre: 'Terminal Terrestre de Azogues', direccion: 'Av. 24 de Mayo, Azogues' },
  Huaquillas: { nombre: 'Terminal Terrestre de Huaquillas', direccion: 'Av. La República, Huaquillas' }
};

/** Quita tildes y mayúsculas para comparar nombres de ciudad escritos a mano. */
function normalizar(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();
}

const INDICE = new Map(Object.keys(TERMINALES).map((ciudad) => [normalizar(ciudad), ciudad]));

/**
 * Terminal de una ciudad.
 * @returns {{ ciudad, nombre, direccion, consulta, principal, catalogado }}
 */
function terminalDe(ciudad) {
  const nombreCiudad = String(ciudad || '').trim();
  const clave = INDICE.get(normalizar(nombreCiudad));
  const datos = clave ? TERMINALES[clave] : null;

  if (!datos) {
    return {
      ciudad: nombreCiudad,
      nombre: `Parada principal de ${nombreCiudad}`,
      direccion: `Centro de ${nombreCiudad}`,
      consulta: `${nombreCiudad}, Ecuador`,
      principal: false,
      catalogado: false
    };
  }

  return {
    ciudad: clave,
    nombre: datos.nombre,
    direccion: datos.direccion,
    consulta: `${datos.nombre}, ${clave}, Ecuador`,
    principal: Boolean(datos.principal),
    catalogado: true
  };
}

/** Par salida/llegada de una ruta, listo para serializar. */
function terminalesDeRuta(ruta) {
  return {
    salida: terminalDe(ruta?.from),
    llegada: terminalDe(ruta?.to)
  };
}

module.exports = { TERMINALES, terminalDe, terminalesDeRuta };
