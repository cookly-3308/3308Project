function getRegistrationError(input) {
  if (!input || typeof input.username !== 'string' ||
      !/^[a-zA-Z0-9!@#$%&_]{4,30}$/.test(input.username)) {
    return 'Username must be 4–30 characters and can only contain letters, numbers or any of these symbols: !@#$%&_';
  }
  if (typeof input.email !== 'string' ||
      input.email.length > 255 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
    return 'Please enter a valid email address (example: name@example.com).';
  }

  if (typeof input.password !== 'string' ||
      input.password.length < 8) {
    return 'Password must be at least 8 characters.';
  }
  if (Buffer.byteLength(input.password, 'utf8') > 72) {
    return 'Password exceeds the maximum allowed length.';
  }

  if (typeof input.confirmPassword !== 'string' ||
      input.password !== input.confirmPassword) {
    return 'Passwords do not match.';
  }
  return null;
}

function validateRegistration(input) {
  return getRegistrationError(input) === null;
}

module.exports = validateRegistration;
module.exports.getRegistrationError = getRegistrationError;