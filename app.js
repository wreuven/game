const BOARD_SIZE = 8;
const START_MOVES = 30;
const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const movesEl = document.getElementById('moves');
const statusEl = document.getElementById('status');
const restartBtn = document.getElementById('restart');

const state = {
  board: [],
  selected: null,
  score: 0,
  moves: START_MOVES,
  busy: false,
  sprites: [],
  image: null,
};

const tilePx = canvas.width / BOARD_SIZE;

function setStatus(message) {
  statusEl.textContent = message;
}

function updateHud() {
  scoreEl.textContent = String(state.score);
  movesEl.textContent = String(state.moves);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function detectTiles(img) {
  const scan = document.createElement('canvas');
  scan.width = img.width;
  scan.height = img.height;
  const sctx = scan.getContext('2d', { willReadFrequently: true });
  sctx.drawImage(img, 0, 0);
  const { data, width, height } = sctx.getImageData(0, 0, img.width, img.height);
  const visited = new Uint8Array(width * height);
  const bounds = [];
  const isWhiteish = (i) => data[i] > 240 && data[i + 1] > 240 && data[i + 2] > 240;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (visited[idx]) continue;
      const di = idx * 4;
      if (isWhiteish(di)) {
        visited[idx] = 1;
        continue;
      }

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let area = 0;
      const q = [[x, y]];
      visited[idx] = 1;

      while (q.length) {
        const [cx, cy] = q.pop();
        area++;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const neighbors = [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ];

        for (const [nx, ny] of neighbors) {
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const ni = ny * width + nx;
          if (visited[ni]) continue;
          visited[ni] = 1;
          const nDi = ni * 4;
          if (!isWhiteish(nDi)) q.push([nx, ny]);
        }
      }

      const w = maxX - minX + 1;
      const h = maxY - minY + 1;
      if (area > 120000 && w > 150 && h > 150) {
        bounds.push({ x: minX, y: minY, w, h, area });
      }
    }
  }

  bounds.sort((a, b) => a.y - b.y || a.x - b.x);
  return bounds.slice(0, 24);
}

function randomSpriteIndex() {
  return Math.floor(Math.random() * state.sprites.length);
}

function boardAt(r, c) {
  return state.board[r][c];
}

function setBoard(r, c, val) {
  state.board[r][c] = val;
}

function findMatches(board = state.board) {
  const matches = new Set();

  for (let r = 0; r < BOARD_SIZE; r++) {
    let run = 1;
    for (let c = 1; c <= BOARD_SIZE; c++) {
      const prev = c - 1;
      const same = c < BOARD_SIZE && board[r][prev] !== null && board[r][c] === board[r][prev];
      if (same) run++;
      else {
        if (run >= 3) {
          for (let k = 0; k < run; k++) matches.add(`${r},${prev - k}`);
        }
        run = 1;
      }
    }
  }

  for (let c = 0; c < BOARD_SIZE; c++) {
    let run = 1;
    for (let r = 1; r <= BOARD_SIZE; r++) {
      const prev = r - 1;
      const same = r < BOARD_SIZE && board[prev][c] !== null && board[r][c] === board[prev][c];
      if (same) run++;
      else {
        if (run >= 3) {
          for (let k = 0; k < run; k++) matches.add(`${prev - k},${c}`);
        }
        run = 1;
      }
    }
  }
  return matches;
}

function collapseBoard() {
  for (let c = 0; c < BOARD_SIZE; c++) {
    let write = BOARD_SIZE - 1;
    for (let r = BOARD_SIZE - 1; r >= 0; r--) {
      const value = boardAt(r, c);
      if (value !== null) {
        setBoard(write, c, value);
        if (write !== r) setBoard(r, c, null);
        write--;
      }
    }
    while (write >= 0) {
      setBoard(write, c, randomSpriteIndex());
      write--;
    }
  }
}

