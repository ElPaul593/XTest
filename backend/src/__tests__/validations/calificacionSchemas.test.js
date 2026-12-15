const { calificacionSchemas } = require('../../validations/schemas');

describe('Calificacion query validation', () => {
  const validId = '507f1f77bcf86cd799439011';

  test('accepts supported rating filters and ObjectId values', () => {
    const { error } = calificacionSchemas.query.validate({
      tipo: 'hotel',
      referencia: validId,
      usuario: validId
    });

    expect(error).toBeUndefined();
  });

  test.each([
    ['tipo', { tipo: { $ne: 'hotel' } }],
    ['referencia', { referencia: { $ne: validId } }],
    ['usuario', { usuario: { $ne: validId } }],
    ['referencia id format', { referencia: 'not-an-object-id' }],
    ['unsupported type', { tipo: 'otro' }]
  ])('rejects invalid %s query values', (_label, input) => {
    const { error } = calificacionSchemas.query.validate(input);

    expect(error).toBeDefined();
  });
});
