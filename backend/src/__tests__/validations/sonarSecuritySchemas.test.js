const {
  authSchemas,
  recomendacionSchemas,
  reservaSchemas
} = require('../../validations/schemas');

describe('Security-sensitive query and recovery validation', () => {
  const objectId = '507f1f77bcf86cd799439011';

  test('requires a scalar ObjectId for recovery confirmation', () => {
    expect(authSchemas.recoveryConfirm.validate({
      recoveryId: objectId,
      code: '123456',
      password: 'password123'
    }).error).toBeUndefined();

    expect(authSchemas.recoveryConfirm.validate({
      recoveryId: { $ne: null },
      code: '123456',
      password: 'password123'
    }).error).toBeDefined();
  });

  test('validates saved recommendation identifiers and text filters', () => {
    expect(recomendacionSchemas.guardados.validate({ rutaId: objectId }).error).toBeUndefined();
    expect(recomendacionSchemas.guardados.validate({
      rutaId: { $ne: null }
    }).error).toBeDefined();
    expect(recomendacionSchemas.guardadosPorProvincia.validate({
      provinciaOrigen: { $ne: null },
      ciudadDestino: 'Quito'
    }).error).toBeDefined();
  });

  test('requires an ObjectId for reservation user filters', () => {
    expect(reservaSchemas.query.validate({ userId: objectId }).error).toBeUndefined();
    expect(reservaSchemas.query.validate({ userId: { $ne: null } }).error).toBeDefined();
  });

  test('validates owned-reservation travel date filters and defaults pagination', () => {
    const valid = reservaSchemas.mine.validate({
      fechaDesde: '2026-12-01',
      fechaHasta: '2026-12-31'
    });
    expect(valid.error).toBeUndefined();
    expect(valid.value).toMatchObject({ page: 1, limit: 10 });

    expect(reservaSchemas.mine.validate({ fechaDesde: '2026-02-30' }).error).toBeDefined();
    expect(reservaSchemas.mine.validate({
      fechaDesde: '2026-12-31',
      fechaHasta: '2026-12-01'
    }).error).toBeDefined();
    expect(reservaSchemas.mine.validate({
      fechaDesde: { $gte: '2026-12-01' }
    }).error).toBeDefined();
  });
});
