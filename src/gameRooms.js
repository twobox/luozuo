import { lazy } from 'react';

// Register game rooms here. Each import loads exactly that game's UI and scoped styles.
export const gameRooms = new Map([
  ['gomoku', lazy(() => import('../games/gomoku/Room.jsx').then(module => ({ default: module.Room })))],
  ['go', lazy(() => import('../games/go/Room.jsx').then(module => ({ default: module.Room })))],
  ['doudizhu', lazy(() => import('../games/doudizhu/Room.jsx').then(module => ({ default: module.Room })))],
  ['xiangqi', lazy(() => import('../games/xiangqi/Room.jsx').then(module => ({ default: module.Room })))],
  ['minesweeper', lazy(() => import('../games/minesweeper/Room.jsx').then(module => ({ default: module.Room })))],
  ['guess-number', lazy(() => import('../games/guess-number/Room.jsx').then(module => ({ default: module.Room })))],
  ['zhajinhua', lazy(() => import('../games/zhajinhua/Room.jsx').then(module => ({ default: module.Room })))],
  ['niuniu', lazy(() => import('../games/niuniu/Room.jsx').then(module => ({ default: module.Room })))],
  ['paodekuai', lazy(() => import('../games/paodekuai/Room.jsx').then(module => ({ default: module.Room })))],
  ['paodekuai-v2', lazy(() => import('../games/paodekuai-v2/Room.jsx').then(module => ({ default: module.Room })))],
  ['checkers', lazy(() => import('../games/checkers/Room.jsx').then(module => ({ default: module.Room })))],
  ['fengxin-mahjong', lazy(() => import('../games/fengxin-mahjong/Room.jsx').then(module => ({ default: module.Room })))],
  ['texas-holdem', lazy(() => import('../games/texas-holdem/Room.jsx').then(module => ({ default: module.Room })))],
  ['reversi', lazy(() => import('../games/reversi/Room.jsx').then(module => ({ default: module.Room })))],
  ['connect-four', lazy(() => import('../games/connect-four/Room.jsx').then(module => ({ default: module.Room })))],
  ['jungle', lazy(() => import('../games/jungle/Room.jsx').then(module => ({ default: module.Room })))],
  ['ludo', lazy(() => import('../games/ludo/Room.jsx').then(module => ({ default: module.Room })))],
  ['twenty-four', lazy(() => import('../games/twenty-four/Room.jsx').then(module => ({ default: module.Room })))],
  ['draw-guess', lazy(() => import('../games/draw-guess/Room.jsx').then(module => ({ default: module.Room })))],
  ['score-room', lazy(() => import('../games/score-room/Room.jsx').then(module => ({ default: module.Room })))],
  ['music-room', lazy(() => import('../games/music-room/Room.jsx').then(module => ({ default: module.Room })))],
  ['voice-room', lazy(() => import('../games/voice-room/Room.jsx').then(module => ({ default: module.Room })))],
]);

export const PlaceholderRoom = lazy(() => import('../games/placeholder/Room.jsx').then(module => ({ default: module.Room })));
