// Runs src/sitemap/cli.ts with Vite's module runner, which resolves the workspace packages as the
// app does: plain node cannot load them (imports without `.ts`, `.tsx` in the router).
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const cli = fileURLToPath(new URL('../src/sitemap/cli.ts', import.meta.url));
await runnerImport(cli, { configFile: false, logLevel: 'error' });
