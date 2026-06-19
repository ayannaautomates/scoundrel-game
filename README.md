# Scoundrel — Solo Dungeon Card Game (Static Web)

This is a vanilla HTML/CSS/JavaScript implementation of *Scoundrel*, a solo dungeon-crawl card game. The project is self-contained and requires no build step — open `index.html` in any modern browser.

Features
- Full game rules implemented (deck setup, draw/avoid, weapons/potions/monsters).
- Fisher–Yates shuffle (optionally seedable via prompt).
- Accessible UI: keyboard operable, ARIA live regions, focus styles, respects `prefers-reduced-motion`.
- LocalStorage persistence for Restart.
- Responsive layout and tasteful micro-interactions.

Files
- `index.html` — App shell, HUD, Room grid, Action Log, Modals, Controls.
- `styles.css` — Theme variables, responsive layout, card styles, flip animation.
- `app.js` — Game logic (deck creation, shuffle, state model, rendering, actions, persistence).

How to run
1. Open `index.html` in a browser (no server required).
2. Click `New Game` to start; you may optionally enter a numeric seed for deterministic shuffles.

Gameplay summary
- Start at 20 health. Draw until 4 cards are visible — the Room.
- You can either Avoid the Room (place the 4 cards under the deck — cannot avoid twice in a row) or Face the Room.
- When facing, resolve 3 of the 4 cards (any order). The remaining 4th card is carried into the next Room.
- Cards:
  - Weapon (♦): equips immediately; old weapon and its defeated stack go to discard; new weapon's history resets.
  - Potion (♥): heals by its value (capped at 20). Only one potion per Room has effect.
  - Monster (♣/♠): bare-handed takes full damage, with weapon damage = monster − weapon (min 0). If defeated (weapon ≥ monster) the monster is stacked on the weapon and updates the weapon's last defeated value. A weapon may only be used on monsters ≤ last defeated (non-increasing sequence).

Scoring
- Win: clear the dungeon deck (score = remaining health).
- Loss: health ≤ 0 (score = negative sum of remaining monster values in the deck).

Accessibility notes
- Action Log is an ARIA live region.
- All interactive elements are focusable and keyboard-operable.
- Focus styles are visible and `prefers-reduced-motion` is honored.

Development notes
- Implemented with no external dependencies. The shuffle has an optional seeded RNG (via prompt on New Game) for reproducible runs.

If you'd like, I can:
- Add a guided tutorial overlay.
- Improve visuals (card art, SVG suits).
- Add export/import save files for sharing runs.
