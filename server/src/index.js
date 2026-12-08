import { createDatabase } from './db/database.js';
import { ensureCoreDefaults } from './db/seed.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT) || 4001;
const db = createDatabase();
ensureCoreDefaults(db);

const app = createApp(db);
const server = app.listen(PORT, () => {
  console.log(`PayFlow HR Server listening on http://localhost:${PORT}`);
});

process.on('SIGINT', () => {
  server.close(() => {
    db.close();
    process.exit(0);
  });
});
