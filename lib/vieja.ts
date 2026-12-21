export type Mark = 'O' | 'X';
export type Cell = Mark | null;
export type Board = Cell[];

const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function emptyBoard(): Board {
  return [null, null, null, null, null, null, null, null, null];
}

export function winnerOf(board: Board): Mark | null {
  for (const [a, b, c] of LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  }
  return null;
}

export function isDraw(board: Board): boolean {
  return winnerOf(board) === null && board.every((cell) => cell !== null);
}

/** El chat usa el número de la casilla, del 1 al 9. */
export function cellFromComment(comment: string): number | null {
  const text = comment.trim().toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
  if (!/^[1-9]$/.test(text)) return null;
  return Number(text) - 1;
}

function openCells(board: Board): number[] {
  const open: number[] = [];
  board.forEach((cell, index) => {
    if (cell === null) open.push(index);
  });
  return open;
}

function scoreOf(board: Board, mark: Mark): number {
  const won = winnerOf(board);
  if (won === 'X') return 1;
  if (won === 'O') return -1;
  const open = openCells(board);
  if (open.length === 0) return 0;
  const next: Mark = mark === 'X' ? 'O' : 'X';
  let best = mark === 'X' ? -2 : 2;
  for (const index of open) {
    board[index] = mark;
    const score = scoreOf(board, next);
    board[index] = null;
    if (mark === 'X' ? score > best : score < best) best = score;
  }
  return best;
}

function mustBlock(board: Board, against: Mark): number | null {
  for (const index of openCells(board)) {
    board[index] = against;
    const threat = winnerOf(board) === against;
    board[index] = null;
    if (threat) return index;
  }
  return null;
}

/** Juega la X con la mejor jugada que encuentra (gana, tapa, minimax). */
export function aiMove(board: Board): number | null {
  const open = openCells(board);
  if (open.length === 0 || winnerOf(board)) return null;
  const winning = open.find((index) => {
    board[index] = 'X';
    const won = winnerOf(board) === 'X';
    board[index] = null;
    return won;
  });
  if (winning !== undefined) return winning;
  const block = mustBlock(board, 'O');
  if (block !== null) return block;
  let best = -2;
  let choice = open[0];
  for (const index of open) {
    board[index] = 'X';
    const score = scoreOf(board, 'O');
    board[index] = null;
    if (score > best) {
      best = score;
      choice = index;
    }
  }
  return choice;
}

/** Cada partida empieza con la X en el tablero vacío. */
export function boardWithAiOpening(): Board {
  const board = emptyBoard();
  const first = aiMove(board);
  if (first !== null) board[first] = 'X';
  return board;
}
