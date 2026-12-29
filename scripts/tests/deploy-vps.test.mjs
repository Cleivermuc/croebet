import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  DEFAULT_VPS_DIR,
  DEFAULT_VPS_PORT,
  DEFAULT_VPS_TARGET,
  RSYNC_FILTER_ARGS,
  buildRemoteCheckCommand,
  buildRemoteDeployCommand,
  buildRsyncArgs,
  parseArgs,
  parseConfig,
  runDeploy,
  validateLocalProject,
} from '../deploy-vps.mjs';

function writeFile(filePath, content = 'x') {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, content);
}

function createFakeProject(baseDir, name = 'croebet') {
  const root = join(baseDir, name);
  writeFile(join(root, 'package.json'), JSON.stringify({ name: 'croebet' }));
  writeFile(join(root, 'pnpm-workspace.yaml'), 'packages:\n  - "apps/*"\n');
  writeFile(join(root, 'scripts/production.mjs'), '// stub');
  mkdirSync(join(root, 'apps/web'), { recursive: true });
  mkdirSync(join(root, 'apps/api'), { recursive: true });
  mkdirSync(join(root, 'packages/shared'), { recursive: true });
  return realpathSync(root);
}

test('parseArgs aceita execução padrão e --dry-run, e rejeita flags desconhecidas', () => {
  assert.deepEqual(parseArgs([]), { dryRun: false });
  assert.deepEqual(parseArgs(['--dry-run']), { dryRun: true });
  assert.throws(() => parseArgs(['--dryrun']), /Argumento inválido/);
  assert.throws(() => parseArgs(['--force']), /Argumento inválido/);
});

test('parseConfig aplica padrões do VPS e recusa destinos inseguros', () => {
  assert.deepEqual(parseConfig({}), {
    target: DEFAULT_VPS_TARGET,
    port: DEFAULT_VPS_PORT,
    remoteDir: DEFAULT_VPS_DIR,
  });

  assert.deepEqual(parseConfig({
    CROEBET_VPS_TARGET: 'deploy@example.com',
    CROEBET_VPS_PORT: '2222',
    CROEBET_VPS_DIR: '~/croebet/',
  }), {
    target: 'deploy@example.com',
    port: '2222',
    remoteDir: 'croebet',
  });

  assert.throws(() => parseConfig({ CROEBET_VPS_DIR: 'croebet-production' }), /croebet-production/);
  assert.throws(() => parseConfig({ CROEBET_VPS_DIR: '../croebet-production' }), /inválido|segurança/);
  assert.throws(() => parseConfig({ CROEBET_VPS_DIR: 'apps/../croebet' }), /segurança/);
  assert.throws(() => parseConfig({ CROEBET_VPS_DIR: '/srv/croebet' }), /inválido/);
  assert.throws(() => parseConfig({ CROEBET_VPS_DIR: '' }), /inválido/);
  assert.throws(() => parseConfig({ CROEBET_VPS_DIR: 'croebet; rm -rf /' }), /inválido/);
  assert.throws(() => parseConfig({ CROEBET_VPS_PORT: '70000' }), /intervalo/);
  assert.throws(() => parseConfig({ CROEBET_VPS_PORT: 'abc' }), /inválida/);
  assert.throws(() => parseConfig({ CROEBET_VPS_TARGET: 'root@host;id' }), /inválido/);
});

test('validateLocalProject valida estrutura e recusa pasta croebet-production', t => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'croebet-deploy-validate-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));

  const valid = createFakeProject(tmp);
  assert.equal(validateLocalProject(valid), valid);

  const prodDir = createFakeProject(tmp, 'croebet-production');
  assert.throws(() => validateLocalProject(prodDir), /croebet-production/);

  const wrongName = createFakeProject(tmp, 'other-app');
  writeFile(join(wrongName, 'package.json'), JSON.stringify({ name: 'outro' }));
  assert.throws(() => validateLocalProject(wrongName), /inesperado/);

  const incomplete = createFakeProject(tmp, 'incomplete');
  rmSync(join(incomplete, 'scripts/production.mjs'));
  assert.throws(() => validateLocalProject(incomplete), /incompleta/);
});

