const BOARD_SIZE = 8;
const NUM_TILE_TYPES = 7;
const START_MOVES = 30;
const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const scoreEl = document.getElementById('score');
const movesEl = document.getElementById('moves');
const statusEl = document.getElementById('status');
const restartBtn = document.getElementById('restart');
const hintBtn = document.getElementById('hint');

const state = {
  board: [],
  selected: null,
  score: 0,
  moves: START_MOVES,
  busy: false,
  allSprites: [],
  sprites: [],
  image: null,
  hintCells: null,
  hintTimer: null,
  floatingTexts: [],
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

function shuffleArray(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pickGameSprites(allSprites) {
  const count = Math.min(NUM_TILE_TYPES, allSprites.length);
  const indices = allSprites.map((_, i) => i);
  shuffleArray(indices);
  return indices.slice(0, count).map(i => allSprites[i]);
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

function findMatches(board) {
  board = board || state.board;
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

function findPossibleMove() {
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      // Try swap right
      if (c + 1 < BOARD_SIZE) {
        const temp = state.board[r][c];
        state.board[r][c] = state.board[r][c + 1];
        state.board[r][c + 1] = temp;
        if (findMatches().size > 0) {
          state.board[r][c + 1] = state.board[r][c];
          state.board[r][c] = temp;
          return [{ r, c }, { r, c: c + 1 }];
        }
        state.board[r][c + 1] = state.board[r][c];
        state.board[r][c] = temp;
      }
      // Try swap down
      if (r + 1 < BOARD_SIZE) {
        const temp = state.board[r][c];
        state.board[r][c] = state.board[r + 1][c];
        state.board[r + 1][c] = temp;
        if (findMatches().size > 0) {
          state.board[r + 1][c] = state.board[r][c];
          state.board[r][c] = temp;
          return [{ r, c }, { r: r + 1, c }];
        }
        state.board[r + 1][c] = state.board[r][c];
        state.board[r][c] = temp;
      }
    }
  }
  return null;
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
  let attempts = 0;
  do {
    state.board = Array.from({ length: BOARD_SIZE }, () =>
      Array.from({ length: BOARD_SIZE }, () => randomSpriteIndex()),
    );
    attempts++;
    if (attempts > 1000) break;
  } while (findMatches().size > 0 || !findPossibleMove());
  state.selected = null;
  clearHint();
}

// --- Animation helpers ---

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeInOutQuad(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function animate(duration, onFrame) {
  return new Promise(resolve => {
    const start = performance.now();
    function frame(now) {
      const elapsed = now - start;
      const t = Math.min(elapsed / duration, 1);
      onFrame(easeInOutQuad(t));
      if (t < 1) requestAnimationFrame(frame);
      else resolve();
    }
    requestAnimationFrame(frame);
  });
}

// --- Drawing ---

function drawTile(r, c, value, offsetX, offsetY, scale, alpha) {
  offsetX = offsetX || 0;
  offsetY = offsetY || 0;
  scale = scale !== undefined ? scale : 1;
  alpha = alpha !== undefined ? alpha : 1;

  const x = c * tilePx + offsetX;
  const y = r * tilePx + offsetY;
  const pad = 4;
  const size = tilePx - pad * 2;

  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#162750';
  ctx.fillRect(x, y, tilePx - 1, tilePx - 1);

  if (value !== null) {
    const sprite = state.sprites[value];
    const cx = x + tilePx / 2;
    const cy = y + tilePx / 2;
    const drawSize = size * scale;
    ctx.drawImage(
      state.image,
      sprite.x, sprite.y, sprite.w, sprite.h,
      cx - drawSize / 2, cy - drawSize / 2, drawSize, drawSize,
    );
  }
  ctx.globalAlpha = 1;
}

function drawBoard(overrides) {
  overrides = overrides || {};
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const key = `${r},${c}`;
      if (overrides[key]) continue; // drawn separately
      const value = boardAt(r, c);
      drawTile(r, c, value, 0, 0, 1, 1);
    }
  }

  // Draw overrides (animated tiles)
  for (const key in overrides) {
    const o = overrides[key];
    drawTile(o.r, o.c, o.value, o.offsetX || 0, o.offsetY || 0, o.scale !== undefined ? o.scale : 1, o.alpha !== undefined ? o.alpha : 1);
  }

  // Selection highlight
  if (state.selected) {
    const sx = state.selected.c * tilePx;
    const sy = state.selected.r * tilePx;
    ctx.strokeStyle = '#ffee55';
    ctx.lineWidth = 4;
    ctx.strokeRect(sx + 2, sy + 2, tilePx - 4, tilePx - 4);
  }

  // Hint highlight
  if (state.hintCells) {
    const now = performance.now();
    const pulse = 0.5 + 0.5 * Math.sin(now / 200);
    ctx.strokeStyle = `rgba(100, 255, 100, ${0.4 + pulse * 0.6})`;
    ctx.lineWidth = 3;
    for (const cell of state.hintCells) {
      const hx = cell.c * tilePx;
      const hy = cell.r * tilePx;
      ctx.strokeRect(hx + 2, hy + 2, tilePx - 4, tilePx - 4);
    }
  }

  // Floating score texts
  drawFloatingTexts();
}

function draw() {
  drawBoard();
}

// --- Floating score popups ---

function addFloatingText(text, r, c) {
  state.floatingTexts.push({
    text,
    x: c * tilePx + tilePx / 2,
    y: r * tilePx + tilePx / 2,
    startY: r * tilePx + tilePx / 2,
    alpha: 1,
    born: performance.now(),
    duration: 800,
  });
}

function drawFloatingTexts() {
  const now = performance.now();
  state.floatingTexts = state.floatingTexts.filter(ft => {
    const t = (now - ft.born) / ft.duration;
    if (t >= 1) return false;
    ft.y = ft.startY - t * 60;
    ft.alpha = 1 - t;
    ctx.save();
    ctx.globalAlpha = ft.alpha;
    ctx.fillStyle = '#ffee55';
    ctx.font = 'bold 20px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 4;
    ctx.fillText(ft.text, ft.x, ft.y);
    ctx.restore();
    return true;
  });
  if (state.floatingTexts.length > 0) {
    requestAnimationFrame(() => draw());
  }
}

// --- Hint system ---

function clearHint() {
  state.hintCells = null;
  if (state.hintTimer) {
    clearTimeout(state.hintTimer);
    state.hintTimer = null;
  }
}

function showHint() {
  if (state.busy) return;
  const move = findPossibleMove();
  if (!move) {
    setStatus('No moves available! Shuffling...');
    shuffleBoard();
    return;
  }
  state.hintCells = move;
  draw();
  // Animate the hint pulsing for 2 seconds
  const startTime = performance.now();
  function pulseHint() {
    if (!state.hintCells) return;
    if (performance.now() - startTime > 2000) {
      clearHint();
      draw();
      return;
    }
    draw();
    requestAnimationFrame(pulseHint);
  }
  requestAnimationFrame(pulseHint);
}

// --- Animations ---

async function animateSwap(a, b) {
  const aVal = boardAt(a.r, a.c);
  const bVal = boardAt(b.r, b.c);
  const dx = (b.c - a.c) * tilePx;
  const dy = (b.r - a.r) * tilePx;

  await animate(200, (t) => {
    const overrides = {};
    overrides[`${a.r},${a.c}`] = { r: a.r, c: a.c, value: aVal, offsetX: dx * t, offsetY: dy * t };
    overrides[`${b.r},${b.c}`] = { r: b.r, c: b.c, value: bVal, offsetX: -dx * t, offsetY: -dy * t };
    drawBoard(overrides);
  });
}

async function animateMatchClear(matchSet) {
  const cells = [...matchSet].map(k => {
    const [r, c] = k.split(',').map(Number);
    return { r, c, value: boardAt(r, c) };
  });

  // Calculate center of matched cells for floating text
  let avgR = 0, avgC = 0;
  cells.forEach(cell => { avgR += cell.r; avgC += cell.c; });
  avgR /= cells.length;
  avgC /= cells.length;

  await animate(250, (t) => {
    const overrides = {};
    for (const cell of cells) {
      overrides[`${cell.r},${cell.c}`] = {
        r: cell.r, c: cell.c, value: cell.value,
        scale: 1 - t * 0.5,
        alpha: 1 - t,
      };
    }
    drawBoard(overrides);
  });

  return { avgR, avgC };
}

async function animateCollapse() {
  // Record where each tile needs to fall from
  const falls = [];
  for (let c = 0; c < BOARD_SIZE; c++) {
    let write = BOARD_SIZE - 1;
    for (let r = BOARD_SIZE - 1; r >= 0; r--) {
      const value = boardAt(r, c);
      if (value !== null) {
        if (write !== r) {
          falls.push({ fromR: r, toR: write, c, value });
        }
        write--;
      }
    }
    // New tiles fall from above
    let fromAbove = -1;
    while (write >= 0) {
      falls.push({ fromR: fromAbove, toR: write, c, value: randomSpriteIndex(), isNew: true });
      fromAbove--;
      write--;
    }
  }

  if (falls.length === 0) return;

  // Apply the collapse to the board first
  const newBoard = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(null));
  for (const fall of falls) {
    newBoard[fall.toR][fall.c] = fall.value;
  }
  // Copy non-moving tiles
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (newBoard[r][c] === null) {
        newBoard[r][c] = boardAt(r, c);
      }
    }
  }
  state.board = newBoard;

  // Animate the falling
  await animate(300, (t) => {
    const overrides = {};
    for (const fall of falls) {
      const startY = fall.fromR * tilePx;
      const endY = fall.toR * tilePx;
      const currentY = lerp(startY, endY, t);
      overrides[`${fall.toR},${fall.c}`] = {
        r: 0, c: fall.c, value: fall.value,
        offsetX: 0, offsetY: currentY,
      };
    }
    drawBoard(overrides);
  });
  draw();
}

