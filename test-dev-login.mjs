const res = await fetch('http://127.0.0.1:8090/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ identifier: 'admin', password: 'admin' }),
  credentials: 'include',
});
const text = await res.text();
console.log('Dev login status:', res.status);
console.log('Dev login body:', text.substring(0, 500));

// Now test auth/me with the session cookie
const res2 = await fetch('http://127.0.0.1:8090/api/auth/me', {
  credentials: 'include',
});
const text2 = await res2.text();
console.log('Auth/me status:', res2.status);
console.log('Auth/me body:', text2.substring(0, 500));