test('buildRsyncArgs preserva exclusões obrigatórias e nunca usa --delete-excluded', () => {
  const args = buildRsyncArgs({
    root: '/tmp/croebet',
    target: DEFAULT_VPS_TARGET,
    port: DEFAULT_VPS_PORT,
    remoteDir: DEFAULT_VPS_DIR,
    dryRun: false,
  });

  assert.ok(args.includes('-rlptz'));
  assert.ok(args.includes('--checksum'));
  assert.ok(args.includes('--delete'));
  assert.ok(!args.includes('--delete-excluded'));
  assert.ok(!args.includes('--dry-run'));
  assert.equal(args.at(-2), '/tmp/croebet/');
  assert.equal(args.at(-1), `${DEFAULT_VPS_TARGET}:${DEFAULT_VPS_DIR}/`);

  const sshIndex = args.indexOf('-e');
  assert.ok(sshIndex >= 0);
  assert.match(args[sshIndex + 1], /ssh -p 52222/);

  const includeExample = args.indexOf('--include=.env.example');
  const excludeEnv = args.indexOf('--exclude=.env');
  assert.ok(includeExample >= 0 && excludeEnv > includeExample);

  for (const required of [
    '--exclude=.env.*',
    '--exclude=/.git/',
    '--exclude=/.production-home',
    '--exclude=/croebet-production/',
    '--exclude=/shared/',
    '--exclude=/backups/',
    '--exclude=tunnel-token',
    '--exclude=node_modules/',
    '--exclude=.next/',
    '--exclude=.next-*/',
    '--exclude=dist/',
    '--exclude=.data/',
  ]) {
    assert.ok(args.includes(required), `Regra obrigatória ausente: ${required}`);
  }
  assert.ok(!args.includes('--exclude=shared/'), 'Não pode excluir packages/shared/');

  const dryArgs = buildRsyncArgs({
    root: '/tmp/croebet',
    target: DEFAULT_VPS_TARGET,
    port: DEFAULT_VPS_PORT,
    remoteDir: DEFAULT_VPS_DIR,
    dryRun: true,
  });
  assert.ok(dryArgs.includes('--dry-run'));
});

test('runDeploy interrompe antes de rsync e prod:deploy quando SSH falha', async t => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'croebet-deploy-ssh-fail-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const root = createFakeProject(tmp);

  const calls = [];
  await assert.rejects(
    runDeploy({
      argv: [],
      env: {},
      root,
      log: () => {},
      checkBinary: async () => {},
      run: async (bin, args) => {
        calls.push({ bin, args });
        if (bin === 'ssh') throw new Error('conexão recusada');
      },
    }),
    /Sincronização e publicação não foram iniciadas/,
  );

  assert.equal(calls.length, 1);
  assert.equal(calls[0].bin, 'ssh');
});

test('runDeploy interrompe antes de prod:deploy quando rsync falha', async t => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'croebet-deploy-rsync-fail-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const root = createFakeProject(tmp);

  const calls = [];
  await assert.rejects(
    runDeploy({
      argv: [],
      env: {},
      root,
      log: () => {},
      checkBinary: async () => {},
      run: async (bin, args) => {
        calls.push({ bin, args });
        if (bin === 'rsync') throw new Error('erro de rede');
      },
    }),
    /A publicação remota não foi iniciada/,
  );

  assert.deepEqual(calls.map(call => call.bin), ['ssh', 'rsync']);
});

test('runDeploy executa validação, SSH, rsync e prod:deploy na ordem e pula deploy em --dry-run', async t => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'croebet-deploy-order-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const root = createFakeProject(tmp);

  const dryCalls = [];
  await runDeploy({
    argv: ['--dry-run'],
    env: {},
    root,
    log: () => {},
    checkBinary: async () => {},
    run: async (bin, args) => {
      dryCalls.push({ bin, args });
    },
  });
  assert.deepEqual(dryCalls.map(call => call.bin), ['ssh', 'rsync']);
  assert.ok(dryCalls[1].args.includes('--dry-run'));
  assert.equal(dryCalls[0].args.at(-1), buildRemoteCheckCommand(DEFAULT_VPS_DIR));

  const realCalls = [];
  await runDeploy({
    argv: [],
    env: {},
    root,
    log: () => {},
    checkBinary: async () => {},
    run: async (bin, args) => {
      realCalls.push({ bin, args });
    },
  });
  assert.deepEqual(realCalls.map(call => call.bin), ['ssh', 'rsync', 'ssh']);
  assert.ok(!realCalls[1].args.includes('--dry-run'));
  assert.equal(realCalls[2].args.at(-1), buildRemoteDeployCommand(DEFAULT_VPS_DIR));
});

