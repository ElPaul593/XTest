const sanitizeLogValue = require('../../utils/sanitizeLogValue');

describe('sanitizeLogValue', () => {
  test('replaces line breaks and control characters', () => {
    expect(sanitizeLogValue('user\r\nforged\u2028entry\tvalue')).toBe('user  forged entry value');
  });
});
