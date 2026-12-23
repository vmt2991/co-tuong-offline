// Rule tests for the single-file game in ../index.html.
// Run from the repo root with: node --test tests/rules.test.mjs
//
// The game script is extracted from index.html and run against a minimal
// DOM stub, so the tests exercise the exact code players run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

class El {
  constructor() {
    this.children = []; this.style = {}; this.textContent = ''; this._html = '';
    this.hidden = true; this.value = '15'; this.disabled = false;
    this.title = ''; this.attrs = {}; this.listeners = {};
  }
  get firstChild() { return this.children[0] || null; }
  get innerHTML() { return this._html; }
  set innerHTML(v) { this._html = v; if (v === '') this.children = []; }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }
  appendChild(c) { this.children.push(c); return c; }
  removeChild(c) {
    const i = this.children.indexOf(c);
    if (i >= 0) this.children.splice(i, 1);
    return c;
  }
  contains() { return false; }
  blur() {}
}

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

const els = {};
const sandbox = {
  console,
  setInterval, clearInterval,
  window: {},
  document: {
    activeElement: null,
    getElementById: id => els[id] ||= new El(),
    createElementNS: () => new El(),
    createElement: () => new El(),
    addEventListener: () => {},
  },
};
vm.runInNewContext(script + `
globalThis.__game = {
  generateMovesFor, isKingInCheck, allLegalMovesForColor, moveNotation,
  makeMove, resetGame, toggleClock,
  get pieces() { return pieces; }, set pieces(v) { pieces = v; },
  get history() { return history; }, set history(v) { history = v; },
  get turn() { return turn; }, set turn(v) { turn = v; },
  get gameState() { return gameState; }, set gameState(v) { gameState = v; },
  set gameOver(v) { gameOver = v; },
  set remainingMs(v) { remainingMs = v; },
  set turnStartedAt(v) { turnStartedAt = v; },
};`, sandbox);
const g = sandbox.__game;

let seq = 0;
const P = (type, color, x, y) => ({ id: 't' + (++seq), type, color, x, y });
const generals = () => [P('general', 'black', 5, 0), P('general', 'red', 3, 9)];
// Array.from: arrays created inside the vm have a different prototype,
// which assert.deepEqual would reject even when contents match.
const dests = moves => Array.from(moves, m => m.x + ',' + m.y).sort();
function setup(list) { g.pieces = list; g.history = []; }

test('thế khai cuộc: mỗi bên có 44 nước hợp lệ', () => {
  g.resetGame();
  assert.equal(g.allLegalMovesForColor('red').length, 44);
  assert.equal(g.allLegalMovesForColor('black').length, 44);
});

test('Mã bị cản chân', () => {
  const horse = P('horse', 'red', 4, 5);
  setup([...generals(), horse, P('soldier', 'red', 4, 4)]);
  // Chân trên bị chặn: mất hai nước (3,3) và (5,3)
  assert.deepEqual(dests(g.generateMovesFor(horse)),
    ['2,4', '2,6', '3,7', '5,7', '6,4', '6,6']);
});

test('Tượng bị cản mắt và không qua sông', () => {
  const elephant = P('elephant', 'red', 4, 5);
  setup([...generals(), elephant, P('soldier', 'black', 3, 6)]);
  // (2,3) và (6,3) qua sông; (2,7) bị cản mắt ở (3,6); còn (6,7)
  assert.deepEqual(dests(g.generateMovesFor(elephant)), ['6,7']);
});

test('Pháo ăn quân cần đúng một ngòi', () => {
  const cannon = P('cannon', 'red', 4, 7);
  const target = P('soldier', 'black', 4, 3);
  setup([...generals(), cannon, target]);
  assert.ok(!dests(g.generateMovesFor(cannon)).includes('4,3'),
    'không ngòi thì không ăn được');

  setup([...generals(), cannon, P('soldier', 'red', 4, 5), target]);
  const withScreen = g.generateMovesFor(cannon);
  assert.ok(withScreen.some(m => m.x === 4 && m.y === 3 && m.capture === target.id),
    'một ngòi thì ăn được');
  assert.ok(!dests(withScreen).includes('4,4'),
    'không đi thường qua ngòi');

  setup([...generals(), cannon, P('soldier', 'red', 4, 5),
         P('soldier', 'red', 4, 4), target]);
  assert.ok(!dests(g.generateMovesFor(cannon)).includes('4,3'),
    'hai ngòi thì không ăn được');
});

test('Tốt qua sông mới đi ngang', () => {
  const red = P('soldier', 'red', 4, 6);
  setup([...generals(), red]);
  assert.deepEqual(dests(g.generateMovesFor(red)), ['4,5']);
  red.y = 4;
  assert.deepEqual(dests(g.generateMovesFor(red)), ['3,4', '4,3', '5,4']);

  const black = P('soldier', 'black', 4, 3);
  setup([...generals(), black]);
  assert.deepEqual(dests(g.generateMovesFor(black)), ['4,4']);
  black.y = 5;
  assert.deepEqual(dests(g.generateMovesFor(black)), ['3,5', '4,6', '5,5']);
});

