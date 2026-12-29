import { spawn } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sourceRoot } from './runtime.mjs';

export const DEFAULT_VPS_TARGET = 'marco@croebet-ssh.cinecro.com.br';
export const DEFAULT_VPS_PORT = '52222';
export const DEFAULT_VPS_DIR = 'croebet';

const TARGET_PATTERN = /^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+$/;
const PORT_PATTERN = /^\d{1,5}$/;
const REMOTE_DIR_PATTERN = /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/;
const FORBIDDEN_SEGMENTS = new Set(['.', '..', 'croebet-production']);

// Ordem importa no rsync (primeira regra que casar vence).
// Diretórios exclusivos da raiz usam "/" para não excluir packages/shared/.
// Sem --delete-excluded, todo item excluído abaixo fica protegido no destino.
export const RSYNC_FILTER_ARGS = Object.freeze([
  '--include=.env.example',
  '--include=.env.*.example',
  '--exclude=.env',
  '--exclude=.env.*',
  '--exclude=.env*',
  '--exclude=/.git/',
  '--exclude=/.production-home',
  '--exclude=/croebet-production/',
  '--exclude=/shared/',
  '--exclude=/backups/',
  '--exclude=/generated_images/',
  '--exclude=tunnel-token',
  '--exclude=node_modules/',
  '--exclude=.pnpm-store/',
  '--exclude=.next/',
  '--exclude=.next-*/',
  '--exclude=out/',
  '--exclude=dist/',
  '--exclude=.data/',
  '--exclude=test-results/',
  '--exclude=playwright-report/',
  '--exclude=*.tsbuildinfo',
  '--exclude=next-env.d.ts',
  '--exclude=.DS_Store',
]);

export function parseArgs(argv) {
  let dryRun = false;
  for (const arg of argv) {
    if (arg === '--dry-run') {
      dryRun = true;
      continue;
    }
    throw new Error(`Argumento inválido: ${arg}. Use "pnpm deploy:vps" ou "pnpm deploy:vps --dry-run".`);
  }
  return { dryRun };
}

