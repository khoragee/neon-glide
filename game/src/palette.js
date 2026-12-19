// One palette for the whole game: every module takes its colours from here.
import { hexToRgb } from './math.js';

export const PALETTE = {
  skyTop: hexToRgb('#05061c'),
  skyMid: hexToRgb('#2a0f55'),
  skyHorizon: hexToRgb('#d8327a'),
  sunCore: hexToRgb('#ffd36b'),
  sunEdge: hexToRgb('#ff3f8e'),
  cyan: hexToRgb('#29f3ff'),
  magenta: hexToRgb('#ff2bd6'),
  violet: hexToRgb('#8a4dff'),
  amber: hexToRgb('#ffb02e'),
  lime: hexToRgb('#7dff6a'),
  red: hexToRgb('#ff3b4e'),
  white: [1, 1, 1],
  terrainLow: hexToRgb('#120a26'),
  terrainHigh: hexToRgb('#1d1340'),
  rock: hexToRgb('#170e33'),
  water: hexToRgb('#061633'),
  runway: hexToRgb('#0c0c18'),
};

// CSS versions for the HUD and screens.
export const CSS = {
  cyan: '#29f3ff',
  magenta: '#ff2bd6',
  amber: '#ffb02e',
  lime: '#7dff6a',
  red: '#ff3b4e',
  violet: '#8a4dff',
  white: '#f4f2ff',
  panel: 'rgba(8, 6, 28, 0.62)',
  panelEdge: 'rgba(41, 243, 255, 0.55)',
};
