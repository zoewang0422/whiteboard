// What was opened? A student's link (#12345678), the teacher's own tablet (#12345678.key), a class being reopened (#@…), or the start page.
import { $, followKeyboard } from './ui.js?v=5';
import { loadFont } from './board.js?v=5';

followKeyboard($('#app'));
loadFont('小白板');
addEventListener('hashchange', () => location.reload());                       // only links and people change it; the page itself does so silently

const [, code, key] = /^#(\d{8})(?:\.([a-z0-9]{24}))?$/.exec(location.hash) || [], [, room] = /^#@([\w-]+)$/.exec(location.hash) || [];
if (code && !key) import('./student.js?v=5').then((m) => m.start(code));
else import('./teacher.js?v=5').then((m) => (key ? m.tablet(code, key) : m.start(room)));
