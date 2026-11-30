// Estado puro del documento de muro (ola 1, P1-W): el store, los pasos por tipo y los resúmenes y estados de cada paso.
// La página lo conecta en la ola 2; aquí no hay React ni DOM.

export {
  WALL_HISTORY_LIMIT,
  canRedo,
  canUndo,
  createWallState,
  dirty,
  isResultCurrent,
  reduceWall,
  sameDoc,
  type WallAction,
  type WallDocState,
  type WallHistory,
} from './reducer';
export { createWallStore, type WallStore } from './store';
export { stepOfPath, wallStepRules, wallSteps, type WallStep, type WallStepRule } from './steps';
export { wallStepStates } from './stepStates';
export { SUMMARY_MAX_CHARS, num } from './summaries';
