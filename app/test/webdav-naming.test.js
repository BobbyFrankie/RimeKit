import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBackupName, isAllowedBackupName, remoteDirUrl } from '../lib/webdav.js';
import * as paths from '../lib/paths.js';
import path from 'node:path';

test('本地数据目录和远端备份使用新的命名', () => {
  assert.equal(paths.RIMEKIT_DIR, path.join(paths.HOME, '.rimekit'));
  assert.equal(paths.CACHE_DIR, path.join(paths.RIMEKIT_DIR, 'cache'));
  assert.equal(paths.WEBDAV_JSON, path.join(paths.RIMEKIT_DIR, 'webdav.json'));
  assert.equal(remoteDirUrl({ url: 'https://example.test/dav/' }), 'https://example.test/dav/rimekit/');
  const name = buildBackupName(new Date(2026, 0, 2, 3, 4, 5));
  assert.equal(name, 'rimekit-backup-20260102-030405.json');
  assert.equal(isAllowedBackupName(name), true);
  assert.equal(isAllowedBackupName('../rimekit-backup-20260102-030405.json'), false);
});

test('WebDAV 实际请求使用新目录及备份名', async (t) => {
  const http = await import('node:http');
  const { once } = await import('node:events');
  const { uploadBackup, downloadBackup, listBackups, deleteBackup } = await import('../lib/webdav.js');
  const requests = [];
  let stored = '';
  const server = http.createServer((req, res) => {
    requests.push([req.method, req.url]);
    if (req.method === 'PUT') {
      req.setEncoding('utf8'); req.on('data', chunk => { stored += chunk; });
      req.on('end', () => { res.writeHead(201); res.end(); });
    } else if (req.method === 'GET') { res.writeHead(200); res.end(stored); }
    else if (req.method === 'DELETE') { res.writeHead(204); res.end(); }
    else if (req.method === 'PROPFIND') {
      res.writeHead(207, { 'content-type': 'application/xml' });
      res.end('<d:multistatus xmlns:d="DAV:"><d:response><d:href>/dav/rimekit/rimekit-backup-20260102-030405.json</d:href><d:propstat><d:prop><d:getcontentlength>2</d:getcontentlength></d:prop></d:propstat></d:response></d:multistatus>');
    } else { res.writeHead(405); res.end(); }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const cfg = { url: `http://127.0.0.1:${server.address().port}/dav/` };
  const name = 'rimekit-backup-20260102-030405.json';
  await uploadBackup(cfg, name, '{}');
  assert.equal(await downloadBackup(cfg, name), '{}');
  assert.equal((await listBackups(cfg)).items[0].name, name);
  await deleteBackup(cfg, name);
  assert.deepEqual(requests, [
    ['PUT', '/dav/rimekit/' + name], ['GET', '/dav/rimekit/' + name],
    ['PROPFIND', '/dav/rimekit/'], ['DELETE', '/dav/rimekit/' + name],
  ]);
});
