<<<<<<< HEAD
const canvas = document.getElementById('puzzleCanvas');
const ctx = canvas.getContext('2d');
const messageEl = document.getElementById('message');

// 1. URLパラメータから分割数(grid)を取得
const urlParams = new URLSearchParams(window.location.search);
const gridParam = urlParams.get('grid') || '2*2';

// "4*4" や "3*3" を分解して COLS, ROWS にセット
const [colsParsed, rowsParsed] = gridParam.split('*').map(Number);
const COLS = colsParsed || 2;
const ROWS = rowsParsed || 2;

// 画面上の h1 タイトルを分割数に合わせて動的に更新
const h1El = document.getElementById('puzzleTitle') || document.querySelector('h1');
if (h1El) {
  h1El.textContent = `ジグソーパズル (${COLS}×${ROWS})`;
}

// Canvasサイズとパズル設定
canvas.width = 1000;
canvas.height = 600;

const PUZZLE_WIDTH = 480;
const PUZZLE_HEIGHT = 320;

const frameOffsetX = (canvas.width - PUZZLE_WIDTH) / 2;
const frameOffsetY = (canvas.height - PUZZLE_HEIGHT) / 2;
const frameCenterX = canvas.width / 2;
const frameCenterY = canvas.height / 2;

// 分割数に応じたピースサイズの計算
const pieceWidth = PUZZLE_WIDTH / COLS;
const pieceHeight = PUZZLE_HEIGHT / ROWS;
const SNAP_DISTANCE = 30;
const SNAP_ANGLE_TOLERANCE = 15;   // 自動はめ込みを許可する角度誤差(度)

// ホールド／リリース操作の設定（完全クリックレス）
const HOLD_DWELL_MS = 800;         // ピースを掴むまでの静止/ホバー時間(ms)
const RELEASE_DWELL_MS = 800;      // ピースを離すまでの静止時間(ms)
const RELEASE_GAUGE_DELAY_MS = 80; // 移動直後のちらつき防止用ディレイ(ms)
const STILL_RADIUS = 8;            // 「カーソルが止まっている」とみなす許容範囲(px)
const MOVE_ACTIVATE_RADIUS = 10;   // 掴んだ直後に誤って離さないための最低移動距離(px)
const RELEASE_REARM_RADIUS = 14;   // 離した直後に同じ位置で再ホールドしないための移動距離(px)

let pieces = [];
let selectedPiece = null;
let dragOffsetX = 0;
let dragOffsetY = 0;

let cursorPos = null;
let hoverPiece = null;
let hoverStartTime = 0;
let holdOriginPos = null;
let hasMovedSinceHold = false;
let stillAnchorPos = null;
let stillStartTime = 0;
let releaseGuardPos = null;
let rafId = null;

// マイコン（Web Serial）連携用の状態（フレーム回転）
let serialPort = null;
let serialReader = null;
let serialBuffer = '';
let cumulativeSerialAngle = 0;
let frameAngle = 0;

// 2. ランダム画像の読み込み
const randomImages = [
  'https://picsum.photos/id/1015/600/400',
  'https://picsum.photos/id/1018/600/400',
  'https://picsum.photos/id/1025/600/400',
  'https://picsum.photos/id/1039/600/400',
  'https://picsum.photos/id/1043/600/400'
];

const img = new Image();
img.src = randomImages[Math.floor(Math.random() * randomImages.length)];
img.crossOrigin = 'Anonymous';

img.onload = () => {
  initPuzzle();
  draw();
};

function generateEdges(rows, cols) {
  let hEdges = [];
  for (let r = 0; r <= rows; r++) {
    hEdges[r] = [];
    for (let c = 0; c < cols; c++) {
      if (r === 0 || r === rows) {
        hEdges[r][c] = 0;
      } else {
        hEdges[r][c] = Math.random() < 0.5 ? 1 : -1;
      }
    }
  }

  let vEdges = [];
  for (let r = 0; r < rows; r++) {
    vEdges[r] = [];
    for (let c = 0; c <= cols; c++) {
      if (c === 0 || c === cols) {
        vEdges[r][c] = 0;
      } else {
        vEdges[r][c] = Math.random() < 0.5 ? 1 : -1;
      }
    }
  }

  return { hEdges, vEdges };
}

// パズルの初期化
function initPuzzle() {
  pieces = [];
  const { hEdges, vEdges } = generateEdges(ROWS, COLS);

  // 90度単位の角度リスト
  const angles = [0, 90, 180, 270];

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const sx = c * pieceWidth;
      const sy = r * pieceHeight;
      const correctX = frameOffsetX + sx;
      const correctY = frameOffsetY + sy;

      const { x: initX, y: initY } = getRandomOutsidePosition();
      const randomAngle = angles[Math.floor(Math.random() * angles.length)];

      const edges = [
        -hEdges[r][c],
        vEdges[r][c + 1],
        hEdges[r + 1][c],
        -vEdges[r][c]
      ];

      pieces.push({
        row: r,
        col: c,
        sx: sx,
        sy: sy,
        x: initX,
        y: initY,
        angle: randomAngle,
        correctX: correctX,
        correctY: correctY,
        edges: edges,
        isLocked: false
      });
    }
  }
}

