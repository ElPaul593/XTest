const mongoose = require('mongoose');
const Calificacion = require('../models/calificacionModel');
const pickAllowedFields = require('../utils/pickAllowedFields');

const TIPOS_CALIFICACION = Object.freeze({
  hotel: 'hotel',
  lugarTuristico: 'lugarTuristico'
});
const CALIFICACION_CREATE_FIELDS = ['usuario', 'tipo', 'referencia', 'calificacion', 'recomendacion'];
const CALIFICACION_UPDATE_FIELDS = ['calificacion', 'recomendacion'];

const validarTipo = (tipo) => {
  if (tipo === 'hotel') return TIPOS_CALIFICACION.hotel;
  if (tipo === 'lugarTuristico') return TIPOS_CALIFICACION.lugarTuristico;
  throw new TypeError('Tipo de calificación inválido');
};

const validarObjectId = (valor, campo) => {
  if (valor instanceof mongoose.Types.ObjectId) {
    return valor;
  }

  if (typeof valor !== 'string' || !/^[a-f\d]{24}$/i.test(valor)) {
    throw new TypeError(`${campo} debe ser un ObjectId válido`);
  }

  return new mongoose.Types.ObjectId(valor);
};

/**
 * PATRÓN DE DISEÑO: Repository Pattern
 * Repositorio que encapsula el acceso a datos de calificaciones.
 * Proporciona múltiples métodos especializados de búsqueda y filtrado.
 * 
 * PRINCIPIO SOLID: Single Responsibility Principle (SRP)
 * Responsabilidad única: acceso a datos de calificaciones con múltiples criterios.
 * 
 * PRINCIPIO SOLID: Dependency Inversion Principle (DIP)
 * Depende de la abstracción del modelo Calificacion.
 */

exports.findAll = async (filters = {}) => {
  return Calificacion.find(filters).populate('usuario', 'nombre apellido paisOrigen provincia cedula').sort({ fecha: -1 }).lean();
};

exports.findByTipoYReferencia = async (tipo, referencia) => {
  const tipoValidado = validarTipo(tipo);
  const referenciaValidada = validarObjectId(referencia, 'referencia');

  return Calificacion.find(mongoose.sanitizeFilter({
    tipo: tipoValidado,
    referencia: referenciaValidada
  }))
    .populate('usuario', 'nombre apellido paisOrigen provincia cedula')
    .sort({ fecha: -1 })
    .lean();
};

/**
 * Búsqueda en lote: todas las calificaciones de un tipo para un conjunto de referencias.
 * Evita el problema N+1 al recomendar (una sola consulta en lugar de una por lugar/hotel).
 */
exports.findByTipoYReferenciaIn = async (tipo, referencias = []) => {
  const tipoValidado = validarTipo(tipo);
  if (!Array.isArray(referencias) || referencias.length === 0) return [];

  const referenciasValidadas = referencias.map((referencia) => (
    validarObjectId(referencia, 'referencia')
  ));

  return Calificacion.find(mongoose.sanitizeFilter({
    tipo: tipoValidado,
    referencia: mongoose.trusted({ $in: referenciasValidadas })
  }))
    .populate('usuario', 'nombre apellido paisOrigen provincia cedula')
    .sort({ fecha: -1 })
    .lean();
};

exports.findByUsuario = async (usuarioId) => {
  const usuarioValidado = validarObjectId(usuarioId, 'usuario');

  return Calificacion.find(mongoose.sanitizeFilter({ usuario: usuarioValidado }))
    .populate('usuario', 'nombre apellido paisOrigen provincia cedula')
    .sort({ fecha: -1 })
    .lean();
};

exports.findById = async (id) => {
  return Calificacion.findById(id).populate('usuario', 'nombre apellido paisOrigen provincia cedula').lean();
};

exports.create = async (data) => {
  const calificacion = new Calificacion(pickAllowedFields(data, CALIFICACION_CREATE_FIELDS));
  return calificacion.save();
};

exports.updateById = async (id, data) => {
  return Calificacion.findByIdAndUpdate(
    id,
    { $set: pickAllowedFields(data, CALIFICACION_UPDATE_FIELDS) },
    { new: true, runValidators: true }
  ).populate('usuario', 'nombre apellido paisOrigen').lean();
};

exports.deleteById = async (id) => {
  return Calificacion.findByIdAndDelete(id).lean();
};

/*
 * #4BUG, #5BUG y #6BUG — CORREGIDOS: se eliminaron tres métodos sin uso.
 *
 *  · `findByTipoYReferenciaConNacionalidad` — resto de una versión anterior del
 *    motor de recomendaciones que ponderaba por nacionalidad. El algoritmo vigente
 *    agrupa por provincia.
 *
 *  · `findCalificacionesMesActual` — la métrica que debía alimentar
 *    (`calificacionesMesActual`) salía siempre 0 porque nadie llamaba al método.
 *    Ahora el dato se calcula de verdad en `core/recommendationCore.js` a partir de
 *    las calificaciones que ya están cargadas en memoria, SIN consultas
 *    adicionales: una consulta por lugar habría reintroducido el problema N+1 que
 *    ese archivo justamente resolvió.
 *
 *  · `findByTipoYReferenciaYProvincia` — duplicaba en MongoDB un filtrado que el
 *    core ya hace sobre datos cargados; mantenerlo obligaría a dos consultas donde
 *    basta una.
 *
 * El método vivo que usa el motor de recomendaciones es `findByTipoYReferenciaIn`.
 */
// ELIMINADO (#4BUG): findByTipoYReferenciaConNacionalidad
// ELIMINADO (#5BUG): findCalificacionesMesActual
// ELIMINADO (#6BUG): findByTipoYReferenciaYProvincia
