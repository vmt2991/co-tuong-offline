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
    const classes = new Set();
    this.classList = {
      toggle: (name, force) => { force ? classes.add(name) : classes.delete(name); },
      contains: name => classes.has(name),
    };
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
  setInterval, clearInterval, setTimeout, clearTimeout,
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
  generateMovesFor, isKingInCheck, allLegalMovesForColor,
  makeMove, undoMove, resetGame, toggleClock, toggleOrientation, finishMoveAnimation,
  displayCell, onPieceClick, onBoardClick,
  get pieces() { return pieces; }, set pieces(v) { pieces = v; },
  get history() { return history; }, set history(v) { history = v; },
  get turn() { return turn; }, set turn(v) { turn = v; },
  get gameState() { return gameState; }, set gameState(v) { gameState = v; },
  set gameOver(v) { gameOver = v; },
  set remainingMs(v) { remainingMs = v; },
  set turnStartedAt(v) { turnStartedAt = v; },
  get remainingMs() { return remainingMs; },
  get redAtBottom() { return redAtBottom; },
  get animating() { return animating; },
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
  g.finishMoveAnimation(); // hộp kết quả hiện khi quân thắng đáp xuống
  assert.equal(els.resultText.textContent, 'Đỏ thắng — Đen hết nước đi.');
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

function startGame() {
  g.resetGame();
  g.toggleClock();
}
const at = (color, type, x, y) =>
  g.pieces.find(p => p.color === color && p.type === type && p.x === x && p.y === y);

test('Đi lại: lùi nước thường và nước ăn quân, trả lượt', () => {
  startGame();
  assert.equal(els.undoBtn.disabled, true, 'chưa đi nước nào thì nút mờ');
  const cannon = at('red', 'cannon', 1, 7);
  g.makeMove(cannon, { x: 4, y: 7 });
  assert.equal(els.undoBtn.disabled, true, 'quân đang trượt thì khóa nút Đi lại');
  g.finishMoveAnimation();
  assert.equal(els.undoBtn.disabled, false);
  assert.equal(g.undoMove(), true);
  assert.deepEqual([cannon.x, cannon.y], [1, 7]);
  assert.equal(g.turn, 'red');
  assert.equal(g.history.length, 0);
  assert.equal(g.undoMove(), false, 'hết lịch sử thì không lùi nữa');

  // Ăn quân rồi đi lại: quân bị ăn trở lại bàn
  const xe = P('chariot', 'red', 4, 5);
  const tot = P('soldier', 'black', 4, 3);
  setup([P('general', 'black', 5, 0), P('general', 'red', 3, 9), xe, tot]);
  g.turn = 'red'; g.gameState = 'running'; g.gameOver = false;
  g.remainingMs = { red: 900_000, black: 900_000 };
  g.turnStartedAt = Date.now();
  g.makeMove(xe, { x: 4, y: 3 });
  assert.ok(!g.pieces.some(p => p.id === tot.id), 'Tốt Đen đã bị ăn');
  assert.equal(g.undoMove(), true);
  assert.ok(g.pieces.some(p => p.id === tot.id && p.x === 4 && p.y === 3),
    'Tốt Đen được trả lại đúng ô');
  assert.deepEqual([xe.x, xe.y], [4, 5]);
  assert.equal(g.turn, 'red');
});

test('Đi lại tối đa 3 hiệp (6 nước đơn) liên tiếp, cửa sổ trượt', () => {
  startGame();
  const moves = [
    ['red', 'cannon', 1, 7, 4, 7], ['black', 'cannon', 7, 2, 4, 2],
    ['red', 'horse', 1, 9, 2, 7], ['black', 'horse', 7, 0, 6, 2],
    ['red', 'soldier', 4, 6, 4, 5], ['black', 'soldier', 4, 3, 4, 4],
    ['red', 'cannon', 4, 7, 4, 6], ['black', 'cannon', 4, 2, 4, 3],
  ];
  for (const [color, type, x, y, tx, ty] of moves) {
    g.makeMove(at(color, type, x, y), { x: tx, y: ty });
  }
  assert.equal(g.history.length, 8);
  for (let i = 0; i < 6; i++) assert.equal(g.undoMove(), true, 'lùi nước ' + (i + 1));
  assert.equal(g.history.length, 2);
  assert.equal(els.undoBtn.disabled, true, 'đủ 6 nước thì nút mờ');
  assert.equal(g.undoMove(), false, 'nước thứ 7 liên tiếp bị chặn');

  // Đi một nước mới thì lại lùi được
  assert.equal(g.turn, 'red');
  g.makeMove(at('red', 'horse', 1, 9), { x: 2, y: 7 });
  g.finishMoveAnimation();
  assert.equal(els.undoBtn.disabled, false);
  assert.equal(g.undoMove(), true);
});