function getRandomOutsidePosition() {
  const zone = Math.floor(Math.random() * 4);
  let x, y;

  switch (zone) {
    case 0:
      x = Math.random() * (canvas.width - pieceWidth);
      y = Math.random() * Math.max(0, frameOffsetY - pieceHeight);
      break;
    case 1:
      x = Math.random() * (canvas.width - pieceWidth);
      y = frameOffsetY + PUZZLE_HEIGHT + Math.random() * Math.max(0, canvas.height - (frameOffsetY + PUZZLE_HEIGHT) - pieceHeight);
      break;
    case 2:
      x = Math.random() * Math.max(0, frameOffsetX - pieceWidth);
      y = Math.random() * (canvas.height - pieceHeight);
      break;
    case 3:
      x = frameOffsetX + PUZZLE_WIDTH + Math.random() * Math.max(0, canvas.width - (frameOffsetX + PUZZLE_WIDTH) - pieceWidth);
      y = Math.random() * (canvas.height - pieceHeight);
      break;
  }

  x = Math.max(0, Math.min(x, canvas.width - pieceWidth));
  y = Math.max(0, Math.min(y, canvas.height - pieceHeight));

  return { x, y };
}

function drawEdge(ctx, x1, y1, x2, y2, tabType) {
  if (tabType === 0) {
    ctx.lineTo(x2, y2);
    return;
  }

  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);

  const nx = (-dy / length) * tabType;
  const ny = (dx / length) * tabType;

  const tabSize = length * 0.2;

  const p = (u, v) => ({
    x: x1 + dx * u + nx * v * tabSize,
    y: y1 + dy * u + ny * v * tabSize
  });

  const base1 = p(0.35, 0);
  ctx.lineTo(base1.x, base1.y);

  const cp1 = p(0.35, 0.6);
  const cp2 = p(0.40, 1.0);
  const top = p(0.50, 1.0);
  const cp3 = p(0.60, 1.0);
  const cp4 = p(0.65, 0.6);
  const base2 = p(0.65, 0);

  ctx.bezierCurveTo(cp1.x, cp1.y, cp2.x, cp2.y, top.x, top.y);
  ctx.bezierCurveTo(cp3.x, cp3.y, cp4.x, cp4.y, base2.x, base2.y);

  ctx.lineTo(x2, y2);
}

function createPiecePath(ctx, x, y, w, h, edges) {
  ctx.beginPath();
  ctx.moveTo(x, y);

  drawEdge(ctx, x, y, x + w, y, edges[0]);
  drawEdge(ctx, x + w, y, x + w, y + h, edges[1]);
  drawEdge(ctx, x + w, y + h, x, y + h, edges[2]);
  drawEdge(ctx, x, y + h, x, y, edges[3]);

  ctx.closePath();
}

// 円形カウントダウンゲージを描画
function drawDwellGauge(pos, progress, color, label) {
  const radius = 22;
  const clamped = Math.max(0, Math.min(1, progress));

  ctx.save();

  // 背景の円と半透明プレート
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.stroke();

  // 進捗アーク（12時方向から時計回り）
  if (clamped > 0) {
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamped);
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  // ラベル（「掴む」「離す」）
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#222';
  ctx.fillText(label, pos.x, pos.y);

  ctx.restore();
}

// 1ピースを描画する共通ヘルパー
function drawPiece(p, isHeld, isHovered) {
  ctx.save();

  const centerX = p.x + pieceWidth / 2;
  const centerY = p.y + pieceHeight / 2;

  ctx.translate(centerX, centerY);
  ctx.rotate((p.angle * Math.PI) / 180);
  ctx.translate(-centerX, -centerY);

  if (isHeld) {
    ctx.shadowColor = 'rgba(25, 118, 210, 0.35)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
  }

  // 1. パズル形状で切り抜き
  createPiecePath(ctx, p.x, p.y, pieceWidth, pieceHeight, p.edges);
  ctx.clip();

  // 2. 元画像の描画
  ctx.drawImage(
    img,
    p.x - p.sx,
    p.y - p.sy,
    PUZZLE_WIDTH,
    PUZZLE_HEIGHT
  );

  // 3. 輪郭線の描画
  ctx.restore();
  ctx.save();

  ctx.translate(centerX, centerY);
  ctx.rotate((p.angle * Math.PI) / 180);
  ctx.translate(-centerX, -centerY);

  createPiecePath(ctx, p.x, p.y, pieceWidth, pieceHeight, p.edges);
  if (p.isLocked) {
    ctx.strokeStyle = '#4CAF50';
    ctx.lineWidth = 2;
  } else if (isHeld) {
    ctx.strokeStyle = '#1976D2';
    ctx.lineWidth = 3;
  } else if (isHovered) {
    ctx.strokeStyle = '#2196F3';
    ctx.lineWidth = 2.5;
  } else {
    ctx.strokeStyle = '#333';
    ctx.lineWidth = 1.5;
  }
  ctx.stroke();

  ctx.restore();
}

