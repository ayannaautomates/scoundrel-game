/* Scoundrel — Vanilla JS implementation
   - Game logic, rendering, persistence
   - Accessible, keyboard-operable UI
   - Comments explain tricky rules (weapon non-increasing sequence, potion limit)
*/

const MAX_HEALTH = 20;
const STORAGE_KEY = 'scoundrel-save-v1';

// Utility: Fisher–Yates shuffle
function shuffle(array, rng = Math.random){
  for(let i = array.length -1; i>0; i--){
    const j = Math.floor(rng()*(i+1));
    [array[i], array[j]] = [array[j], array[i]];
  }
}

// Card creation helpers
const SUITS = ['♣','♠','♥','♦'];
const RANKS = [2,3,4,5,6,7,8,9,10,'J','Q','K','A'];
function rankValue(r){
  if(r === 'J') return 11;
  if(r === 'Q') return 12;
  if(r === 'K') return 13;
  if(r === 'A') return 14;
  return Number(r);
}

function buildDeck(){
  // Full 52 -> then remove Jokers (none here), red face cards (J/Q/K ♥♦), and red Aces (A♥, A♦)
  const deck = [];
  for(const s of SUITS){
    for(const r of RANKS){
      // skip red face cards and red aces
      if((s === '♥' || s === '♦') && (r === 'J' || r === 'Q' || r === 'K')) continue;
      if((s === '♥' || s === '♦') && r === 'A') continue;
      const value = rankValue(r);
      // categorize
      let type = 'monster';
      if(s === '♦') type = 'weapon';
      if(s === '♥') type = 'potion';
      deck.push({suit:s, rank:r, value, type, id: `${s}${r}`});
    }
  }
  // After removal we expect 44 cards: 26 monsters, 9 weapons, 9 potions
  return deck;
}

// Map a card to an image file in the assets folder if present.
// Expected image filenames (place in `assets/`):
// heart.jpg
// club-1.jpg (values 2-5), club-2.jpg (6-10), club-3.jpg (J,Q,K,A)
// spade-1.jpg, spade-2.jpg, spade-3.jpg
// diamond-1.jpg (2-4), diamond-2.jpg (5-7), diamond-3.jpg (8-10)
function getCardImage(card){
  if(!card) return null;
  const base = ASSET_BASE;
  if(card.type === 'potion') return new URL('heart.jpg', base).toString();
  if(card.suit === '♣'){
    if(card.value >=2 && card.value <=5) return new URL('club-1.jpg', base).toString();
    if(card.value >=6 && card.value <=10) return new URL('club-2.jpg', base).toString();
    return new URL('club-3.jpg', base).toString();
  }
  if(card.suit === '♠'){
    if(card.value >=2 && card.value <=5) return new URL('spade-1.jpg', base).toString();
    if(card.value >=6 && card.value <=10) return new URL('spade-2.jpg', base).toString();
    return new URL('spade-3.jpg', base).toString();
  }
  if(card.suit === '♦'){
    if(card.value >=2 && card.value <=4) return new URL('diamond-1.jpg', base).toString();
    if(card.value >=5 && card.value <=7) return new URL('diamond-2.jpg', base).toString();
    if(card.value >=8 && card.value <=10) return new URL('diamond-3.jpg', base).toString();
    // face/ace diamonds shouldn't exist per deck rules, but fallback
    return new URL('diamond-3.jpg', base).toString();
  }
  return null;
}

// Preload expected asset images and keep a cache of availability.
const ASSET_BASE = new URL('../assets/', import.meta.url).toString();
const EXPECTED_ASSETS = [
  'heart.jpg',
  'club-1.jpg','club-2.jpg','club-3.jpg',
  'spade-1.jpg','spade-2.jpg','spade-3.jpg',
  'diamond-1.jpg','diamond-2.jpg','diamond-3.jpg',
  'deck.jpg'
];
const assetAvailable = {};
function preloadAssets(){
  EXPECTED_ASSETS.forEach(name=>{
    const img = new Image();
    img.src = new URL(name, ASSET_BASE).toString();
    img.onload = ()=>{ assetAvailable[name] = true; };
    img.onerror = ()=>{ assetAvailable[name] = false; };
  });
}

// Game state
let state = null;

function defaultState(){
  return {
    health: MAX_HEALTH,
    weapon: null, // {value, stack:[], lastDefeated}
    turn: 0,
    deck: [],
    discard: [],
    room: [],
    carried: null, // 4th card carried to next room
    prevAvoid: false,
    potionUsedThisRoom: false,
    log: [],
    seed: null
  };
}

