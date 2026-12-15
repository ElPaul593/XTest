function sanitizeLogValue(value) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ');
}

module.exports = sanitizeLogValue;
