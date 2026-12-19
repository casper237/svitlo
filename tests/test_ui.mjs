// Тести функцій сторінки. Запуск: node tests/test_ui.mjs
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const src = readFileSync(new URL('../svitlo-ui.js', import.meta.url), 'utf8');

// дістати функцію зі сторінки за назвою (вона живе всередині загальної обгортки)
function pick(name) {
  const start = src.indexOf('function ' + name + '(');
  assert.ok(start >= 0, 'немає функції ' + name);
  let depth = 0, i = src.indexOf('{', start);
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) break;
  }
  return new Function('return ' + src.slice(start, i + 1))();
}

const newerVer = pick('newerVer');
// оновлення пропонуємо лише на новішу версію
assert.equal(newerVer('1.4.0', '1.3.5'), true);
assert.equal(newerVer('1.3.5', '1.4.0'), false);      // локальна версія новіша за випущену
assert.equal(newerVer('1.4.0', '1.4.0'), false);
assert.equal(newerVer('1.10.0', '1.9.9'), true);      // числа, а не рядки
assert.equal(newerVer('1.9.9', '1.10.0'), false);
assert.equal(newerVer('2.0', '1.9.9'), true);
assert.equal(newerVer('1.4', '1.4.0'), false);
assert.equal(newerVer('1.4.1', '1.4'), true);
assert.equal(newerVer('', '1.4.0'), false);
assert.equal(newerVer(undefined, '1.4.0'), false);

// сторінка звертається лише до тих налаштувань, які є в прошивці
const grab = f => [...readFileSync(new URL(f, import.meta.url), 'utf8').matchAll(/^\s+name: "([^"]+)"/gm)].map(m => m[1]);
const prod = new Set(grab('../svitlo.yaml'));
// додаткові показники сторінка показує лише тоді, коли прошивка їх має; у звичайній їх немає
const extra = ['Збірка (build)', 'Температура чипа (chip)', 'Час роботи (uptime)', 'Вільна RAM',
  'Циклів сну (naps)', 'Причина перезапуску (reset)', 'Журнал розряду 1 (dlog1)', 'Журнал розряду 2 (dlog2)', 'Журнал розряду 3 (dlog3)',
  'Журнал подій 1 (ev1)', 'Журнал подій 2 (ev2)', 'Журнал подій 3 (ev3)'];
for (const n of extra) assert.ok(!prod.has(n), 'назва «' + n + '» не має бути у звичайній прошивці');
const names = new Set([...prod, ...extra]);
const used = [...src.matchAll(/'(?:switch|number|text|select|button|sensor|text_sensor|binary_sensor|update)\/([^']+)'/g)].map(m => m[1]);
assert.ok(used.length > 20, 'не знайдено список налаштувань сторінки');
for (const n of used) assert.ok(names.has(n), 'сторінка просить «' + n + '», а в прошивці такого немає');

console.log('ui: ok, ' + used.length + ' entity names matched');
