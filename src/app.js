import './env.js';
import express from 'express';
import compression from 'compression';
import path from 'node:path';
import { MulterError } from 'multer';
import { PROD } from './env.js';
import { one } from './db.js';
import { loadUser, sameOrigin } from './auth.js';
import { html, page, publicPage } from './html.js';
import { HttpError } from './util.js';
import { discard } from './files.js';
import pub from './routes/public.js';
import home from './routes/home.js';
import courseRoutes from './routes/course.js';
import exams from './routes/exams.js';
import admin from './routes/admin.js';

export const app = express();
app.disable('x-powered-by');
if (PROD) app.set('trust proxy', 1); // Caddy or Nginx sits in front
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    'Content-Security-Policy': "default-src 'self'; frame-src https://drive.google.com https://www.youtube-nocookie.com; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'" });
  if (PROD) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});
app.use(compression());
app.use(express.static(path.resolve(import.meta.dirname, '../public'), { maxAge: PROD ? '1d' : 0 }));
app.get('/healthz', (req, res) => { one('SELECT 1'); res.send('ok'); });
app.use(sameOrigin, express.urlencoded({ extended: false, limit: '1mb', parameterLimit: 5000 }), express.json({ limit: '1mb' }), loadUser);
app.use((req, res, next) => { req.body ??= {}; if (req.user) res.set('Cache-Control', 'private, no-cache'); next(); });
app.use(pub, home, courseRoutes, exams, admin);
app.use((req, res, next) => next(new HttpError(404, 'That page does not exist.')));
app.use((err, req, res, next) => {
  discard(req.files); if (res.headersSent) return next(err);
  const known = err instanceof HttpError; const status = known ? err.status : err instanceof MulterError ? 400 : err.status || 500; if (status >= 500 && !known) console.error(err);
  const msg = known ? err.message : err.code === 'LIMIT_FILE_SIZE' ? 'That file is bigger than 20 MB. Make it smaller and try again.' : err instanceof MulterError ? 'Too many files. Try again with fewer.' : 'Something broke on our side. Try again in a minute.';
  if (/^\/attempts\/\d+\/(save|upload)$/.test(req.path)) return res.status(status).json({ error: msg });
  const body = html`<section class="panel narrow"><h1>${status === 404 ? 'Not found' : 'That did not work'}</h1><p>${msg}</p><div class="row"><a class="btn" href="${status === 402 ? '/payments' : req.user ? '/home' : '/'}"><span>${status === 402 ? 'Go to payments' : 'Go to home'}</span></a><button class="btn quiet" type="button" data-back><span>Go back</span></button></div></section>`;
  res.status(status).send(req.user ? page(req, 'Error', body) : publicPage(req, 'Error', body));
});