export function parseConfig(env = process.env) {
  const target = (env.CROEBET_VPS_TARGET ?? DEFAULT_VPS_TARGET).trim();
  const port = String(env.CROEBET_VPS_PORT ?? DEFAULT_VPS_PORT).trim();
  const rawDir = (env.CROEBET_VPS_DIR ?? DEFAULT_VPS_DIR).trim();

  if (!TARGET_PATTERN.test(target)) {
    throw new Error(`Destino SSH inválido: "${target}". Esperado usuario@host.`);
  }
  if (!PORT_PATTERN.test(port)) {
    throw new Error(`Porta SSH inválida: "${port}". Esperado número entre 1 e 65535.`);
  }
  const numericPort = Number(port);
  if (numericPort < 1 || numericPort > 65535) {
    throw new Error(`Porta SSH fora do intervalo válido (1-65535): "${port}".`);
  }

  const normalizedDir = rawDir.replace(/^~\//, '').replace(/\/+$/, '');
  if (!normalizedDir || !REMOTE_DIR_PATTERN.test(normalizedDir)) {
    throw new Error(`Diretório remoto inválido: "${rawDir}". Use um caminho relativo ao home (ex.: croebet).`);
  }
  const segments = normalizedDir.split('/');
  if (segments.some(segment => FORBIDDEN_SEGMENTS.has(segment) || segment.includes('croebet-production'))) {
    throw new Error(`Diretório remoto recusado por segurança: "${rawDir}". Nunca sincronize com croebet-production.`);
  }

  return { target, port, remoteDir: normalizedDir };
}

export function validateLocalProject(root = sourceRoot) {
  if (!existsSync(root)) {
    throw new Error(`Diretório local não encontrado: ${root}`);
  }
  const realRoot = realpathSync(root);
  if (realRoot.split('/').includes('croebet-production') || basename(realRoot) === 'croebet-production') {
    throw new Error('Recusado: nunca execute deploy:vps a partir de croebet-production.');
  }

  const packageJsonPath = join(realRoot, 'package.json');
  if (!existsSync(packageJsonPath)) {
    throw new Error(`package.json não encontrado em ${realRoot}. Execute na raiz da Croebet.`);
  }

  let pkg;
  try {
    pkg = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
  } catch {
    throw new Error(`Não foi possível ler package.json em ${realRoot}.`);
  }
  if (pkg?.name !== 'croebet') {
    throw new Error(`Projeto inesperado ("${pkg?.name ?? 'desconhecido'}"). Esperado "croebet".`);
  }

  const requiredPaths = [
    'pnpm-workspace.yaml',
    'scripts/production.mjs',
    'apps/web',
    'apps/api',
    'packages/shared',
  ];
  for (const rel of requiredPaths) {
    if (!existsSync(join(realRoot, rel))) {
      throw new Error(`Estrutura do projeto incompleta: "${rel}" ausente em ${realRoot}.`);
    }
  }

  return realRoot;
}

export function buildSshBaseArgs({ port, target }) {
  return ['-p', port, '-o', 'ConnectTimeout=10', target];
}

export function buildRemoteCheckCommand(remoteDir) {
  return [
    'set -e',
    `target="$HOME/${remoteDir}"`,
    'test -d "$target" || { echo "Diretório remoto não encontrado: $target" >&2; exit 20; }',
    'test -f "$target/package.json" || { echo "package.json não encontrado em: $target" >&2; exit 21; }',
    'test -d "$target/.git" || { echo "Repositório .git não encontrado em: $target (necessário para pnpm prod:deploy)." >&2; exit 22; }',
    'command -v node >/dev/null 2>&1 || { echo "node não encontrado no PATH remoto (sessão SSH não interativa)." >&2; exit 23; }',
    'command -v pnpm >/dev/null 2>&1 || { echo "pnpm não encontrado no PATH remoto (sessão SSH não interativa)." >&2; exit 24; }',
    'if [ ! -f "$HOME/croebet-production/shared/installation.json" ]; then echo "AVISO: ~/croebet-production/shared/installation.json não encontrado."; fi',
    'echo "Pré-requisitos remotos OK: $target"',
  ].join('; ');
}

export function buildRemoteDeployCommand(remoteDir) {
  return `cd "$HOME/${remoteDir}" && pnpm prod:deploy`;
}

export function buildRsyncArgs({ root, target, port, remoteDir, dryRun = false }) {
  const source = root.endsWith('/') ? root : `${root}/`;
  const destination = `${target}:${remoteDir}/`;
  const args = [
    '-rlptz',
    '--checksum',
    '--delete',
    '--itemize-changes',
    ...(dryRun ? ['--dry-run'] : []),
    '-e',
    `ssh -p ${port} -o ConnectTimeout=10`,
    ...RSYNC_FILTER_ARGS,
    source,
    destination,
  ];
  return args;
}

function defaultRunCommand(bin, args, { cwd } = {}) {
  return new Promise((done, reject) => {
    const child = spawn(bin, args, { cwd, stdio: 'inherit' });
    child.once('error', error => {
      if (error.code === 'ENOENT') {
        reject(new Error(`Comando "${bin}" não encontrado no sistema.`));
        return;
      }
      reject(new Error(`Falha ao iniciar "${bin}": ${error.message}`));
    });
    child.once('exit', (code, signal) => {
      if (code === 0) {
        done();
        return;
      }
      const detail = signal ? `sinal ${signal}` : `código ${code}`;
      reject(new Error(`"${bin}" falhou (${detail}).`));
    });
  });
}

export function checkLocalBinary(bin) {
  return new Promise((done, reject) => {
    const probe = spawn('which', [bin], { stdio: 'ignore' });
    probe.once('error', () => reject(new Error(`Não foi possível verificar disponibilidade de "${bin}".`)));
    probe.once('exit', code => {
      if (code === 0) done();
      else reject(new Error(`Binário obrigatório não encontrado: "${bin}".`));
    });
  });
}

export async function runDeploy({
  argv = process.argv.slice(2),
  env = process.env,
  root = sourceRoot,
  run = defaultRunCommand,
  checkBinary = checkLocalBinary,
  log = console.log,
} = {}) {
  const { dryRun } = parseArgs(argv);
  const config = parseConfig(env);

  log(`\n[1/4] Validando projeto local (${dryRun ? 'dry-run' : 'deploy'})...`);
  const validatedRoot = validateLocalProject(root);
  log(`OK: projeto validado em ${validatedRoot}`);
  log(`Destino: ${config.target}:${config.remoteDir}/ (SSH porta ${config.port})`);

  for (const bin of ['ssh', 'rsync']) {
    await checkBinary(bin);
  }

  log('\n[2/4] Verificando conexão SSH e pré-requisitos no VPS...');
  try {
    await run('ssh', [...buildSshBaseArgs(config), buildRemoteCheckCommand(config.remoteDir)], { cwd: validatedRoot });
  } catch (error) {
    throw new Error(`Falha na verificação SSH. Sincronização e publicação não foram iniciadas. (${error.message})`, { cause: error });
  }

  log(`\n[3/4] Sincronizando código via rsync${dryRun ? ' (simulação --dry-run)' : ''}...`);
  try {
    await run('rsync', buildRsyncArgs({ root: validatedRoot, ...config, dryRun }), { cwd: validatedRoot });
  } catch (error) {
    throw new Error(`Falha na sincronização via rsync. A publicação remota não foi iniciada. (${error.message})`, { cause: error });
  }
  log(dryRun ? 'OK: simulação do rsync concluída (nenhum arquivo remoto alterado).' : 'OK: sincronização concluída.');

  if (dryRun) {
    log('\n[4/4] Publicação remota ignorada (--dry-run).');
    log('Simulação concluída com sucesso. Nenhum deploy foi executado.');
    return { dryRun: true, config, root: validatedRoot };
  }

  log('\n[4/4] Executando pnpm prod:deploy no VPS...');
  try {
    await run('ssh', [...buildSshBaseArgs(config), buildRemoteDeployCommand(config.remoteDir)], { cwd: validatedRoot });
  } catch (error) {
    throw new Error(`Falha durante pnpm prod:deploy no VPS. Consulte a saída acima e rode "pnpm prod:status" no servidor. (${error.message})`, { cause: error });
  }

  log('\nDeploy concluído com sucesso.');
  return { dryRun: false, config, root: validatedRoot };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runDeploy().catch(error => {
    console.error(`\nERRO: ${error.message}`);
    process.exitCode = 1;
  });
}
