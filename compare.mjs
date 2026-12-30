// Compare data, not code. Never import or execute a submitted implementation.
// Usage: node compare.mjs my-port.json   (same schema as vectors.json)
import {createHash} from 'node:crypto';
import {closeSync, constants, fstatSync, openSync, readSync} from 'node:fs';

const vectorSha256 = 'c84d58522506aad1d2079e1cbc1bc9b76d44fa6ccb533fbc6e0903b73b758ea6';
const maxBytes = 256 * 1024;

function readBounded(file) {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0));
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || !stat.size || stat.size > maxBytes) throw Error();
    const data = Buffer.alloc(stat.size);
    for (let offset = 0; offset < data.length;) {
      const n = readSync(fd, data, offset, data.length - offset);
      if (n === 0) throw Error();
      offset += n;
    }
    if (readSync(fd, Buffer.alloc(1), 0, 1) !== 0) throw Error();
    return data;
  } finally {
    closeSync(fd);
  }
}

// Recurse only to the depth of the pinned schema. Mismatch paths come from
// trusted fixture keys; never echo submitted values, extra keys or paths.
function mismatch(expected, actual, path = '$') {
  if (Object.is(expected, actual)) return null;
  if (!expected || !actual || typeof expected !== 'object' || typeof actual !== 'object'
      || Array.isArray(expected) !== Array.isArray(actual)) return path;
  const keys = Object.keys(expected);
  if (Object.keys(actual).length !== keys.length) return path;
  for (const key of keys) {
    const next = Array.isArray(expected) ? path + '[' + key + ']' : path + '.' + key;
    if (!Object.hasOwn(actual, key)) return next;
    const issue = mismatch(expected[key], actual[key], next);
    if (issue) return issue;
  }
  return null;
}

function compare() {
  const reference = readBounded(new URL('./vectors.json', import.meta.url));
  if (createHash('sha256').update(reference).digest('hex') !== vectorSha256) {
    return {passed: false, error: 'Reference checksum mismatch'};
  }
  const expected = JSON.parse(reference);
  const input = new TextDecoder('utf-8', {fatal: true}).decode(readBounded(process.argv[2]));
  const actual = JSON.parse(input);
  const issue = mismatch(expected, actual);
  if (issue) return {passed: false, mismatch: issue};
  return {passed: true, vectorSha256, vectors: expected.vectors.length,
    scope: 'Submitted fixture data matches; implementation and live deals not verified.'};
}

if (process.argv.length !== 3) {
  console.error('Usage: node compare.mjs my-port.json');
  process.exitCode = 2;
} else {
  try {
    const result = compare();
    console.log(JSON.stringify(result));
    if (!result.passed) process.exitCode = 1;
  } catch {
    console.error('Cannot compare: expected readable UTF-8 JSON files up to 256 KiB.');
    process.exitCode = 1;
  }
}