// フレームが回転することを示す回転矢印ガイドを描画
function drawFrameRotationGuides() {
  const guideRadius = PUZZLE_WIDTH / 2 + 28;
  const arcs = [
    { start: -Math.PI * 0.12, end: Math.PI * 0.12 },
    { start: Math.PI * 0.88, end: Math.PI * 1.12 }
  ];

  ctx.save();
  ctx.strokeStyle = 'rgba(33, 150, 243, 0.45)';
  ctx.fillStyle = 'rgba(33, 150, 243, 0.45)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';

  arcs.forEach(({ start, end }) => {
    ctx.beginPath();
    ctx.arc(frameCenterX, frameCenterY, guideRadius, start, end);
    ctx.stroke();

    // 終点側に矢じりを描画
    const ex = frameCenterX + guideRadius * Math.cos(end);
    const ey = frameCenterY + guideRadius * Math.sin(end);
    const tx = -Math.sin(end);
    const ty = Math.cos(end);
    const nx = Math.cos(end);
    const ny = Math.sin(end);
    const h = 9;

    ctx.beginPath();
    ctx.moveTo(ex + tx * h, ey + ty * h);
    ctx.lineTo(ex - tx * 0.4 * h + nx * 0.65 * h, ey - ty * 0.4 * h + ny * 0.65 * h);
    ctx.lineTo(ex - tx * 0.4 * h - nx * 0.65 * h, ey - ty * 0.4 * h - ny * 0.65 * h);
    ctx.closePath();
    ctx.fill();
  });

  ctx.restore();
}

// 描画処理
function draw(now = performance.now()) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // 外枠
  ctx.strokeStyle = '#ccc';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, canvas.width, canvas.height);

  // 回転するフレーム（受け皿 ＋ ガイド線 ＋ 固定済みピース）
  ctx.save();
  ctx.translate(frameCenterX, frameCenterY);
  ctx.rotate((frameAngle * Math.PI) / 180);
  ctx.translate(-frameCenterX, -frameCenterY);

  drawFrameRotationGuides();

  // パズル受け皿
  ctx.fillStyle = '#eaeaea';
  ctx.fillRect(frameOffsetX, frameOffsetY, PUZZLE_WIDTH, PUZZLE_HEIGHT);
  ctx.strokeStyle = '#bdbdbd';
  ctx.lineWidth = 2;
  ctx.strokeRect(frameOffsetX, frameOffsetY, PUZZLE_WIDTH, PUZZLE_HEIGHT);

  // 受け皿のガイド線
  pieces.forEach(p => {
    ctx.save();
    createPiecePath(ctx, p.correctX, p.correctY, pieceWidth, pieceHeight, p.edges);
    ctx.strokeStyle = '#d0d0d0';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  });

  // 固定済みピースはフレームと一緒に回転する
  pieces.forEach(p => {
    if (p.isLocked) {
      drawPiece(p, false, false);
    }
  });

  ctx.restore();

  // 未固定ピースの描画
  pieces.forEach(p => {
    if (!p.isLocked) {
      drawPiece(p, p === selectedPiece, p === hoverPiece && !selectedPiece);
    }
  });

  // カーソル位置のカウントダウンゲージ描画
  if (cursorPos) {
    if (!selectedPiece && hoverPiece) {
      const progress = (now - hoverStartTime) / HOLD_DWELL_MS;
      drawDwellGauge(cursorPos, progress, '#2196F3', '掴む');
    } else if (selectedPiece && hasMovedSinceHold && stillAnchorPos) {
      const elapsed = now - stillStartTime;
      if (elapsed >= RELEASE_GAUGE_DELAY_MS) {
        const progress = (elapsed - RELEASE_GAUGE_DELAY_MS) / (RELEASE_DWELL_MS - RELEASE_GAUGE_DELAY_MS);
        drawDwellGauge(cursorPos, progress, '#FF9800', '離す');
      }
    }
  }
}

// --- イベント制御 ---

function getMousePos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) * canvas.width) / rect.width,
    y: ((e.clientY - rect.top) * canvas.height) / rect.height
  };
}

function findTopPieceAt(pos) {
  for (let i = pieces.length - 1; i >= 0; i--) {
    const p = pieces[i];
    if (!p.isLocked &&
        pos.x >= p.x - 10 && pos.x <= p.x + pieceWidth + 10 &&
        pos.y >= p.y - 10 && pos.y <= p.y + pieceHeight + 10) {
      return p;
    }
  }
  return null;
}

