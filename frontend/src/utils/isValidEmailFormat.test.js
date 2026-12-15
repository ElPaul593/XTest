import { describe, expect, it } from 'vitest';
import isValidEmailFormat from './isValidEmailFormat';

describe('isValidEmailFormat', () => {
  it('accepts a trimmed email with one at-sign and a dotted domain', () => {
    expect(isValidEmailFormat('  person@example.com  ')).toBe(true);
  });

  it.each([
    null,
    '',
    'person @example.com',
    'person@@example.com',
    '@example.com',
    'person@example',
    'person@example.',
    `${'a'.repeat(250)}@example.com`
  ])('rejects invalid email input: %s', (value) => {
    expect(isValidEmailFormat(value)).toBe(false);
  });
});
