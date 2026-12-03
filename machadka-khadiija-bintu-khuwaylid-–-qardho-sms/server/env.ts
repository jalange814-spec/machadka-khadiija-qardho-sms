/**
 * Loads environment variables before any module reads them. Import this first
 * in every server module that reads process.env at load time (imports run
 * before the importing module's own code).
 *
 * Neon writes its variables to .env.local (neon deploy / neon env pull); .env may
 * hold the rest. Values already in the environment (e.g. on Render) win.
 */
import dotenv from 'dotenv';

dotenv.config({ path: ['.env.local', '.env'], quiet: true });