function saveState(){
  try{ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch(e){ console.warn('save failed', e); }
}

function loadState(){
  try{
    const s = localStorage.getItem(STORAGE_KEY);
    if(!s) return null;
    return JSON.parse(s);
  }catch(e){ return null; }
}

// RNG from seed (simple mulberry32)
function seededRng(seed){
  let t = seed >>> 0;
  return ()=>{
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ t >>> 15, 1 | t);
    r ^= r + Math.imul(r ^ r >>> 7, 61 | r);
    return ((r ^ r >>> 14) >>> 0) / 4294967296;
  };
}

// Start a new game
function newGame({seed=null} = {}){
  state = defaultState();
  let deck = buildDeck();
  if(seed !== null){
    state.seed = seed;
    shuffle(deck, seededRng(Number(seed)));
  } else shuffle(deck);
  state.deck = deck; state.discard = []; state.log = [];
  state.health = MAX_HEALTH; state.turn = 0; state.weapon = null; state.carried = null; state.prevAvoid=false; state.potionUsedThisRoom=false;
  log(`New game started${seed?(' (seed='+seed+')'):''}`);
  drawRoom(); renderAll(); saveState();
}

function loadSavedGame(){
  const saved = loadState();
  if(saved){
    state = saved;
    log('Restarted from saved state');
  } else {
    log('No saved state found — starting new game');
    state = defaultState();
    newGame();
  }
  renderAll();
}

function log(text){
  const time = new Date().toLocaleTimeString();
  state.log.unshift({text,time});
  // keep to 200 entries
  if(state.log.length>200) state.log.length=200;
  renderLog(); saveState();
}

// Drawing: ensure room has 4 cards visible
function drawRoom(){
  // Place carried as first if present
  state.room = [];
  if(state.carried){ state.room.push(state.carried); state.carried = null; }
  while(state.room.length < 4 && state.deck.length>0){
    // deck top is at end (pop)
    state.room.push(state.deck.pop());
  }
  // Reset potion use for new room
  state.potionUsedThisRoom = false;
  state.turn += 1;
  log(`Drew Room (Turn ${state.turn})`);
  saveState(); renderAll();
  checkEnd();
}

// Avoid action: place all 4 cards on bottom of deck in order and draw next room.
function avoidRoom(){
  if(state.prevAvoid) return; // cannot avoid twice
  if(state.room.length === 0) return;
  // Bottom of deck will be beginning of array (unshift). Unshift in reverse so original room order is preserved at bottom-front.
  for(let i=state.room.length-1;i>=0;i--){
    state.deck.unshift(state.room[i]);
  }
  log('Avoided the Room');
  state.room = [];
  state.prevAvoid = true;
  saveState(); renderAll();
  drawRoom();
}