test('Đi lại không hoàn thời gian đã nghĩ', () => {
  startGame();
  g.makeMove(at('red', 'cannon', 1, 7), { x: 4, y: 7 });
  // Đen đã nghĩ 10 giây rồi mới bấm đi lại
  g.turnStartedAt = Date.now() - 10_000;
  assert.equal(g.undoMove(), true);
  assert.ok(g.remainingMs.black < 891_000 && g.remainingMs.black > 889_000,
    'Đen vẫn bị trừ 10 giây, còn ' + g.remainingMs.black);
  assert.equal(g.turn, 'red');
});

test('Ván kết thúc thì khóa đi lại', () => {
  const xe = P('chariot', 'red', 0, 2);
  setup([P('general', 'black', 4, 0), P('general', 'red', 3, 9),
         P('chariot', 'red', 3, 5), P('chariot', 'red', 5, 5), xe]);
  g.turn = 'red'; g.gameState = 'running'; g.gameOver = false;
  g.remainingMs = { red: 900_000, black: 900_000 };
  g.turnStartedAt = Date.now();
  g.makeMove(xe, { x: 0, y: 1 }); // Đen hết nước, ván kết thúc
  assert.equal(g.gameState, 'over');
  assert.equal(els.undoBtn.disabled, true);
  assert.equal(g.undoMove(), false);
  assert.equal(g.history.length, 1, 'lịch sử giữ nguyên');
});

test('Xoay bàn trước khi bắt đầu: hàng điều khiển luôn phía Đỏ', () => {
  g.resetGame();
  // Mặc định Đỏ ở dưới: điều khiển + đồng hồ Đỏ ở hàng dưới
  if (!g.redAtBottom) g.toggleOrientation();
  assert.ok(els.bottomTimers.children.includes(els.controls));
  assert.ok(els.bottomTimers.children.includes(els.redTimer));
  assert.ok(els.topTimers.children.includes(els.blackTimer));
  assert.equal(els.blackTimer.classList.contains('rotated'), true);
  assert.equal(els.controls.classList.contains('rotated'), false);
  assert.equal(els.rotateBtn.disabled, false);

  assert.equal(g.toggleOrientation(), true);
  assert.equal(g.redAtBottom, false);
  // Đỏ lên trên: điều khiển + đồng hồ Đỏ chuyển lên trên và xoay 180°,
  // đồng hồ Đen xuống dưới đọc xuôi
  assert.ok(els.topTimers.children.includes(els.controls));
  assert.ok(els.topTimers.children.includes(els.redTimer));
  assert.ok(els.bottomTimers.children.includes(els.blackTimer));
  assert.equal(els.controls.classList.contains('rotated'), true);
  assert.equal(els.redTimer.classList.contains('rotated'), true);
  assert.equal(els.blackTimer.classList.contains('rotated'), false);
  // Ánh xạ tọa độ hiển thị
  assert.deepEqual({ ...g.displayCell(1, 7) }, { x: 7, y: 2 });
  assert.deepEqual({ ...g.displayCell(7, 2) }, { x: 1, y: 7 });

  // Đã bắt đầu thì khóa xoay
  g.toggleClock();
  assert.equal(els.rotateBtn.disabled, true);
  assert.equal(g.toggleOrientation(), false);
  assert.equal(g.redAtBottom, false);
});

test('Bàn đã xoay: bấm đúng ô hiển thị vẫn đi đúng nước logic', () => {
  g.resetGame();
  if (g.redAtBottom) g.toggleOrientation(); // Đỏ ở trên
  g.toggleClock();
  const cannon = at('red', 'cannon', 1, 7); // hiển thị ở ô (7,2)
  g.onPieceClick(cannon);
  // Bấm tâm ô hiển thị (4,2) = ô logic (4,7): Pháo đầu
  els.boardSvg.createSVGPoint = () => ({
    x: 0, y: 0, matrixTransform: () => ({ x: 4 * 110 + 55, y: 2 * 110 + 55 }),
  });
  els.boardSvg.getScreenCTM = () => ({ inverse: () => ({}) });
  g.onBoardClick({ clientX: 0, clientY: 0 });
  assert.deepEqual([cannon.x, cannon.y], [4, 7]);
  assert.equal(g.turn, 'black');
  assert.equal(g.history.length, 1);
  // Đi lại vẫn đúng khi bàn xoay, và Làm mới giữ nguyên chiều bàn
  assert.equal(g.undoMove(), true);
  assert.deepEqual([cannon.x, cannon.y], [1, 7]);
  g.resetGame();
  assert.equal(g.redAtBottom, false, 'Làm mới giữ chiều bàn đã chọn');
  assert.equal(g.toggleOrientation(), true, 'chưa bắt đầu thì xoay lại được');
  assert.equal(g.redAtBottom, true);
});