function resetInteractionState() {
  selectedPiece = null;
  hoverPiece = null;
  hoverStartTime = 0;
  holdOriginPos = null;
  hasMovedSinceHold = false;
  stillAnchorPos = null;
  stillStartTime = 0;
  releaseGuardPos = null;
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function grabPiece(piece, pos, now) {
  selectedPiece = piece;
  dragOffsetX = pos.x - piece.x;
  dragOffsetY = pos.y - piece.y;

  const idx = pieces.indexOf(piece);
  if (idx !== -1) {
    pieces.splice(idx, 1);
    pieces.push(selectedPiece);
  }

  hoverPiece = null;
  hoverStartTime = 0;
  holdOriginPos = { x: pos.x, y: pos.y };
  hasMovedSinceHold = false;
  stillAnchorPos = { x: pos.x, y: pos.y };
  stillStartTime = now;
}

// 回転中のフレームに対する現在の正解位置(キャンバス座標)を算出
function getPieceTargetInWorld(piece) {
  const rad = (frameAngle * Math.PI) / 180;
  const dx = piece.correctX + pieceWidth / 2 - frameCenterX;
  const dy = piece.correctY + pieceHeight / 2 - frameCenterY;
  const worldCenterX = frameCenterX + dx * Math.cos(rad) - dy * Math.sin(rad);
  const worldCenterY = frameCenterY + dx * Math.sin(rad) + dy * Math.cos(rad);
  return {
    x: worldCenterX - pieceWidth / 2,
    y: worldCenterY - pieceHeight / 2
  };
}

function canSnapPiece(piece) {
  const target = getPieceTargetInWorld(piece);
  const dist = Math.hypot(piece.x - target.x, piece.y - target.y);
  const diff = (((piece.angle - frameAngle) % 360) + 360) % 360;
  const angleDiff = Math.min(diff, 360 - diff);
  return dist < SNAP_DISTANCE && angleDiff <= SNAP_ANGLE_TOLERANCE;
}

function releaseHeldPiece(pos) {
  if (!selectedPiece) return;

  // 正しい位置 ＆ 角度が0度なら固定
  if (canSnapPiece(selectedPiece)) {
    selectedPiece.x = selectedPiece.correctX;
    selectedPiece.y = selectedPiece.correctY;
    selectedPiece.angle = 0;
    selectedPiece.isLocked = true;
  }

  releaseGuardPos = pos ? { x: pos.x, y: pos.y } : null;
  selectedPiece = null;
  holdOriginPos = null;
  hasMovedSinceHold = false;
  stillAnchorPos = null;
  stillStartTime = 0;
  checkCompletion();
}

function ensureLoop() {
  if (rafId !== null) return;
  rafId = requestAnimationFrame(tick);
}

function tick(now) {
  rafId = null;

  if (!selectedPiece && hoverPiece && cursorPos) {
    if (now - hoverStartTime >= HOLD_DWELL_MS) {
      grabPiece(hoverPiece, cursorPos, now);
    }
  } else if (selectedPiece && cursorPos && hasMovedSinceHold && stillAnchorPos) {
    if (now - stillStartTime >= RELEASE_DWELL_MS) {
      releaseHeldPiece(cursorPos);
    }
  }

  draw(now);

  if ((hoverPiece && !selectedPiece) || (selectedPiece && cursorPos)) {
    rafId = requestAnimationFrame(tick);
  }
}

canvas.addEventListener('mousemove', (e) => {
  const pos = getMousePos(e);
  const now = performance.now();
  cursorPos = pos;

  if (selectedPiece) {
    selectedPiece.x = pos.x - dragOffsetX;
    selectedPiece.y = pos.y - dragOffsetY;

    // 向きと位置が合っていたら即座に自動ではめて離す
    if (canSnapPiece(selectedPiece)) {
      releaseHeldPiece(pos);
      draw(now);
      return;
    }

    if (!hasMovedSinceHold) {
      if (Math.hypot(pos.x - holdOriginPos.x, pos.y - holdOriginPos.y) >= MOVE_ACTIVATE_RADIUS) {
        hasMovedSinceHold = true;
        stillAnchorPos = { x: pos.x, y: pos.y };
        stillStartTime = now;
      }
    } else if (!stillAnchorPos || Math.hypot(pos.x - stillAnchorPos.x, pos.y - stillAnchorPos.y) > STILL_RADIUS) {
      stillAnchorPos = { x: pos.x, y: pos.y };
      stillStartTime = now;
    }

    ensureLoop();
    draw(now);
    return;
  }

  // 離した直後は少しカーソルを動かすまで再ホールドを抑制する
  if (releaseGuardPos) {
    if (Math.hypot(pos.x - releaseGuardPos.x, pos.y - releaseGuardPos.y) >= RELEASE_REARM_RADIUS) {
      releaseGuardPos = null;
    } else {
      hoverPiece = null;
      hoverStartTime = 0;
      draw(now);
      return;
    }
  }

  const hit = findTopPieceAt(pos);
  if (hit) {
    if (hit !== hoverPiece) {
      hoverPiece = hit;
      hoverStartTime = now;
    }
    ensureLoop();
  } else {
    hoverPiece = null;
    hoverStartTime = 0;
  }

  draw(now);
});

canvas.addEventListener('mouseleave', () => {
  cursorPos = null;
  hoverPiece = null;
  hoverStartTime = 0;
  stillAnchorPos = null;
  draw(performance.now());
});

function checkCompletion() {
  const isComplete = pieces.every(p => p.isLocked);
  if (isComplete) {
    messageEl.textContent = '🎉 パズル完成！おめでとうございます！';
  }
}

// --- ボタン操作 ---

// リスタート機能（配置と角度を初期化してやり直し）
const restartBtn = document.getElementById('restartBtn');
if (restartBtn) {
  restartBtn.addEventListener('click', () => {
    messageEl.textContent = '';
    resetInteractionState();
    initPuzzle();
    draw();
  });
}

// マス目選択画面に戻る機能
const backBtn = document.getElementById('backBtn');
if (backBtn) {
  backBtn.addEventListener('click', () => {
    // 実際の選択画面ファイル名（例: select.html）に合わせて調整してください
    const revelParam = urlParams.get('revel') || 'revel1';
    window.location.href = `pages/select.html?revel=${encodeURIComponent(revelParam)}`;
  });
}

// --- マイコン（Web Serial）フレーム回転連携 ---

const connectSerialBtn = document.getElementById('connectSerialBtn');
const serialStatusEl = document.getElementById('serialStatus');

function updateSerialStatusDisplay() {
  if (!serialStatusEl) return;
  let displayAngle = frameAngle % 360;
  if (Math.abs(displayAngle) < 0.05) displayAngle = 0;
  serialStatusEl.textContent = `接続済み（フレーム角度: ${displayAngle.toFixed(1)}°）`;
}

function applyFrameAngleFromSerial(receivedAngle) {
  cumulativeSerialAngle = receivedAngle;
  // マイコン側(bisi-con.ino)と画面側の回転方向を合わせるため符号を反転
  frameAngle = -cumulativeSerialAngle;
  updateSerialStatusDisplay();

  if (selectedPiece && canSnapPiece(selectedPiece)) {
    releaseHeldPiece(cursorPos);
  }
  draw();
}

function handleSerialLine(line) {
  if (line.startsWith('RESET')) {
    applyFrameAngleFromSerial(0);
    return;
  }

  if (!line.startsWith('ANGLE,')) return;
  const receivedAngle = Number(line.split(',')[1]);
  if (!Number.isFinite(receivedAngle)) return;

  applyFrameAngleFromSerial(receivedAngle);
}

async function readPuzzleSerial() {
  const decoder = new TextDecoder();
  serialReader = serialPort.readable.getReader();

  try {
    while (true) {
      const { value, done } = await serialReader.read();
      if (done) break;

      serialBuffer += decoder.decode(value, { stream: true });
      const lines = serialBuffer.split('\n');
      serialBuffer = lines.pop();

      for (const line of lines) {
        handleSerialLine(line.trim());
      }
    }
  } catch (error) {
    console.error(error);
    if (serialStatusEl) {
      serialStatusEl.textContent = '通信中にエラーが発生しました';
    }
  } finally {
    serialReader.releaseLock();
    serialReader = null;
  }
}

if (connectSerialBtn) {
  connectSerialBtn.addEventListener('click', async () => {
    if (!('serial' in navigator)) {
      if (serialStatusEl) {
        serialStatusEl.textContent = 'このブラウザはWeb Serialに対応していません';
      }
      return;
    }

    try {
      serialPort = await navigator.serial.requestPort();
      await serialPort.open({ baudRate: 115200 });
      connectSerialBtn.disabled = true;
      updateSerialStatusDisplay();
      readPuzzleSerial();
    } catch (error) {
      console.error(error);
      if (serialStatusEl) {
        serialStatusEl.textContent = '接続できませんでした';
      }
    }
  });
}
=======
const canvas = document.getElementById('puzzleCanvas');
const ctx = canvas.getContext('2d');
const messageEl = document.getElementById('message');

// 1. URLパラメータから分割数(grid)を取得
const urlParams = new URLSearchParams(window.location.search);
const gridParam = urlParams.get('grid') || '2*2';

// "4*4" や "3*3" を分解して COLS, ROWS にセット
const [colsParsed, rowsParsed] = gridParam.split('*').map(Number);
const COLS = colsParsed || 2;
const ROWS = rowsParsed || 2;

// 画面上の h1 タイトルを分割数に合わせて動的に更新
const h1El = document.getElementById('puzzleTitle') || document.querySelector('h1');
if (h1El) {
  h1El.textContent = `ジグソーパズル (${COLS}×${ROWS})`;
}

// Canvasサイズとパズル設定
canvas.width = 1000;
canvas.height = 530;

const PUZZLE_WIDTH = 600;
const PUZZLE_HEIGHT = 400;

const frameOffsetX = (canvas.width - PUZZLE_WIDTH) / 2;
const frameOffsetY = (canvas.height - PUZZLE_HEIGHT) / 2;

// 分割数に応じたピースサイズの計算
const pieceWidth = PUZZLE_WIDTH / COLS;
const pieceHeight = PUZZLE_HEIGHT / ROWS;
const SNAP_DISTANCE = 30;

// ホールド／リリース操作の設定（完全クリックレス）
const HOLD_DWELL_MS = 800;         // ピースを掴むまでの静止/ホバー時間(ms)
const RELEASE_DWELL_MS = 800;      // ピースを離すまでの静止時間(ms)
const RELEASE_GAUGE_DELAY_MS = 80; // 移動直後のちらつき防止用ディレイ(ms)
const STILL_RADIUS = 8;            // 「カーソルが止まっている」とみなす許容範囲(px)
const MOVE_ACTIVATE_RADIUS = 10;   // 掴んだ直後に誤って離さないための最低移動距離(px)
const RELEASE_REARM_RADIUS = 14;   // 離した直後に同じ位置で再ホールドしないための移動距離(px)

// 右クリック回転を削除したため、マイコン回転連携までは初期角度を0度固定にする
const ENABLE_RANDOM_ROTATION = false;

let pieces = [];
let selectedPiece = null;
let dragOffsetX = 0;
let dragOffsetY = 0;

let cursorPos = null;
let hoverPiece = null;
let hoverStartTime = 0;
let holdOriginPos = null;
let hasMovedSinceHold = false;
let stillAnchorPos = null;
let stillStartTime = 0;
let releaseGuardPos = null;
let rafId = null;

// 2. ランダム画像の読み込み
const randomImages = [
  'https://picsum.photos/id/1015/600/400',
  'https://picsum.photos/id/1018/600/400',
  'https://picsum.photos/id/1025/600/400',
  'https://picsum.photos/id/1039/600/400',
  'https://picsum.photos/id/1043/600/400'
];

const img = new Image();
img.src = randomImages[Math.floor(Math.random() * randomImages.length)];
img.crossOrigin = 'Anonymous';

img.onload = () => {
  initPuzzle();
  draw();
};

function generateEdges(rows, cols) {
  let hEdges = [];
  for (let r = 0; r <= rows; r++) {
    hEdges[r] = [];
    for (let c = 0; c < cols; c++) {
      if (r === 0 || r === rows) {
        hEdges[r][c] = 0;
      } else {
        hEdges[r][c] = Math.random() < 0.5 ? 1 : -1;
      }
    }
  }

  let vEdges = [];
  for (let r = 0; r < rows; r++) {
    vEdges[r] = [];
    for (let c = 0; c <= cols; c++) {
      if (c === 0 || c === cols) {
        vEdges[r][c] = 0;
      } else {
        vEdges[r][c] = Math.random() < 0.5 ? 1 : -1;
      }
    }
  }

  return { hEdges, vEdges };
}

// パズルの初期化
function initPuzzle() {
  pieces = [];
  const { hEdges, vEdges } = generateEdges(ROWS, COLS);

  // 90度単位の角度リスト
  const angles = [0, 90, 180, 270];

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const sx = c * pieceWidth;
      const sy = r * pieceHeight;
      const correctX = frameOffsetX + sx;
      const correctY = frameOffsetY + sy;

      const { x: initX, y: initY } = getRandomOutsidePosition();
      const randomAngle = ENABLE_RANDOM_ROTATION
        ? angles[Math.floor(Math.random() * angles.length)]
        : 0;

      const edges = [
        -hEdges[r][c],
        vEdges[r][c + 1],
        hEdges[r + 1][c],
        -vEdges[r][c]
      ];

      pieces.push({
        row: r,
        col: c,
        sx: sx,
        sy: sy,
        x: initX,
        y: initY,
        angle: randomAngle,
        correctX: correctX,
        correctY: correctY,
        edges: edges,
        isLocked: false
      });
    }
  }
}

