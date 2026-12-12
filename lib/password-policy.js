export function evaluatePassword(password) {
  const value = typeof password === 'string' ? password : '';
  const checks = {
    minimumLength: value.length >= 10,
    maximumLength: value.length <= 128,
    uppercase: /[A-Z]/.test(value),
    lowercase: /[a-z]/.test(value),
    number: /[0-9]/.test(value),
    symbol: /[^A-Za-z0-9]/.test(value)
  };
  const categories = [checks.uppercase, checks.lowercase, checks.number, checks.symbol].filter(Boolean).length;
  const score = [
    checks.minimumLength,
    value.length >= 14,
    checks.uppercase && checks.lowercase,
    checks.number,
    checks.symbol
  ].filter(Boolean).length;
  const valid = checks.minimumLength && checks.maximumLength && categories >= 3;
  const strength = !value ? 'empty' : score <= 2 ? 'weak' : score <= 3 ? 'fair' : 'strong';
  return {
    valid,
    score,
    strength,
    checks: {
      minimumLength: checks.minimumLength,
      maximumLength: checks.maximumLength,
      uppercase: checks.uppercase,
      lowercase: checks.lowercase,
      number: checks.number,
      symbol: checks.symbol,
      characterVariety: categories >= 3
    }
  };
}

export function assertPasswordPolicy(password, SecurityError) {
  const result = evaluatePassword(password);
  if (!result.checks.minimumLength) throw new SecurityError('Password must be at least 10 characters', 400);
  if (!result.checks.maximumLength) throw new SecurityError('Password must not exceed 128 characters', 400);
  if (!result.checks.characterVariety) {
    throw new SecurityError('Password must contain at least 3 of: uppercase letter, lowercase letter, number, special character', 400);
  }
  return result;
}