test('Giao diện gỗ ấm: khung, dấu vị trí và đồng hồ đến lượt', () => {
  g.resetGame();
  const classes = [];
  const walk = el => {
    if (el.attrs && el.attrs.class) classes.push(el.attrs.class);
    (el.children || []).forEach(walk);
  };
  walk(els.boardSvg);
  // 14 điểm Pháo/Tốt, điểm ở mép bàn chỉ vẽ phía trong: 10*4 + 4*2 = 48 dấu
  assert.equal(classes.filter(c => c === 'position-marker').length, 48);
  assert.ok(html.includes('id="boardWood"') && html.includes('id="pieceFace"'),
    'gradient gỗ nằm trong file');
  assert.ok(!html.includes('#ded7e7'), 'không còn mặt quân tím nhạt cũ');

  g.toggleClock();
  assert.equal(els.redTimer.classList.contains('active'), true, 'lượt Đỏ sáng viền');
  assert.equal(els.blackTimer.classList.contains('active'), false);
  g.makeMove(at('red', 'cannon', 1, 7), { x: 4, y: 7 });
  assert.equal(els.redTimer.classList.contains('active'), false);
  assert.equal(els.blackTimer.classList.contains('active'), true, 'lượt Đen sáng viền');
  g.resetGame(); // dừng interval đồng hồ để tiến trình kiểm thử kết thúc
});

test('Hiệu ứng di chuyển: trượt quân, bóng ăn quân, vòng chiếu, khóa bấm', async () => {
  const classes = () => {
    const found = [];
    const walk = el => {
      if (el.attrs && el.attrs.class) found.push(el.attrs.class);
      (el.children || []).forEach(walk);
    };
    walk(els.boardSvg);
    return found;
  };

  // Ăn quân: quân tấn công trượt, quân bị ăn thành bóng mờ dần,
  // hai ô sáng đánh dấu nước vừa đi, bấm bị khóa trong lúc trượt
  const xe = P('chariot', 'red', 0, 5);
  setup([P('general', 'black', 4, 0), P('general', 'red', 3, 9), xe,
         P('soldier', 'black', 0, 3), P('chariot', 'black', 8, 0)]);
  g.turn = 'red'; g.gameState = 'running'; g.gameOver = false;
  g.remainingMs = { red: 900_000, black: 900_000 };
  g.turnStartedAt = Date.now();
  g.makeMove(xe, { x: 0, y: 3 });
  assert.equal(g.animating, true);
  assert.ok(classes().some(c => c.includes('piece-moving')), 'quân đang trượt');
  assert.ok(classes().includes('captured-ghost'), 'quân bị ăn mờ dần');
  assert.equal(classes().filter(c => c === 'last-move-square').length, 2);
  g.onPieceClick(xe); // bấm trong lúc trượt không chọn được quân
  assert.equal(classes().some(c => c === 'selected-outline'), false);

  await new Promise(r => setTimeout(r, 320));
  assert.equal(g.animating, false, 'hiệu ứng tự kết thúc');
  assert.equal(classes().some(c => c.includes('piece-moving')), false);
  assert.equal(classes().includes('captured-ghost'), false);

  // Đi lại: quân trượt ngược, quân được trả lại hiện dần
  assert.equal(g.undoMove(), true);
  assert.ok(classes().some(c => c.includes('restored-piece')), 'quân trả lại hiện dần');
  g.finishMoveAnimation();

  // Chiếu: Tướng bên bị chiếu có vòng đỏ nhấp nhịp
  const cannon = P('cannon', 'red', 3, 5);
  setup([P('general', 'black', 4, 0), P('general', 'red', 3, 9), cannon,
         P('soldier', 'black', 4, 2), P('chariot', 'black', 8, 0)]);
  g.turn = 'red'; g.gameState = 'running'; g.gameOver = false;
  g.remainingMs = { red: 900_000, black: 900_000 };
  g.turnStartedAt = Date.now();
  g.makeMove(cannon, { x: 4, y: 5 }); // Pháo chiếu qua ngòi Tốt
  g.finishMoveAnimation();
  assert.equal(g.turn, 'black');
  assert.ok(classes().includes('check-ring'), 'Tướng Đen bị chiếu có vòng đỏ');
  g.resetGame();
});

test('PWA: service worker, manifest và biểu tượng cho chơi offline', () => {
  const read = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');
  const sw = read('sw.js');
  assert.ok(sw.includes("cache.addAll(PRECACHE)"), 'lưu sẵn trang và biểu tượng');
  assert.ok(sw.includes("request.mode === 'navigate'"), 'trang chính ưu tiên mạng');
  assert.ok(sw.includes("caches.match('./index.html')"), 'mất mạng thì dùng bản đã lưu');
  assert.ok(sw.includes('skipWaiting') && sw.includes('clients.claim'),
    'bản mới kích hoạt ngay, không kẹt bản cũ');

  const manifest = JSON.parse(read('manifest.webmanifest'));
  assert.equal(manifest.display, 'standalone');
  assert.deepEqual(manifest.icons.map(i => i.sizes), ['192x192', '512x512']);
  for (const icon of manifest.icons) {
    const bytes = readFileSync(new URL('../' + icon.src, import.meta.url));
    assert.equal(bytes.subarray(1, 4).toString(), 'PNG', icon.src + ' là PNG thật');
  }

  assert.ok(html.includes('rel="manifest"'), 'trang liên kết manifest');
  assert.ok(html.includes("navigator.serviceWorker.register('sw.js')"),
    'trang đăng ký service worker');
  assert.ok(html.includes("location.protocol.startsWith('http')"),
    'mở file trực tiếp thì không đăng ký');
});