function getRandomOutsidePosition() {
  const zone = Math.floor(Math.random() * 4);
  let x, y;

  switch (zone) {
    case 0:
      x = Math.random() * (canvas.width - pieceWidth);
      y = Math.random() * Math.max(0, frameOffsetY - pieceHeight);
      break;
    case 1:
      x = Math.random() * (canvas.width - pieceWidth);
      y = frameOffsetY + PUZZLE_HEIGHT + Math.random() * Math.max(0, canvas.height - (frameOffsetY + PUZZLE_HEIGHT) - pieceHeight);
      break;
    case 2:
      x = Math.random() * Math.max(0, frameOffsetX - pieceWidth);
      y = Math.random() * (canvas.height - pieceHeight);
      break;
    case 3:
      x = frameOffsetX + PUZZLE_WIDTH + Math.random() * Math.max(0, canvas.width - (frameOffsetX + PUZZLE_WIDTH) - pieceWidth);
      y = Math.random() * (canvas.height - pieceHeight);
      break;
  }

  x = Math.max(0, Math.min(x, canvas.width - pieceWidth));
  y = Math.max(0, Math.min(y, canvas.height - pieceHeight));

  return { x, y };
}

function drawEdge(ctx, x1, y1, x2, y2, tabType) {
  if (tabType === 0) {
    ctx.lineTo(x2, y2);
    return;
  }

  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);

  const nx = (-dy / length) * tabType;
  const ny = (dx / length) * tabType;

  const tabSize = length * 0.2;

  const p = (u, v) => ({
    x: x1 + dx * u + nx * v * tabSize,
    y: y1 + dy * u + ny * v * tabSize
  });

  const base1 = p(0.35, 0);
  ctx.lineTo(base1.x, base1.y);

  const cp1 = p(0.35, 0.6);
  const cp2 = p(0.40, 1.0);
  const top = p(0.50, 1.0);
  const cp3 = p(0.60, 1.0);
  const cp4 = p(0.65, 0.6);
  const base2 = p(0.65, 0);

  ctx.bezierCurveTo(cp1.x, cp1.y, cp2.x, cp2.y, top.x, top.y);
  ctx.bezierCurveTo(cp3.x, cp3.y, cp4.x, cp4.y, base2.x, base2.y);

  ctx.lineTo(x2, y2);
}

