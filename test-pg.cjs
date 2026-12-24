const { Client } = require('pg');

async function test() {
  // Try with no password (trust auth)
  try {
    const c = new Client({ host: '127.0.0.1', port: 5432, user: 'postgres', database: 'postgres' });
    await c.connect();
    console.log('Connected as postgres (no password)');
    const r = await c.query('SELECT usename FROM pg_user');
    console.log('Users:', r.rows.map(r => r.usename));
    await c.end();
  } catch(e) {
    console.log('postgres no-password failed:', e.message);
  }

  // Try ideaven/ideaven
  try {
    const c = new Client({ host: '127.0.0.1', port: 5432, user: 'ideaven', password: 'ideaven', database: 'postgres' });
    await c.connect();
    console.log('Connected as ideaven/ideaven');
    await c.end();
  } catch(e) {
    console.log('ideaven/ideaven failed:', e.message);
  }
}
test();
