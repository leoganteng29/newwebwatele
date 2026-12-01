import crypto from 'node:crypto';

const LICENSE_KEY_PATTERN = /^LEO-(?:[A-F0-9]{4}-){4}[A-F0-9]{4}$/;

export function generateLicenseKey() {
  const raw = crypto.randomBytes(10).toString('hex').toUpperCase();
  return `LEO-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}`;
}

export function isLicenseKeyFormat(value) {
  return typeof value === 'string' && LICENSE_KEY_PATTERN.test(value);
}

export function hashLicenseKey(value) {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function verifyLicenseKey(value, keyHash) {
  if (!isLicenseKeyFormat(value) || typeof keyHash !== 'string' || !/^[a-f0-9]{64}$/i.test(keyHash)) return false;
  const actual = Buffer.from(hashLicenseKey(value), 'hex');
  const expected = Buffer.from(keyHash, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}