function createPiecePath(ctx, x, y, w, h, edges) {
  ctx.beginPath();
  ctx.moveTo(x, y);

  drawEdge(ctx, x, y, x + w, y, edges[0]);
  drawEdge(ctx, x + w, y, x + w, y + h, edges[1]);
  drawEdge(ctx, x + w, y + h, x, y + h, edges[2]);
  drawEdge(ctx, x, y + h, x, y, edges[3]);

  ctx.closePath();
}

// 円形カウントダウンゲージを描画
function drawDwellGauge(pos, progress, color, label) {
  const radius = 22;
  const clamped = Math.max(0, Math.min(1, progress));

  ctx.save();

  // 背景の円と半透明プレート
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.18)';
  ctx.stroke();

  // 進捗アーク（12時方向から時計回り）
  if (clamped > 0) {
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamped);
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  // ラベル（「掴む」「離す」）
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#222';
  ctx.fillText(label, pos.x, pos.y);

  ctx.restore();
}

// 描画処理
function draw(now = performance.now()) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // 外枠
  ctx.strokeStyle = '#ccc';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, canvas.width, canvas.height);

  // パズル受け皿
  ctx.fillStyle = '#eaeaea';
  ctx.fillRect(frameOffsetX, frameOffsetY, PUZZLE_WIDTH, PUZZLE_HEIGHT);

  // 受け皿のガイド線
  pieces.forEach(p => {
    ctx.save();
    createPiecePath(ctx, p.correctX, p.correctY, pieceWidth, pieceHeight, p.edges);
    ctx.strokeStyle = '#d0d0d0';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  });

  // ピースの描画
  pieces.forEach(p => {
    const isHeld = p === selectedPiece;
    const isHovered = p === hoverPiece && !selectedPiece;

    ctx.save();

    const centerX = p.x + pieceWidth / 2;
    const centerY = p.y + pieceHeight / 2;

    ctx.translate(centerX, centerY);
    ctx.rotate((p.angle * Math.PI) / 180);
    ctx.translate(-centerX, -centerY);

    if (isHeld) {
      ctx.shadowColor = 'rgba(25, 118, 210, 0.35)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 4;
    }

    // 1. パズル形状で切り抜き
    createPiecePath(ctx, p.x, p.y, pieceWidth, pieceHeight, p.edges);
    ctx.clip();

    // 2. 元画像の描画
    ctx.drawImage(
      img,
      p.x - p.sx,
      p.y - p.sy,
      PUZZLE_WIDTH,
      PUZZLE_HEIGHT
    );

    // 3. 輪郭線の描画
    ctx.restore();
    ctx.save();

    ctx.translate(centerX, centerY);
    ctx.rotate((p.angle * Math.PI) / 180);
    ctx.translate(-centerX, -centerY);

    createPiecePath(ctx, p.x, p.y, pieceWidth, pieceHeight, p.edges);
    if (p.isLocked) {
      ctx.strokeStyle = '#4CAF50';
      ctx.lineWidth = 2;
    } else if (isHeld) {
      ctx.strokeStyle = '#1976D2';
      ctx.lineWidth = 3;
    } else if (isHovered) {
      ctx.strokeStyle = '#2196F3';
      ctx.lineWidth = 2.5;
    } else {
      ctx.strokeStyle = '#333';
      ctx.lineWidth = 1.5;
    }
    ctx.stroke();

    ctx.restore();
  });

  // カーソル位置のカウントダウンゲージ描画
  if (cursorPos) {
    if (!selectedPiece && hoverPiece) {
      const progress = (now - hoverStartTime) / HOLD_DWELL_MS;
      drawDwellGauge(cursorPos, progress, '#2196F3', '掴む');
    } else if (selectedPiece && hasMovedSinceHold && stillAnchorPos) {
      const elapsed = now - stillStartTime;
      if (elapsed >= RELEASE_GAUGE_DELAY_MS) {
        const progress = (elapsed - RELEASE_GAUGE_DELAY_MS) / (RELEASE_DWELL_MS - RELEASE_GAUGE_DELAY_MS);
        drawDwellGauge(cursorPos, progress, '#FF9800', '離す');
      }
    }
  }
}