test('rsync real preserva arquivos exclusivos/sensíveis do destino e sincroniza código e .env.example', t => {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'croebet-rsync-real-')));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));

  const src = join(tmp, 'src');
  const dst = join(tmp, 'dst');

  // Arquivos no Mac (fonte)
  writeFile(join(src, 'package.json'), '{"name":"croebet","v":2}');
  writeFile(join(src, '.env'), 'LOCAL_SECRET=mac');
  writeFile(join(src, '.env.example'), 'EXAMPLE_ROOT=1');
  writeFile(join(src, 'apps/api/.env'), 'API_SECRET=mac');
  writeFile(join(src, 'apps/api/.env.example'), 'API_EXAMPLE=1');
  writeFile(join(src, 'apps/web/.env.local'), 'WEB_SECRET=mac');
  writeFile(join(src, 'apps/web/.env.example'), 'WEB_EXAMPLE=1');
  writeFile(join(src, 'packages/shared/src/index.ts'), 'export const shared = 1;');
  writeFile(join(src, 'node_modules/pkg/index.js'), 'mac-node-modules');
  writeFile(join(src, '.next/BUILD_ID'), 'mac-next');
  writeFile(join(src, 'apps/web/.next-validation-test/BUILD_ID'), 'mac-next-temp');
  writeFile(join(src, 'apps/api/dist/main.js'), 'mac-dist');
  writeFile(join(src, '.data/dev.txt'), 'mac-data');
  writeFile(join(src, 'shared/mac-only.txt'), 'should-not-copy');
  writeFile(join(src, 'backups/mac-dump.sql'), 'should-not-copy');
  writeFile(join(src, 'tunnel-token'), 'mac-token');
  writeFile(join(src, '.git/HEAD'), 'ref: refs/heads/mac');

  // Arquivos exclusivos/sensíveis já existentes no VPS (destino)
  writeFile(join(dst, 'package.json'), '{"name":"croebet","v":1}');
  writeFile(join(dst, 'removed-file.ts'), 'old-code-to-delete');
  writeFile(join(dst, '.git/HEAD'), 'ref: refs/heads/vps');
  writeFile(join(dst, '.production-home'), '/home/marco/croebet-production\n');
  writeFile(join(dst, '.env'), 'VPS_SECRET=keep');
  writeFile(join(dst, 'apps/api/.env'), 'VPS_API_SECRET=keep');
  writeFile(join(dst, 'apps/web/.env.local'), 'VPS_WEB_SECRET=keep');
  writeFile(join(dst, 'node_modules/vps-only.js'), 'keep');
  writeFile(join(dst, '.data/vps.txt'), 'keep');
  writeFile(join(dst, 'shared/vps-config.json'), 'keep');
  writeFile(join(dst, 'backups/vps-backup.dump'), 'keep');
  writeFile(join(dst, 'tunnel-token'), 'vps-token');
  writeFile(join(dst, 'croebet-production/shared/api.env'), 'keep');

  const result = spawnSync('rsync', ['-rlptz', '--checksum', '--delete', ...RSYNC_FILTER_ARGS, `${src}/`, `${dst}/`], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);

  // Código e exemplos foram sincronizados; packages/shared não foi excluído.
  assert.equal(readFileSync(join(dst, 'package.json'), 'utf8'), '{"name":"croebet","v":2}');
  assert.equal(readFileSync(join(dst, '.env.example'), 'utf8'), 'EXAMPLE_ROOT=1');
  assert.equal(readFileSync(join(dst, 'apps/api/.env.example'), 'utf8'), 'API_EXAMPLE=1');
  assert.equal(readFileSync(join(dst, 'apps/web/.env.example'), 'utf8'), 'WEB_EXAMPLE=1');
  assert.equal(readFileSync(join(dst, 'packages/shared/src/index.ts'), 'utf8'), 'export const shared = 1;');

  // Arquivo removido na fonte foi removido no destino (--delete).
  assert.equal(existsSync(join(dst, 'removed-file.ts')), false);

  // Arquivos sensíveis/exclusivos da fonte não foram copiados.
  assert.equal(existsSync(join(dst, '.next/BUILD_ID')), false);
  assert.equal(existsSync(join(dst, 'apps/web/.next-validation-test/BUILD_ID')), false);
  assert.equal(existsSync(join(dst, 'apps/api/dist/main.js')), false);
  assert.equal(existsSync(join(dst, 'shared/mac-only.txt')), false);
  assert.equal(existsSync(join(dst, 'backups/mac-dump.sql')), false);

  // Arquivos sensíveis/exclusivos do VPS permaneceram intactos.
  assert.equal(readFileSync(join(dst, '.git/HEAD'), 'utf8'), 'ref: refs/heads/vps');
  assert.equal(readFileSync(join(dst, '.production-home'), 'utf8'), '/home/marco/croebet-production\n');
  assert.equal(readFileSync(join(dst, '.env'), 'utf8'), 'VPS_SECRET=keep');
  assert.equal(readFileSync(join(dst, 'apps/api/.env'), 'utf8'), 'VPS_API_SECRET=keep');
  assert.equal(readFileSync(join(dst, 'apps/web/.env.local'), 'utf8'), 'VPS_WEB_SECRET=keep');
  assert.equal(readFileSync(join(dst, 'node_modules/vps-only.js'), 'utf8'), 'keep');
  assert.equal(readFileSync(join(dst, '.data/vps.txt'), 'utf8'), 'keep');
  assert.equal(readFileSync(join(dst, 'shared/vps-config.json'), 'utf8'), 'keep');
  assert.equal(readFileSync(join(dst, 'backups/vps-backup.dump'), 'utf8'), 'keep');
  assert.equal(readFileSync(join(dst, 'tunnel-token'), 'utf8'), 'vps-token');
  assert.equal(readFileSync(join(dst, 'croebet-production/shared/api.env'), 'utf8'), 'keep');
});
