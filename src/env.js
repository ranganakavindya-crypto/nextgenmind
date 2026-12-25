// Loads .env (if there is one) before anything else reads process.env.
import fs from 'node:fs';
import path from 'node:path';
if (fs.existsSync('.env') && process.env.NODE_ENV !== 'test') process.loadEnvFile('.env');
export const PROD = process.env.NODE_ENV === 'production';
export const DATA_DIR = path.resolve(process.env.DATA_DIR || './data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