// --- イベント制御 ---

function getMousePos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) * canvas.width) / rect.width,
    y: ((e.clientY - rect.top) * canvas.height) / rect.height
  };
}

function findTopPieceAt(pos) {
  for (let i = pieces.length - 1; i >= 0; i--) {
    const p = pieces[i];
    if (!p.isLocked &&
        pos.x >= p.x - 10 && pos.x <= p.x + pieceWidth + 10 &&
        pos.y >= p.y - 10 && pos.y <= p.y + pieceHeight + 10) {
      return p;
    }
  }
  return null;
}

function resetInteractionState() {
  selectedPiece = null;
  hoverPiece = null;
  hoverStartTime = 0;
  holdOriginPos = null;
  hasMovedSinceHold = false;
  stillAnchorPos = null;
  stillStartTime = 0;
  releaseGuardPos = null;
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
}

function grabPiece(piece, pos, now) {
  selectedPiece = piece;
  dragOffsetX = pos.x - piece.x;
  dragOffsetY = pos.y - piece.y;

  const idx = pieces.indexOf(piece);
  if (idx !== -1) {
    pieces.splice(idx, 1);
    pieces.push(selectedPiece);
  }

  hoverPiece = null;
  hoverStartTime = 0;
  holdOriginPos = { x: pos.x, y: pos.y };
  hasMovedSinceHold = false;
  stillAnchorPos = { x: pos.x, y: pos.y };
  stillStartTime = now;
}