test('Tướng và Sĩ không ra khỏi cung', () => {
  const general = P('general', 'red', 3, 7);
  const advisor = P('advisor', 'red', 5, 9);
  setup([P('general', 'black', 4, 0), general, advisor]);
  assert.deepEqual(dests(g.generateMovesFor(general)), ['3,8', '4,7']);
  assert.deepEqual(dests(g.generateMovesFor(advisor)), ['4,8']);
});

test('Hai Tướng lộ mặt: nước làm lộ mặt bị cấm', () => {
  const soldier = P('soldier', 'red', 4, 5);
  setup([P('general', 'black', 4, 0), P('general', 'red', 4, 9), soldier]);
  const legal = Array.from(g.allLegalMovesForColor('red')
    .filter(m => m.pieceId === soldier.id), m => m.to.x + ',' + m.to.y);
  assert.deepEqual(legal, ['4,4'], 'Tốt chỉ được tiến, không được né ngang');
});

test('Quân bị ghim không được rời đường chiếu', () => {
  const chariot = P('chariot', 'red', 4, 5);
  setup([P('general', 'black', 5, 0), P('general', 'red', 4, 9),
         P('chariot', 'black', 4, 1), chariot]);
  const legal = Array.from(g.allLegalMovesForColor('red')
    .filter(m => m.pieceId === chariot.id), m => m.to.x + ',' + m.to.y);
  assert.ok(legal.length > 0 && legal.every(d => d.startsWith('4,')),
    'Xe Đỏ chỉ được đi dọc cột 4');
});

test('Chiếu hết và hết nước đều không còn nước hợp lệ', () => {
  // Chiếu hết: Xe chiếu cột giữa, khóa ô ngang
  setup([P('general', 'black', 4, 0), P('general', 'red', 3, 9),
         P('chariot', 'red', 4, 5), P('chariot', 'red', 3, 1),
         P('chariot', 'red', 5, 1)]);
  assert.equal(g.isKingInCheck('black'), true);
  assert.equal(g.allLegalMovesForColor('black').length, 0);

  // Hết nước (không bị chiếu): ba Xe khóa ba ô thoát
  setup([P('general', 'black', 4, 0), P('general', 'red', 3, 9),
         P('chariot', 'red', 3, 5), P('chariot', 'red', 5, 5),
         P('chariot', 'red', 0, 1)]);
  assert.equal(g.isKingInCheck('black'), false);
  assert.equal(g.allLegalMovesForColor('black').length, 0);
});

test('Hết nước là thua (không hòa)', () => {
  const xe = P('chariot', 'red', 0, 2);
  setup([P('general', 'black', 4, 0), P('general', 'red', 3, 9),
         P('chariot', 'red', 3, 5), P('chariot', 'red', 5, 5), xe]);
  g.turn = 'red'; g.gameState = 'running'; g.gameOver = false;
  g.remainingMs = { red: 900_000, black: 900_000 };
  g.turnStartedAt = Date.now();
  g.makeMove(xe, { x: 0, y: 1 });
  assert.equal(els.resultText.textContent, 'Đỏ thắng — Đen hết nước đi.');
});

test('Biên bản tiếng Việt', () => {
  g.resetGame();
  const cannon = g.pieces.find(p => p.color === 'red' && p.type === 'cannon' && p.x === 1);
  assert.equal(g.moveNotation(cannon, { x: 1, y: 7 }, { x: 4, y: 7 }), 'Pháo 8 bình 5');
  const horse = g.pieces.find(p => p.color === 'red' && p.type === 'horse' && p.x === 1);
  assert.equal(g.moveNotation(horse, { x: 1, y: 9 }, { x: 2, y: 7 }), 'Mã 8 tiến 7');
});

test('Sinh nước đi trên mảng quân truyền vào, không phụ thuộc bàn hiện tại', () => {
  const horse = P('horse', 'red', 4, 5);
  const snapshot = [...generals(), horse, P('soldier', 'red', 4, 4)];
  setup(generals()); // bàn hiện tại không có Mã lẫn quân cản chân
  assert.deepEqual(dests(g.generateMovesFor(horse, snapshot)),
    ['2,4', '2,6', '3,7', '5,7', '6,4', '6,6']);
});

test('Perft khai cuộc khớp số liệu Cờ Tướng đã biết (44 / 1920)', () => {
  g.resetGame();
  const perft = (color, depth) => {
    const moves = g.allLegalMovesForColor(color);
    if (depth === 1) return moves.length;
    let n = 0;
    const saved = g.pieces;
    for (const m of moves) {
      const snap = Array.from(saved, p => ({ ...p }))
        .filter(p => !(p.x === m.to.x && p.y === m.to.y && p.id !== m.pieceId));
      const sp = snap.find(p => p.id === m.pieceId);
      sp.x = m.to.x; sp.y = m.to.y;
      g.pieces = snap;
      n += perft(color === 'red' ? 'black' : 'red', depth - 1);
    }
    g.pieces = saved;
    return n;
  };
  assert.equal(perft('red', 1), 44);
  assert.equal(perft('red', 2), 1920);
});
