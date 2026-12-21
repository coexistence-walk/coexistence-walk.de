import { spawn } from 'node:child_process';
import readline from 'node:readline';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

export function createLocalD1Database(sqliteFilePath = ':memory:') {
  const migrationFile = path.join(ROOT, 'migrations', '0001_registrations_2027.sql');
  const bridgeFile = path.join(ROOT, 'tools', 'd1-sqlite-bridge.py');
  const proc = spawn('python3', [bridgeFile, sqliteFilePath, migrationFile], {
    stdio: ['pipe', 'pipe', 'inherit']
  });

  let nextId = 1;
  const pending = new Map();

  const rl = readline.createInterface({ input: proc.stdout });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    const msg = JSON.parse(line);
    const waiter = pending.get(msg.id);
    if (!waiter) return;
    pending.delete(msg.id);
    if (msg.ok) waiter.resolve(msg.result);
    else waiter.reject(new Error(msg.error));
  });

  function sendRpc(op, sql, params) {
    return new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      proc.stdin.write(JSON.stringify({ id, op, sql, params }) + '\n');
    });
  }

  return {
    prepare(sql) {
      let boundParams = [];
      const stmt = {
        bind(...args) {
          boundParams = args.map((v) => (v === undefined ? null : v));
          return stmt;
        },
        first() {
          return sendRpc('first', sql, boundParams);
        },
        all() {
          return sendRpc('all', sql, boundParams);
        },
        run() {
          return sendRpc('run', sql, boundParams);
        }
      };
      return stmt;
    },
    _queryRaw(sql, params = []) {
      return sendRpc('raw_dump', sql, params);
    },
    close() {
      rl.close();
      proc.stdin.end();
      proc.kill();
    }
  };
}

