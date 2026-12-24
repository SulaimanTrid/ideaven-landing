const res1 = await fetch('http://localhost:3000/login');
const text1 = await res1.text();
console.log('Web login page:', res1.status, text1.substring(0, 200));

const res2 = await fetch('http://127.0.0.1:8090/api/auth/me', { credentials: 'include' });
const text2 = await res2.text();
console.log('API auth/me:', res2.status, text2.substring(0, 200));
