import test from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET ||= 'test-secret';
process.env.DATABASE_URL ||= 'postgres://u:p@localhost/db';
const { signScan, tagScanError } = await import('../api/_lib.js');

const room = { id: 'RM-01', name: 'Room 1', tag_required: true };
const omar = { id: 'u-1' }, other = { id: 'u-2' };

test('a machine without a required tag needs no scan', () => {
  assert.equal(tagScanError({ ...room, tag_required: false }, omar, undefined), null);
});

test('a machine with a required tag refuses without a scan', () => {
  assert.match(tagScanError(room, omar, undefined), /Scan the NFC tag on Room 1/);
  assert.match(tagScanError(room, omar, 'not-a-token'), /Scan the NFC tag/);
});

test('a scan only counts for the same person and the same machine', () => {
  const t = signScan(omar, 'RM-01');
  assert.equal(tagScanError(room, omar, t), null);
  assert.match(tagScanError(room, other, t), /Scan the NFC tag/);
  assert.match(tagScanError({ ...room, id: 'RM-02', name: 'Room 2' }, omar, t), /Scan the NFC tag on Room 2/);
});