// Resolve a card at index in current room
function resolveCard(index){
  if(index<0 || index>=state.room.length) return;
  const card = state.room[index];
  // If no weapon and weapon rule applies later
  if(card.type === 'weapon'){
    // Equip immediately. Discard old weapon and its defeated monster stack.
    if(state.weapon){
      // push old weapon descriptor and its stack to discard
      state.discard.push({type:'weapon', value: state.weapon.value});
      if(state.weapon.stack && state.weapon.stack.length) state.discard.push(...state.weapon.stack);
      log(`Unequipped ♦${state.weapon.value}, its stack discarded`);
    }
    state.weapon = {value:card.value, stack:[], lastDefeated: card.value};
    log(`Equipped ♦${card.value}`);
    // the weapon card itself becomes the equipped weapon (not sent to discard)
  } else if(card.type === 'potion'){
    if(!state.potionUsedThisRoom){
      const heal = Math.min(MAX_HEALTH - state.health, card.value);
      state.health += heal;
      state.potionUsedThisRoom = true;
      log(`Used potion ♥${card.value}, healed ${heal}`);
      state.discard.push(card);
    } else {
      log(`Potion ♥${card.value} discarded (one potion per Room only)`);
      state.discard.push(card);
    }
  } else if(card.type === 'monster'){
    // Monster resolution
    const m = card;
    let damage = 0;
    let usedWeapon = false;
    if(state.weapon){
      // Weapon can only be used if monster.value <= weapon.lastDefeated (non-increasing sequence)
      // Tricky rule: when equipping a new weapon, lastDefeated is set to the weapon's value, allowing initial fights up to that value.
      if(m.value <= state.weapon.lastDefeated){
        // Weapon used
        damage = Math.max(0, m.value - state.weapon.value);
        usedWeapon = true;
        if(damage === 0){
          // Monster defeated: stack on weapon and update lastDefeated
          state.weapon.stack.push(m);
          state.weapon.lastDefeated = m.value;
          log(`Defeated ${m.suit}${m.rank} with weapon, stacked on weapon`);
        } else {
          // Not defeated: player takes damage (weapon does reduce damage if weapon.value < monster.value)
          state.health -= damage;
          log(`Fought ${m.suit}${m.rank} with weapon, took ${damage} damage`);
          // defeated? no -> send monster to discard
          state.discard.push(m);
        }
      } else {
        // Weapon cannot be used due to non-increasing rule -> bare-handed
        damage = m.value;
        state.health -= damage;
        log(`Weapon can't be used (non-increasing rule). Took ${damage} damage from ${m.suit}${m.rank}`);
        state.discard.push(m);
      }
    } else {
      // Bare-handed: full damage
        damage = m.value;
        state.health -= damage;
        log(`Bare-handed vs ${m.suit}${m.rank}, took ${damage} damage`);
        state.discard.push(m);
    }
  }

  // Remove resolved card from room
  state.room.splice(index,1);

  // Facing the room resets avoid restriction
  state.prevAvoid = false;

  // If we have resolved three (i.e., room length should be 1 left), carry the remaining card
  if(state.room.length === 1){
    state.carried = state.room[0];
    state.room = [];
    log('Carried last card to next Room');
  }

  // After resolution, check health and deck
  saveState(); renderAll(); checkEnd();
}

function checkEnd(){
  if(state.health <= 0){
    // Loss: score = negative sum of monster values left in the deck
    const remainingMonsters = state.deck.filter(c=>c.type==='monster');
    const sum = remainingMonsters.reduce((s,c)=>s+c.value,0);
    showGameOver(false, -sum);
    return true;
  }
  if(state.deck.length === 0 && state.room.length === 0 && !state.carried){
    // Win: cleared dungeon
    showGameOver(true, state.health);
    return true;
  }
  return false;
}

// Rendering
const el = {
  healthFill: ()=>document.getElementById('health-fill'),
  healthText: ()=>document.getElementById('health-text'),
  weaponPanel: ()=>document.getElementById('weapon-panel'),
  turnCounter: ()=>document.getElementById('turn-counter'),
  deckCount: ()=>document.getElementById('deck-count'),
  discardCount: ()=>document.getElementById('discard-count'),
  roomGrid: ()=>document.getElementById('room-grid'),
  logList: ()=>document.getElementById('log'),
  avoidBtn: ()=>document.getElementById('avoid'),
  drawNext: ()=>document.getElementById('draw-next')
};

function renderAll(){
  if(!state) return;
  // HUD
  const healthPct = Math.max(0, Math.min(100, Math.round((state.health/MAX_HEALTH)*100)));
  el.healthFill().style.width = healthPct + '%';
  el.healthText().textContent = `${Math.max(0,state.health)} / ${MAX_HEALTH}`;
  el.turnCounter().textContent = state.turn;
  el.deckCount().textContent = state.deck.length;
  el.discardCount().textContent = state.discard.length;
  // Weapon
  if(state.weapon){
    el.weaponPanel().textContent = `♦${state.weapon.value} — last:${state.weapon.lastDefeated}`;
  } else el.weaponPanel().textContent = '—';

  // Room
  const grid = el.roomGrid(); grid.innerHTML = '';
  state.room.forEach((c,i)=>{
    const cardEl = renderCard(c,i);
    grid.appendChild(cardEl);
  });

  // Buttons state
  el.avoidBtn().disabled = state.prevAvoid || state.room.length===0;
  el.drawNext().disabled = state.room.length>0; // only draw when room empty

  renderLog();
}

