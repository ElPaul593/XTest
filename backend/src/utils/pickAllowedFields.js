function pickAllowedFields(data, allowedFields) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new TypeError('Se esperaba un objeto de datos');
  }

  const selected = {};
  for (const field of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(data, field)) {
      selected[field] = data[field];
    }
  }

  return selected;
}

module.exports = pickAllowedFields;
