const Boleto = require('../models/boletoModel');
const pickAllowedFields = require('../utils/pickAllowedFields');

const BOLETO_FIELDS = ['reserva', 'seatNumber', 'price'];

/**
 * PATRÓN DE DISEÑO: Repository Pattern
 * Repositorio que encapsula el acceso a datos de boletos.
 * 
 * PRINCIPIO SOLID: Single Responsibility Principle (SRP)
 * Responsabilidad única: operaciones CRUD para boletos.
 * 
 * PRINCIPIO SOLID: Dependency Inversion Principle (DIP)
 * Depende de la abstracción del modelo Boleto.
 */

exports.findAll = async () => Boleto.find().lean();
exports.create = async (data) => {
  const b = new Boleto(pickAllowedFields(data, BOLETO_FIELDS));
  return b.save();
};
