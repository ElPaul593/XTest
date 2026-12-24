const trimTrailingSlashes = require('../../utils/trimTrailingSlashes');

describe('trimTrailingSlashes', () => {
  test('removes all trailing slashes without changing the rest of the URL', () => {
    expect(trimTrailingSlashes('https://example.test/api///')).toBe('https://example.test/api');
    expect(trimTrailingSlashes('https://example.test/api')).toBe('https://example.test/api');
  });
});