function renderCard(card,index){
  const outer = document.createElement('div');
  outer.className = `card ${card.type}`;
  // Ensure flipped state on the outer element so CSS selectors match
  outer.classList.add('flipped');
  outer.tabIndex = 0;
  outer.setAttribute('role','button');
  outer.setAttribute('aria-label', `${card.type} ${card.suit}${card.rank}`);
  const inner = document.createElement('div'); inner.className='card-inner flipped';
  const front = document.createElement('div'); front.className='face card-front';
  const back = document.createElement('div'); back.className='face card-back';

  const imgSrc = getCardImage(card);
  if(imgSrc){
    const img = document.createElement('img'); img.src = imgSrc; img.alt = `${card.suit}${card.rank}`;
    // graceful fallback if an image fails to load
    img.onerror = function(){
      const fallback = new URL('deck.jpg', ASSET_BASE).toString();
      if(assetAvailable['deck.jpg'] !== false) this.src = fallback;
      else this.style.display = 'none';
    };
    front.appendChild(img);
    const lbl = document.createElement('div'); lbl.className = 'card-label';
    const typeName = (card.type === 'potion') ? 'Potion' : (card.type === 'weapon') ? 'Weapon' : 'Monster';
    const spanType = document.createElement('div'); spanType.className = 'type'; spanType.textContent = typeName;
    const spanRS = document.createElement('div'); spanRS.className = 'rankSuit';
    const spanRank = document.createElement('span'); spanRank.className = 'rank-text'; spanRank.textContent = `${card.rank}`;
    const spanSuit = document.createElement('span'); spanSuit.className = 'suit-text'; spanSuit.textContent = `${card.suit}`;
    // add suit-specific class for coloring
    const suitMap = {'♦':'diamond','♥':'heart','♠':'spade','♣':'club'};
    const suitName = suitMap[card.suit] || 'club';
    spanSuit.classList.add(`suit-${suitName}`);
    spanRS.appendChild(spanRank); spanRS.appendChild(spanSuit);
    lbl.appendChild(spanType); lbl.appendChild(spanRS);
    front.appendChild(lbl);
  } else {
    const typeName = (card.type === 'potion') ? 'Potion' : (card.type === 'weapon') ? 'Weapon' : 'Monster';
    const lbl = document.createElement('div'); lbl.className = 'card-label';
    const spanType = document.createElement('div'); spanType.className = 'type'; spanType.textContent = typeName;
    const spanRS = document.createElement('div'); spanRS.className = 'rankSuit';
    const spanRank = document.createElement('span'); spanRank.className = 'rank-text'; spanRank.textContent = `${card.rank}`;
    const spanSuit = document.createElement('span'); spanSuit.className = 'suit-text'; spanSuit.textContent = `${card.suit}`;
    const suitMap = {'♦':'diamond','♥':'heart','♠':'spade','♣':'club'};
    const suitName = suitMap[card.suit] || 'club';
    spanSuit.classList.add(`suit-${suitName}`);
    spanRS.appendChild(spanRank); spanRS.appendChild(spanSuit);
    lbl.appendChild(spanType); lbl.appendChild(spanRS);
    front.appendChild(lbl);
  }

  back.textContent = 'Scoundrel';
  inner.appendChild(front); inner.appendChild(back);
  outer.appendChild(inner);

  // Click/keyboard resolves the card. We allow resolving cards one-by-one until 3 resolved.
  outer.addEventListener('click', (e)=>{ resolveCard(index); });
  outer.addEventListener('keydown', (e)=>{ if(e.key === 'Enter' || e.key === ' ') { e.preventDefault(); resolveCard(index); } });

  return outer;
}

function renderLog(){
  const list = el.logList(); list.innerHTML = '';
  for(const item of state.log){
    const d = document.createElement('div'); d.className='log-item';
    d.textContent = `${item.time} — ${item.text}`;
    list.appendChild(d);
  }
}

// Game over modal
function showGameOver(won,score){
  const modal = document.getElementById('game-over');
  const title = document.getElementById('game-over-title');
  const body = document.getElementById('game-over-body');
  title.textContent = won ? 'You Win!' : 'You Lose';
  body.innerHTML = `<p>Score: <strong>${score}</strong></p>`;
  modal.setAttribute('aria-hidden','false');
}

function hideHelp(){ document.getElementById('modal-help').setAttribute('aria-hidden','true'); }
function showHelp(){ document.getElementById('modal-help').setAttribute('aria-hidden','false'); }

