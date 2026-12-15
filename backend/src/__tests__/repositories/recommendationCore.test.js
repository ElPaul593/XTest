jest.mock('../../models/lugaresRecomendadosModel', () => ({
  find: jest.fn()
}));

const mongoose = require('mongoose');
const LugaresRecomendados = require('../../models/lugaresRecomendadosModel');
const RecommendationCore = require('../../core/recommendationCore');

describe('RecommendationCore saved-query filters', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('casts valid saved-recommendation identifiers and rejects operator objects', async () => {
    const userId = new mongoose.Types.ObjectId();
    const routeId = new mongoose.Types.ObjectId();
    const query = {
      populate: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([])
    };
    LugaresRecomendados.find.mockReturnValue(query);

    await RecommendationCore.getRecomendadosGuardados(userId.toHexString(), routeId.toHexString());

    expect(LugaresRecomendados.find).toHaveBeenCalledWith({
      usuario: expect.any(mongoose.Types.ObjectId),
      ruta: expect.any(mongoose.Types.ObjectId)
    });

    LugaresRecomendados.find.mockClear();
    await expect(RecommendationCore.getRecomendadosGuardados({ $ne: null }, routeId.toHexString()))
      .rejects.toThrow('usuarioId debe ser un ObjectId válido');
    await expect(RecommendationCore.getRecomendadosGuardados(userId.toHexString(), { $ne: null }))
      .rejects.toThrow('rutaId debe ser un ObjectId válido');
    expect(LugaresRecomendados.find).not.toHaveBeenCalled();
  });

  test('rejects operator objects in province and city filters', async () => {
    await expect(RecommendationCore.getRecomendadosPorProvinciaYDestino({ $ne: null }, 'Quito'))
      .rejects.toThrow('provinciaOrigen debe ser un texto válido');
    await expect(RecommendationCore.getRecomendadosPorProvinciaYDestino('Pichincha', { $ne: null }))
      .rejects.toThrow('ciudadDestino debe ser un texto válido');
    await expect(RecommendationCore.getRecomendadosPorProvinciaYDestino('Pichincha', '   '))
      .rejects.toThrow('ciudadDestino debe ser un texto válido');

    expect(LugaresRecomendados.find).not.toHaveBeenCalled();
  });
});
