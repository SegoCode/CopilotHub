import { $, initLogoFallback } from './dom.js';
import { initWave } from './wave.js';
import { initPricing } from './pricing.js';
import { initHub } from './hub.js';
import { initDiagnostics } from './diagnostics.js';
import { initSync } from './sync.js';

initLogoFallback();
initWave();

const splash = $('#splash');
const snapshot = $('#snapshot');
const datasets = {};

const pricing = initPricing({ datasets, snapshot });
const { renderDiagnostics } = initDiagnostics({
  datasets,
  getPricingState: pricing.getState,
  snapshot
});

let sync;
initHub({
  datasets,
  splash,
  onRetry: key => sync?.refreshSource(key),
  onIconsUpdated: () => pricing.render()
});

splash.showModal();
setTimeout(() => splash.close(), 3500);

sync = initSync({
  datasets,
  splash,
  renderDiagnostics,
  onWebdevEmpty: () => pricing.renderBoards()
});
