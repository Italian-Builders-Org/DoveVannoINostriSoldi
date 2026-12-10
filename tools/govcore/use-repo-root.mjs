// Site modules resolve committed snapshots from process.cwd(), as they do on
// Vercel. govcore runs from its own folder, so move to the repository root
// before any site module is imported.
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../../', import.meta.url)));
