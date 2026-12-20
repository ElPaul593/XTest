const pickAllowedFields = require('../../utils/pickAllowedFields');

describe('pickAllowedFields', () => {
  test('keeps only explicit own fields and ignores inherited values', () => {
    const data = Object.assign(Object.create({ role: 'ADMIN' }), {
      nombre: 'Hotel Centro',
      ciudad: 'Quito',
      estado: 'ELIMINADO'
    });

    expect(pickAllowedFields(data, ['nombre', 'ciudad'])).toEqual({
      nombre: 'Hotel Centro',
      ciudad: 'Quito'
    });
  });

  test.each([null, 'text', 1, []])('rejects non-record input: %s', (data) => {
    expect(() => pickAllowedFields(data, ['nombre'])).toThrow('Se esperaba un objeto de datos');
  });
});
