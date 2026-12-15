jest.mock('../../models/calificacionModel', () => ({
  find: jest.fn()
}));

const mongoose = require('mongoose');
const Calificacion = require('../../models/calificacionModel');
const CalificacionRepo = require('../../repositories/calificacionRepo');

describe('CalificacionRepo query inputs', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const query = {
      populate: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([])
    };
    Calificacion.find.mockReturnValue(query);
  });

  test('uses validated scalar values and ObjectId for a type/reference search', async () => {
    const reference = new mongoose.Types.ObjectId();

    await CalificacionRepo.findByTipoYReferencia('hotel', reference.toHexString());
    await CalificacionRepo.findByTipoYReferencia('hotel', reference);

    expect(Calificacion.find).toHaveBeenCalledWith({
      tipo: 'hotel',
      referencia: expect.any(mongoose.Types.ObjectId)
    });
    expect(Calificacion.find).toHaveBeenCalledTimes(2);
  });

  test('rejects operator objects in type and reference searches before querying MongoDB', async () => {
    const reference = new mongoose.Types.ObjectId().toHexString();

    await expect(CalificacionRepo.findByTipoYReferencia({ $ne: 'hotel' }, reference))
      .rejects.toThrow('Tipo de calificación inválido');
    await expect(CalificacionRepo.findByTipoYReferencia('hotel', { $ne: null }))
      .rejects.toThrow('referencia debe ser un ObjectId válido');

    expect(Calificacion.find).not.toHaveBeenCalled();
  });

  test('converts batch references to ObjectIds and rejects operator objects', async () => {
    const reference = new mongoose.Types.ObjectId();

    await CalificacionRepo.findByTipoYReferenciaIn('lugarTuristico', [reference.toHexString()]);

    const filter = Calificacion.find.mock.calls[0][0];
    expect(filter.tipo).toBe('lugarTuristico');
    expect(filter.referencia.$in).toHaveLength(1);
    expect(filter.referencia.$in[0].toHexString()).toBe(reference.toHexString());

    Calificacion.find.mockClear();
    await expect(CalificacionRepo.findByTipoYReferenciaIn('hotel', [{ $ne: null }]))
      .rejects.toThrow('referencia debe ser un ObjectId válido');
    expect(Calificacion.find).not.toHaveBeenCalled();
  });

  test('rejects operator objects in user searches before querying MongoDB', async () => {
    await expect(CalificacionRepo.findByUsuario({ $ne: null }))
      .rejects.toThrow('usuario debe ser un ObjectId válido');

    expect(Calificacion.find).not.toHaveBeenCalled();
  });

  test('keeps an empty batch search as an empty result', async () => {
    await expect(CalificacionRepo.findByTipoYReferenciaIn('hotel', [])).resolves.toEqual([]);

    expect(Calificacion.find).not.toHaveBeenCalled();
  });
});
