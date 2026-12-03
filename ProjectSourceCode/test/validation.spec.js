const { expect } = require('chai');
const validateRegistration = require('../src/validateRegistration');

describe('Registration validation', () => {
  it('rejects a missing password', () => {
    expect(validateRegistration({
      username: 'student',
      email: 'student@example.com',
      confirmPassword: 'password123'
    })).to.equal(false);
  });
  it('accepts valid registration information', () => {
    expect(validateRegistration({
      username: 'student',
      email: 'student@example.com',
      password: 'password123',
      confirmPassword: 'password123'
    })).to.equal(true);
  });
  it('rejects an invalid username', () => {
    expect(validateRegistration({
      username: 'abc',
      email: 'student@example.com',
      password: 'password123',
      confirmPassword: 'password123'
    })).to.equal(false);
  });
  it('rejects an invalid email', () => {
    expect(validateRegistration({
      username: 'student',
      email: 'student@example',
      password: 'password123',
      confirmPassword: 'password123'
    })).to.equal(false);
  });
  it('rejects a password shorter than 8 characters', () => {
    expect(validateRegistration({
      username: 'student',
      email: 'student@example.com',
      password: 'pass123',
      confirmPassword: 'pass123'
    })).to.equal(false);
  });
  it('rejects passwords that do not match', () => {
    expect(validateRegistration({
      username: 'student',
      email: 'student@example.com',
      password: 'password123',
      confirmPassword: 'password124'
    })).to.equal(false);
  });
});

