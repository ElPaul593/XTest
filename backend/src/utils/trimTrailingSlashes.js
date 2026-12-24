function trimTrailingSlashes(value) {
  let trimmed = String(value ?? '');
  while (trimmed.endsWith('/')) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed;
}

module.exports = trimTrailingSlashes;
