import app from './app.js';
import { config } from './config/index.js';
import { dbStore } from './data/dbStore.js';
import { persistenceEnabled, restoreSnapshot, SNAPSHOT_PATH, startAutoSave } from './data/storePersistence.js';

const PORT = config.port;

async function start() {
  // Keep promos across restarts: load the saved store, then keep saving changes
  await dbStore.initStore();
  if (persistenceEnabled()) {
    try {
      const restored = restoreSnapshot(dbStore);
      console.log(
        restored === null
          ? `💾 Store snapshot: none yet, starting from seed data (${SNAPSHOT_PATH})`
          : `💾 Store snapshot: restored ${restored} promo list(s) from ${SNAPSHOT_PATH}`
      );
    } catch (err) {
      console.error(`💾 Store snapshot could not be read, starting from seed data: ${(err as Error).message}`);
    }
    startAutoSave(dbStore);
  }
  await dbStore.ensureIrHeadUser(); // older saved data has no IR Head account yet

  app.listen(PORT, () => {
    console.log(`=======================================================`);
    console.log(`🌲 SPAR PROMO APPROVAL SYSTEM - BACKEND API`);
    console.log(`=======================================================`);
    console.log(`🚀 Server running on: http://localhost:${PORT}`);
    console.log(`📡 Health Check:      http://localhost:${PORT}/api/health`);
    console.log(`🔒 Environment:       ${config.nodeEnv}`);
    console.log(`=======================================================`);

    console.log('📦 Product master & sales: Microsoft Fabric warehouse');
  });
}

start();
