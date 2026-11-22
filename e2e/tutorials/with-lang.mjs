// Run a command with TUTO_LANG set, on any OS:  node tutorials/with-lang.mjs en <command> [args…]
import { spawnSync } from 'node:child_process';

const [lang, cmd, ...args] = process.argv.slice(2);
const res = spawnSync(cmd, args, { stdio: 'inherit', shell: true, env: { ...process.env, TUTO_LANG: lang } });
process.exit(res.status ?? 1);
