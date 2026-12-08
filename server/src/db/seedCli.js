import { createDatabase } from './database.js';
import { ensureSeeded } from './seed.js';

const db = createDatabase();
const seeded = ensureSeeded(db);
console.log(seeded ? 'Database seeded successfully.' : 'Database already contains data.');
db.close();
