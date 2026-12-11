// Highest score each game can legitimately produce, with headroom. Games with a fixed
// formula get tight caps; endless and betting games get generous ones. Submissions
// above the cap are rejected so a single forged score can't top a ranking.
export const SCORE_CAPS = {
  memory: 1000, reaction: 5000, quiz: 1000, hangman: 500,
  shiritori: 5000, minesweeper: 1000, lightsout: 2000, solitaire: 5000, reversi: 5000,
  sudoku: 1000, minigolf: 1000, pinpull: 1000, watersort: 2000, snake: 10000,
  whackamole: 20000, sokoban: 100000, slide: 200000, gaterunner: 100000,
  typing: 100000, simon: 100000, aimtrainer: 100000, pong: 100000, fighter: 100000,
  shooting: 100000, monster: 1000000, highlow: 1000000, blockpuzzle: 1000000,
  fruitmerge: 1000000, breakout: 1000000, hitblow: 2000, tetris: 10000000, runner: 10000000,
  pinball: 10000000, blackjack: 10000000, roulette: 10000000, slot: 10000000
};
// Every game the client lists must appear here (tests/game-ids.mjs checks both sides).
export const GAME_IDS = new Set(Object.keys(SCORE_CAPS));
