export default function isValidEmailFormat(value) {
  if (typeof value !== 'string') return false;

  const email = value.trim();
  if (!email || email.length > 254 || /\s/.test(email)) return false;

  const atIndex = email.indexOf('@');
  if (atIndex <= 0 || atIndex !== email.lastIndexOf('@')) return false;

  const domain = email.slice(atIndex + 1);
  const dotIndex = domain.indexOf('.');
  return dotIndex > 0 && dotIndex < domain.length - 1;
}