// --- Core game logic ---

async function resolveCascades() {
  let chain = 0;
  while (true) {
    const matches = findMatches();
    if (!matches.size) break;
    chain++;

    const { avgR, avgC } = await animateMatchClear(matches);

    const points = matches.size * 10 * chain;
    state.score += points;
    addFloatingText(`+${points}`, avgR, avgC);
    if (chain > 1) {
      addFloatingText(`${chain}x Combo!`, avgR - 1, avgC);
    }
    updateHud();

    for (const key of matches) {
      const [r, c] = key.split(',').map(Number);
      setBoard(r, c, null);
    }

    await animateCollapse();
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

function swapBoard(a, b) {
  const temp = boardAt(a.r, a.c);
  setBoard(a.r, a.c, boardAt(b.r, b.c));
  setBoard(b.r, b.c, temp);
}

async function shuffleBoard() {
  state.busy = true;
  let attempts = 0;
  do {
    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const rr = Math.floor(Math.random() * BOARD_SIZE);
        const cc = Math.floor(Math.random() * BOARD_SIZE);
        const temp = state.board[r][c];
        state.board[r][c] = state.board[rr][cc];
        state.board[rr][cc] = temp;
      }
    }
    // Clear any initial matches
    while (findMatches().size > 0) {
      const matches = findMatches();
      for (const key of matches) {
        const [r, c] = key.split(',').map(Number);
        setBoard(r, c, randomSpriteIndex());
      }
    }
    attempts++;
  } while (!findPossibleMove() && attempts < 100);

  draw();
  setStatus('Board shuffled! Keep going!');
  state.busy = false;
}