// Wire up controls
function setupListeners(){
  document.getElementById('new-game').addEventListener('click', ()=>{
    const seed = document.getElementById('settings-seed')?.value || null;
    if(seed) newGame({seed}); else newGame();
  });
  document.getElementById('restart').addEventListener('click', ()=>{
    loadSavedGame();
  });
  document.getElementById('settings').addEventListener('click', showSettings);
  document.getElementById('settings-close').addEventListener('click', hideSettings);
  document.getElementById('apply-seed-btn').addEventListener('click', ()=>{
    const seed = document.getElementById('settings-seed').value;
    settings.seed = seed || null; saveSettings(); newGame({seed: settings.seed}); hideSettings();
  });
  document.getElementById('settings-volume').addEventListener('input', (e)=>{ settings.masterVolume = Number(e.target.value); saveSettings(); });
  document.getElementById('export-save').addEventListener('click', exportSave);
  document.getElementById('import-save').addEventListener('click', ()=>{ document.getElementById('import-file').click(); });
  document.getElementById('import-file').addEventListener('change', (e)=>{ if(e.target.files && e.target.files[0]) importSaveFile(e.target.files[0]); });
  document.getElementById('avoid').addEventListener('click', ()=>{ avoidRoom(); });
  document.getElementById('draw-next').addEventListener('click', ()=>{ drawRoom(); });
  document.getElementById('help').addEventListener('click', showHelp);
  document.getElementById('help-close').addEventListener('click', hideHelp);
  document.getElementById('go-new').addEventListener('click', ()=>{ document.getElementById('game-over').setAttribute('aria-hidden','true'); newGame(); });
  document.getElementById('go-restart').addEventListener('click', ()=>{ document.getElementById('game-over').setAttribute('aria-hidden','true'); loadSavedGame(); });

  // Keyboard accessibility: space/enter on avoid
  document.getElementById('avoid').addEventListener('keydown', (e)=>{ if(e.key==='Enter' || e.key===' ') e.preventDefault(); });

  // click outside modal to close help
  document.getElementById('modal-help').addEventListener('click', (e)=>{ if(e.target === e.currentTarget) hideHelp(); });
  // game over click outside
  document.getElementById('game-over').addEventListener('click', (e)=>{ if(e.target === e.currentTarget) document.getElementById('game-over').setAttribute('aria-hidden','true'); });

  document.getElementById('onboard-close').addEventListener('click', ()=>{
    const cb = document.getElementById('onboard-dontshow');
    if(cb && cb.checked) { settings.dismissedOnboard = true; saveSettings(); }
    hideOnboarding();
  });
}

// Initialization
function init(){
  const saved = loadState();
  if(saved){ state = saved; }
  else { state = defaultState(); }
  setupListeners();
  preloadAssets();
  loadSettings();
  // Show onboarding if not dismissed
  if(!settings.dismissedOnboard) showOnboarding();
  if(!state.deck || state.deck.length===0) newGame();
  else renderAll();
}

/* Settings and Onboarding */
const SETTINGS_KEY = 'scoundrel-settings-v1';
let settings = {masterVolume:1, seed:null, dismissedOnboard:false};
function saveSettings(){ try{ localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }catch(e){} }
function loadSettings(){ try{ const s = localStorage.getItem(SETTINGS_KEY); if(s) settings = JSON.parse(s); applySettingsToUI(); }catch(e){} }
function applySettingsToUI(){
  const sv = document.getElementById('settings-volume');
  const ss = document.getElementById('settings-seed');
  if(sv) sv.value = settings.masterVolume ?? 1;
  if(ss) ss.value = settings.seed ?? '';
}

function showSettings(){ document.getElementById('modal-settings').setAttribute('aria-hidden','false'); }
function hideSettings(){ document.getElementById('modal-settings').setAttribute('aria-hidden','true'); }

function showOnboarding(){ document.getElementById('modal-onboard').setAttribute('aria-hidden','false'); }
function hideOnboarding(){ document.getElementById('modal-onboard').setAttribute('aria-hidden','true'); }

function exportSave(){
  const data = JSON.stringify(state);
  const blob = new Blob([data], {type:'application/json'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'scoundrel-save.json'; document.body.appendChild(a); a.click(); a.remove();
}

function importSaveFile(file){
  const reader = new FileReader();
  reader.onload = ()=>{
    try{
      const obj = JSON.parse(reader.result);
      state = obj; saveState(); renderAll(); log('Imported save file');
      hideSettings();
    }catch(e){ log('Failed to import save: invalid JSON'); }
  };
  reader.readAsText(file);
}

init();

/*
Notes on tricky rules (worked examples):

- Non-increasing weapon usage:
  * You equip a weapon ♦8. Setting lastDefeated=8 allows you to use it against any monster <=8.
  * If you defeat a ♦8 vs ♣7, the weapon's lastDefeated becomes 7. The next monster you use the weapon on must be <=7 (non-increasing sequence).

- Potion restriction:
  * If you use a potion ♥5 in a Room, further potions in that same Room are automatically discarded and have no effect.

*/
