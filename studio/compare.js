// Plain rules, no guessing. Three answers are allowed: they agree, look here, or nobody can say.
export const area = (P) => Math.abs(P.reduce((a, [x, y], i) => { const [u, v] = P[(i + 1) % P.length]; return a + x * v - u * y; }, 0)) / 2;
export const num = (s) => Number(String(s).replace(/,/g, '')); const words = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9 ]/g, '').split(' ').filter((w) => w && w !== 'ltd');
export const same = (a, b) => { const A = words(a), B = words(b); return A.length === B.length && A.every((w, i) => w === B[i] || (w[0] === B[i][0] && (w.length === 1 || B[i].length === 1))); };
export const facts = (c) => Object.keys(c.a.says).map((k) => { const x = c.a.says[k], y = c.b.says[k]; const r = !x || !y ? 'none' : k === 'Size' ? (Math.abs(num(x) - num(y)) / num(x) > 0.02 ? 'look' : 'same') : x === y ? 'same' : same(x, y) ? 'near' : 'look'; return { k, x, y, r, ax: c.a.lines[k], by: c.b.lines[k] }; });
export const WORD = { same: 'They agree', near: 'Written differently, same thing', look: 'Look here', none: 'Nobody can say' };
export const gap = (c) => num(c.b.says.Size) - num(c.a.says.Size); export const three = (c) => { const m = area(c.map), a = num(c.a.says.Size), b = num(c.b.says.Size); return { a, b, m, with: Math.abs(m - a) < Math.abs(m - b) ? 'a' : 'b' }; };
export const f = (v) => Math.round(v).toLocaleString('en-GB');
export const text = (c, size) => JSON.stringify({ case: c.id, facts: facts(c).map((x) => [x.k, x.x, x.k === 'Size' && size ? size : x.y, x.r]), measured: Math.round(area(c.map)) });
export const seal = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');
