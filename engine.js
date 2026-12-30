// Stockfish 10 (asm.js, GPL) em um Web Worker, mais a regra que estima um lance brilhante.
const SF_URL = 'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js';
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

class Engine {
  constructor() {
    const blob = new Blob([`importScripts("${SF_URL}");`], { type: 'text/javascript' });
    this.worker = new Worker(URL.createObjectURL(blob));
    this.worker.postMessage('uci');
    this.worker.postMessage('setoption name MultiPV value 2');
  }
  // Retorna [{move, score}] em centipeões, do ponto de vista de quem joga.
  search(fen, depth) {
    return new Promise((resolve, reject) => {
      const lines = [];
      const fail = () => { this.worker.terminate(); reject(new Error('O Stockfish não respondeu. Verifique a internet e tente de novo.')); };
      const timer = setTimeout(fail, 30000);
      this.worker.onerror = () => { clearTimeout(timer); fail(); };
      this.worker.onmessage = ({ data }) => {
        const m = String(data).match(/multipv (\d+) score (cp|mate) (-?\d+)(?!.*bound).* pv (\S+)/);
        if (m) {
          const n = Number(m[3]);
          lines[m[1] - 1] = { move: m[4], score: m[2] === 'cp' ? n : Math.sign(n || -1) * (10000 - Math.abs(n)) };
        }
        if (String(data).startsWith('bestmove')) { clearTimeout(timer); resolve(lines); }
      };
      this.worker.postMessage('position fen ' + fen);
      this.worker.postMessage(`go depth ${depth} movetime 4000`);
    });
  }
  quit() { this.worker.terminate(); }
}

// Ganho material que quem está na vez obtém trocando peças na casa (troca estática).
function exchange(game, square) {
  const captures = game.moves({ verbose: true }).filter(m => m.to === square && m.captured);
  if (!captures.length) return 0;
  captures.sort((a, b) => VAL[a.piece] - VAL[b.piece]);
  const c = captures[0];
  game.move({ from: c.from, to: c.to, promotion: 'q' });
  const gain = VAL[c.captured] - exchange(game, square);
  game.undo();
  return Math.max(0, gain);
}

// Material líquido oferecido: a melhor captura adversária menos o que o lance já ganhou.
function sacrificed(game, move) {
  const targets = new Set(game.moves({ verbose: true })
    .filter(m => m.captured && m.captured !== 'p').map(m => m.to));
  let worst = 0;
  targets.forEach(sq => { worst = Math.max(worst, exchange(game, sq)); });
  return worst - (move.captured ? VAL[move.captured] : 0);
}

// `game` está na posição anterior ao lance.
async function isBrilliant(engine, game, move, depth) {
  if (move.promotion || game.moves().length < 2) return false;
  const fen = game.fen();
  game.move(move);
  const offered = sacrificed(game, move);
  const after = game.fen();
  const over = game.game_over();
  game.undo();
  if (offered < 2 || over) return false;           // precisa sacrificar peça ou qualidade

  const uci = move.from + move.to;
  const lines = await engine.search(fen, depth);
  if (!lines.length) return false;
  const other = lines.find(l => l.move !== uci);
  if (other && other.score > 500) return false;    // já estava ganho sem o sacrifício
  const reply = await engine.search(after, depth);
  if (!reply.length) return false;
  const score = -reply[0].score;
  return lines[0].score - score <= 30 && score >= -50; // quase o melhor e não fica pior
}