function canSnapPiece(piece) {
  const dist = Math.hypot(
    piece.x - piece.correctX,
    piece.y - piece.correctY
  );
  const normalizedAngle = ((piece.angle % 360) + 360) % 360;
  return dist < SNAP_DISTANCE && normalizedAngle === 0;
}

function releaseHeldPiece(pos) {
  if (!selectedPiece) return;

  // 正しい位置 ＆ 角度が0度なら固定
  if (canSnapPiece(selectedPiece)) {
    selectedPiece.x = selectedPiece.correctX;
    selectedPiece.y = selectedPiece.correctY;
    selectedPiece.angle = 0;
    selectedPiece.isLocked = true;
  }

  releaseGuardPos = pos ? { x: pos.x, y: pos.y } : null;
  selectedPiece = null;
  holdOriginPos = null;
  hasMovedSinceHold = false;
  stillAnchorPos = null;
  stillStartTime = 0;
  checkCompletion();
}

function ensureLoop() {
  if (rafId !== null) return;
  rafId = requestAnimationFrame(tick);
}

function tick(now) {
  rafId = null;

  if (!selectedPiece && hoverPiece && cursorPos) {
    if (now - hoverStartTime >= HOLD_DWELL_MS) {
      grabPiece(hoverPiece, cursorPos, now);
    }
  } else if (selectedPiece && cursorPos && hasMovedSinceHold && stillAnchorPos) {
    if (now - stillStartTime >= RELEASE_DWELL_MS) {
      releaseHeldPiece(cursorPos);
    }
  }

  draw(now);

  if ((hoverPiece && !selectedPiece) || (selectedPiece && cursorPos)) {
    rafId = requestAnimationFrame(tick);
  }
}

canvas.addEventListener('mousemove', (e) => {
  const pos = getMousePos(e);
  const now = performance.now();
  cursorPos = pos;

  if (selectedPiece) {
    selectedPiece.x = pos.x - dragOffsetX;
    selectedPiece.y = pos.y - dragOffsetY;

    // 向きと位置が合っていたら即座に自動ではめて離す
    if (canSnapPiece(selectedPiece)) {
      releaseHeldPiece(pos);
      draw(now);
      return;
    }

    if (!hasMovedSinceHold) {
      if (Math.hypot(pos.x - holdOriginPos.x, pos.y - holdOriginPos.y) >= MOVE_ACTIVATE_RADIUS) {
        hasMovedSinceHold = true;
        stillAnchorPos = { x: pos.x, y: pos.y };
        stillStartTime = now;
      }
    } else if (!stillAnchorPos || Math.hypot(pos.x - stillAnchorPos.x, pos.y - stillAnchorPos.y) > STILL_RADIUS) {
      stillAnchorPos = { x: pos.x, y: pos.y };
      stillStartTime = now;
    }

    ensureLoop();
    draw(now);
    return;
  }

  // 離した直後は少しカーソルを動かすまで再ホールドを抑制する
  if (releaseGuardPos) {
    if (Math.hypot(pos.x - releaseGuardPos.x, pos.y - releaseGuardPos.y) >= RELEASE_REARM_RADIUS) {
      releaseGuardPos = null;
    } else {
      hoverPiece = null;
      hoverStartTime = 0;
      draw(now);
      return;
    }
  }

  const hit = findTopPieceAt(pos);
  if (hit) {
    if (hit !== hoverPiece) {
      hoverPiece = hit;
      hoverStartTime = now;
    }
    ensureLoop();
  } else {
    hoverPiece = null;
    hoverStartTime = 0;
  }

  draw(now);
});

canvas.addEventListener('mouseleave', () => {
  cursorPos = null;
  hoverPiece = null;
  hoverStartTime = 0;
  stillAnchorPos = null;
  draw(performance.now());
});

function checkCompletion() {
  const isComplete = pieces.every(p => p.isLocked);
  if (isComplete) {
    messageEl.textContent = '🎉 パズル完成！おめでとうございます！';
  }
}

// --- ボタン操作 ---

// リスタート機能（配置と角度を初期化してやり直し）
const restartBtn = document.getElementById('restartBtn');
if (restartBtn) {
  restartBtn.addEventListener('click', () => {
    messageEl.textContent = '';
    resetInteractionState();
    initPuzzle();
    draw();
  });
}

// マス目選択画面に戻る機能
const backBtn = document.getElementById('backBtn');
if (backBtn) {
  backBtn.addEventListener('click', () => {
    // 実際の選択画面ファイル名（例: select.html）に合わせて調整してください
    const revelParam = urlParams.get('revel') || 'revel1';
    window.location.href = `pages/select.html?revel=${encodeURIComponent(revelParam)}`;
  });
}
>>>>>>> cb7d8b739bf47ab1e6aeecc1ee3002a11d6b7f9c
