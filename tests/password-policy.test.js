import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePassword, assertPasswordPolicy } from '../lib/password-policy.js';

class PolicyError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
}

test('password policy reports each requirement from the backend', () => {
  const result = evaluatePassword('StrongPass123!');
  assert.equal(result.valid, true);
  assert.equal(result.checks.minimumLength, true);
  assert.equal(result.checks.maximumLength, true);
  assert.equal(result.checks.uppercase, true);
  assert.equal(result.checks.lowercase, true);
  assert.equal(result.checks.number, true);
  assert.equal(result.checks.symbol, true);
  assert.equal(result.checks.characterVariety, true);
});

test('password policy rejects passwords shorter than ten characters', () => {
  assert.throws(() => assertPasswordPolicy('Ab1!short', PolicyError), {
    message: 'Password must be at least 10 characters',
    statusCode: 400
  });
});

test('password policy rejects passwords longer than 128 characters', () => {
  assert.throws(() => assertPasswordPolicy('A'.repeat(129) + '1!', PolicyError), {
    message: 'Password must not exceed 128 characters',
    statusCode: 400
  });
});

test('password policy requires at least three character categories', () => {
  assert.throws(() => assertPasswordPolicy('onlylowercase123', PolicyError), {
    message: 'Password must contain at least 3 of: uppercase letter, lowercase letter, number, special character',
    statusCode: 400
  });
});

test('strength evaluation handles empty and malformed input safely', () => {
  assert.equal(evaluatePassword('').strength, 'empty');
  assert.equal(evaluatePassword(null).valid, false);
});
