const $ = id => document.getElementById(id);
const API = 'https://api.chess.com/pub/player/';
let stopped = false, current = null;

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
function save(k, v) {
  try { localStorage.setItem(k, JSON.stringify(v)); }
  catch { showError('Sem espaço no navegador: o progresso não está sendo salvo.'); }
}
function showError(msg) { $('error').textContent = msg; $('error').hidden = !msg; }
function status(text, value) { $('status').textContent = text; if (value !== undefined) $('bar').value = value; }
const date = s => s ? new Date(s * 1000).toLocaleDateString('pt-BR') : '-';
function el(tag, text, parent) { const e = document.createElement(tag); e.textContent = text; parent.append(e); return e; }

async function getJSON(url, tries = 3) {
  const res = await fetch(url);
  if (res.status === 429 && tries) { await new Promise(r => setTimeout(r, 5000)); return getJSON(url, tries - 1); }
  if (res.status === 404 || res.status === 410) throw new Error('Perfil ou histórico não encontrado. Confira o nome de usuário.');
  if (!res.ok) throw new Error(`Chess.com respondeu com erro ${res.status}. Tente novamente em instantes.`);
  return res.json();
}

function count(to) {
  const from = Number($('total').textContent) || 0, start = performance.now();
  const step = now => {
    const t = Math.min(1, (now - start) / 700);
    $('total').textContent = Math.round(from + (to - from) * t);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function render(d) {
  current = d;
  const n = Object.keys(d.ids).length;
  $('result').hidden = false;
  $('name').textContent = d.name;
  $('avatar').hidden = !d.avatar;
  if (d.avatar) $('avatar').src = d.avatar;
  count(d.found.length);
  $('done').textContent = n;
  $('avail').textContent = d.available;
  $('avg').textContent = n ? (d.found.length / n).toLocaleString('pt-BR', { maximumFractionDigits: 3 }) : '0';
  $('last').textContent = date(d.last);
  $('moves').replaceChildren();
  if (!d.found.length) el('li', 'Nenhum brilhante estimado nas partidas analisadas até agora.', $('moves'));
  [...d.found].sort((a, b) => b.time - a.time).forEach(f => {
    const li = el('li', '', $('moves'));
    el('b', `${f.move} !!`, li);
    el('div', `contra ${f.opp}, ${date(f.time)}`, li);
    const a = el('a', 'Abrir partida', li);
    a.href = f.url; a.target = '_blank'; a.rel = 'noopener';
  });
}

function renderHistory() {
  const list = load('cbs:history', []);
  $('history').replaceChildren();
  if (!list.length) el('li', 'Suas análises aparecerão aqui.', $('history'));
  list.forEach(h => {
    const li = el('li', `${h.name}: ${h.total} em ${h.games} partidas (${h.when})`, $('history'));
    li.onclick = () => {
      if (!$('stop').hidden) return;
      const d = load('cbs:u:' + h.name.toLowerCase());
      if (d) { $('user').value = h.name; render(d); scrollTo(0, 0); }
    };
  });
}

async function analyzeGame(engine, g, data, depth) {
  const full = new Chess();
  if (!full.load_pgn(g.pgn, { sloppy: true })) return false;
  const color = g.white.username.toLowerCase() === data.name.toLowerCase() ? 'w' : 'b';
  const opp = (color === 'w' ? g.black : g.white).username;
  const game = new Chess(), found = [];
  const history = full.history({ verbose: true });
  for (let i = 0; i < history.length; i++) {
    if (stopped) return false;                     // partida incompleta não é salva
    const m = history[i];
    if (i >= 8 && m.color === color && await isBrilliant(engine, game, m, depth)) {
      found.push({ url: g.url, time: g.end_time, opp, move: `${Math.floor(i / 2) + 1}${color === 'w' ? '.' : '...'} ${m.san}` });
    }
    game.move(m);
  }
  data.found.push(...found);
  return true;
}

async function scan(e) {
  e.preventDefault();
  const user = $('user').value.trim().toLowerCase();
  const limit = Number($('limit').value), depth = Number($('depth').value);
  let engine, lock, data, skipped = 0;
  stopped = false;
  showError(''); $('result').hidden = true;
  $('scan').disabled = true; $('stop').hidden = false; $('progress').hidden = false;
  try {
    if (!window.Chess) throw new Error('A biblioteca Chess.js não carregou. Verifique a internet e recarregue.');
    status('Buscando perfil…', 0);
    const profile = await getJSON(API + user);
    const { archives } = await getJSON(`${API}${user}/games/archives`);
    const games = [];
    for (let i = archives.length - 1; i >= 0; i--) {
      if (stopped) return;
      status(`Baixando histórico: mês ${archives.length - i} de ${archives.length}`, (archives.length - i) / archives.length);
      const month = await getJSON(archives[i]);
      games.push(...month.games.filter(g => g.rules === 'chess' && g.pgn));
    }
    games.sort((a, b) => b.end_time - a.end_time);
    data = load('cbs:u:' + user, { ids: {}, found: [], last: 0 });
    Object.assign(data, { name: profile.username || user, avatar: profile.avatar, available: games.length });
    // O endereço da API vem em minúsculas; usamos o usuário para identificar a cor.
    data.name = user;
    render(data);
    let queue = games.filter(g => !data.ids[g.url]);
    if (limit) queue = queue.slice(0, limit);
    if (!queue.length) { status('Nada novo para analisar.', 1); return; }
    engine = new Engine();
    lock = await navigator.wakeLock?.request('screen').catch(() => null);
    for (let i = 0; i < queue.length && !stopped; i++) {
      status(`Analisando partida ${i + 1} de ${queue.length}. Mantenha esta tela aberta.`, i / queue.length);
      const g = queue[i];
      if (await analyzeGame(engine, g, data, depth)) {
        data.ids[g.url] = 1;
        data.last = Math.max(data.last, g.end_time);
        save('cbs:u:' + user, data);
        render(data);
      } else if (!stopped) skipped++;
    }
    status((stopped ? 'Análise pausada. O progresso foi salvo.' : 'Análise concluída. Toque em Escanear para atualizar ou continuar.')
      + (skipped ? ` ${skipped} partida(s) com PGN ilegível.` : ''), stopped ? undefined : 1);
  } catch (err) {
    showError(err instanceof TypeError ? 'Falha de conexão. Verifique a internet e tente novamente.' : err.message);
    status('Análise interrompida.');
  } finally {
    engine?.quit(); lock?.release();
    $('scan').disabled = false; $('stop').hidden = true;
    if (data) {
      save('cbs:u:' + user, data);
      const entry = { name: data.name, total: data.found.length, games: Object.keys(data.ids).length, when: new Date().toLocaleString('pt-BR') };
      save('cbs:history', [entry, ...load('cbs:history', []).filter(h => h.name !== entry.name)].slice(0, 10));
      renderHistory();
    }
  }
}

$('form').onsubmit = scan;
$('stop').onclick = () => { stopped = true; status('Parando…'); };
$('share').onclick = async () => {
  const text = `${current.name}: ${current.found.length} lance(s) brilhante(s) estimado(s) em ${Object.keys(current.ids).length} de ${current.available} partidas (Chess Brilliant Scanner, estimativa não oficial).`;
  try {
    if (navigator.share) await navigator.share({ title: 'Chess Brilliant Scanner', text });
    else { await navigator.clipboard.writeText(text); status('Resultado copiado.'); $('progress').hidden = false; }
  } catch (err) { if (err.name !== 'AbortError') showError('Não foi possível compartilhar.'); }
};
$('reset').onclick = () => {
  if (!$('stop').hidden || !confirm('Apagar a análise salva deste jogador?')) return;
  localStorage.removeItem('cbs:u:' + current.name);
  save('cbs:history', load('cbs:history', []).filter(h => h.name !== current.name));
  $('result').hidden = true; renderHistory();
};
renderHistory();