async function handleTurn(target) {
  if (state.busy || state.moves <= 0) return;
  clearHint();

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
  const sel = state.selected;
  state.selected = null;

  // Animate swap
  await animateSwap(sel, target);
  swapBoard(sel, target);
  draw();

  const hasMatch = findMatches().size > 0;
  if (!hasMatch) {
    // Animate swap back
    await animateSwap(sel, target);
    swapBoard(sel, target);
    draw();
    setStatus('No match from that swap.');
  } else {
    state.moves--;
    updateHud();
    await resolveCascades();

    // Check for remaining moves
    if (!findPossibleMove()) {
      setStatus('No moves left! Shuffling...');
      await shuffleBoard();
    } else if (state.moves > 0) {
      setStatus('Nice move!');
    } else {
      setStatus('Out of moves! Final score: ' + state.score);
    }
  }

  state.busy = false;
  draw();
}

async function restart() {
  state.score = 0;
  state.moves = START_MOVES;
  state.floatingTexts = [];
  updateHud();
  state.sprites = pickGameSprites(state.allSprites);
  initBoard();
  draw();
  setStatus('Game started. Make a match!');
}

async function boot() {
  try {
    state.image = await loadImage('./assets/holiday-sprite-sheet.png');
    const cuts = detectTiles(state.image);
    if (cuts.length < 6) throw new Error('Not enough tile regions detected.');
    state.allSprites = cuts;
    state.sprites = pickGameSprites(cuts);
    setStatus(`Loaded ${cuts.length} tiles, using ${state.sprites.length} types. Let's play!`);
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
hintBtn.addEventListener('click', showHint);
boot();