function initBoard() {
  do {
    state.board = Array.from({ length: BOARD_SIZE }, () =>
      Array.from({ length: BOARD_SIZE }, () => randomSpriteIndex()),
    );
  } while (findMatches().size > 0);
  state.selected = null;
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const value = boardAt(r, c);
      const x = c * tilePx;
      const y = r * tilePx;

      ctx.fillStyle = '#162750';
      ctx.fillRect(x, y, tilePx - 1, tilePx - 1);

      if (value !== null) {
        const sprite = state.sprites[value];
        ctx.drawImage(
          state.image,
          sprite.x,
          sprite.y,
          sprite.w,
          sprite.h,
          x + 4,
          y + 4,
          tilePx - 8,
          tilePx - 8,
        );
      }

      if (state.selected && state.selected.r === r && state.selected.c === c) {
        ctx.strokeStyle = '#ffee55';
        ctx.lineWidth = 4;
        ctx.strokeRect(x + 2, y + 2, tilePx - 4, tilePx - 4);
      }
    }
  }
}

function coordsToCell(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const x = ((clientX - rect.left) / rect.width) * canvas.width;
  const y = ((clientY - rect.top) / rect.height) * canvas.height;
  return {
    r: Math.max(0, Math.min(BOARD_SIZE - 1, Math.floor(y / tilePx))),
    c: Math.max(0, Math.min(BOARD_SIZE - 1, Math.floor(x / tilePx))),
  };
}

const areAdjacent = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.c - b.c) === 1;

function swap(a, b) {
  const temp = boardAt(a.r, a.c);
  setBoard(a.r, a.c, boardAt(b.r, b.c));
  setBoard(b.r, b.c, temp);
}

async function resolveCascades() {
  let chain = 0;
  while (true) {
    const matches = findMatches();
    if (!matches.size) break;
    chain++;

    for (const key of matches) {
      const [r, c] = key.split(',').map(Number);
      setBoard(r, c, null);
    }
    state.score += matches.size * 10 * chain;
    updateHud();
    draw();
    await new Promise((r) => setTimeout(r, 140));
    collapseBoard();
    draw();
    await new Promise((r) => setTimeout(r, 140));
  }
}

async function handleTurn(target) {
  if (state.busy || state.moves <= 0) return;
  if (!state.selected) {
    state.selected = target;
    draw();
    return;
  }

  if (state.selected.r === target.r && state.selected.c === target.c) {
    state.selected = null;
    draw();
    return;
  }

  if (!areAdjacent(state.selected, target)) {
    state.selected = target;
    draw();
    return;
  }

  state.busy = true;
  swap(state.selected, target);
  draw();

  const hasMatch = findMatches().size > 0;
  if (!hasMatch) {
    await new Promise((r) => setTimeout(r, 120));
    swap(state.selected, target);
    setStatus('No match from that swap.');
  } else {
    state.moves--;
    updateHud();
    await resolveCascades();
    setStatus(state.moves > 0 ? 'Nice move!' : 'Out of moves. Press Restart.');
  }

  state.selected = null;
  state.busy = false;
  draw();
}

async function restart() {
  state.score = 0;
  state.moves = START_MOVES;
  updateHud();
  initBoard();
  draw();
  setStatus('Game started. Make a match!');
}

async function boot() {
  try {
    state.image = await loadImage('./assets/holiday-sprite-sheet.png');
    const cuts = detectTiles(state.image);
    if (cuts.length < 6) throw new Error('Not enough tile regions detected.');
    state.sprites = cuts;
    setStatus(`Loaded ${state.sprites.length} tile cuts from the uploaded image.`);
    await restart();
  } catch (error) {
    console.error(error);
    setStatus('Failed to load sprite sheet. Check assets/holiday-sprite-sheet.png');
  }
}

canvas.addEventListener('click', (e) => {
  const cell = coordsToCell(e.clientX, e.clientY);
  handleTurn(cell);
});

restartBtn.addEventListener('click', restart);
boot();
