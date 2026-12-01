import test from 'node:test';
import assert from 'node:assert/strict';
import { generateLicenseKey, hashLicenseKey, isLicenseKeyFormat, verifyLicenseKey } from '../src/licenses/crypto.js';

test('generated keys follow the public format and are unique', () => {
  const keys = new Set(Array.from({ length: 500 }, generateLicenseKey));
  assert.equal(keys.size, 500);
  for (const key of keys) assert.equal(isLicenseKeyFormat(key), true);
});

test('key storage uses a stable hash and verifies without storing plaintext', () => {
  const key = generateLicenseKey();
  const hash = hashLicenseKey(key);
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.notEqual(hash, key);
  assert.equal(verifyLicenseKey(key, hash), true);
  assert.equal(verifyLicenseKey(generateLicenseKey(), hash), false);
  assert.equal(verifyLicenseKey('not-a-key', hash), false);
});
