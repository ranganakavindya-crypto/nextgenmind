import { app } from './app.js';
import { db, one } from './db.js';
import { sweepAttempts } from './grading.js';
import { zoomReady } from './zoom.js';

const port = Number(process.env.PORT) || 3000;
const server = app.listen(port, () => {
  console.log(`NextGen Minds LMS is running at http://localhost:${port}  (Zoom automation: ${zoomReady ? 'on' : 'off'})`);
  if (!one("SELECT 1 FROM users WHERE role='admin'")) console.log('There is no admin yet. Run "npm run setup" (real) or "npm run demo" (sample data).');
});
setInterval(sweepAttempts, 30000); // collects exam papers when time runs out
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(() => { db.close(); process.exit(0); }); setTimeout(() => process.exit(0), 5000).unref(); });
