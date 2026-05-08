import { initializeApp } from 'firebase/app';
import { collection, doc, getDocs, getFirestore, updateDoc } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: 'AIzaSyBjfPS9z-KBPCv-QQMZhU-Puf3461a2BFU',
  authDomain: 'cashatabod.firebaseapp.com',
  projectId: 'cashatabod',
  storageBucket: 'cashatabod.firebasestorage.app',
  messagingSenderId: '422137345819',
  appId: '1:422137345819:web:df9513752c0722172545be',
};

const SOURCE_TEXT = 'المصظفى جروب';
const TARGET_TEXT = 'المصطفى جروب';
const DRY_RUN = process.argv.includes('--dry-run');

const COLLECTIONS = [
  'abodDebts',
  'abodReports',
  'abodUsers',
  'debtPayments',
  'expenseCategories',
  'expenses',
  'expensesReports',
  'invoices',
  'numbers',
  'operations',
  'payments',
  'products',
  'sales',
  'treasury',
];

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function replaceInValue(value) {
  if (typeof value === 'string') {
    const replaced = value.split(SOURCE_TEXT).join(TARGET_TEXT);
    return { value: replaced, changed: replaced !== value };
  }

  if (Array.isArray(value)) {
    let changed = false;
    const next = value.map((item) => {
      const result = replaceInValue(item);
      if (result.changed) changed = true;
      return result.value;
    });
    return { value: next, changed };
  }

  if (isPlainObject(value)) {
    let changed = false;
    const next = {};
    for (const [key, item] of Object.entries(value)) {
      const result = replaceInValue(item);
      if (result.changed) changed = true;
      next[key] = result.value;
    }
    return { value: next, changed };
  }

  return { value, changed: false };
}

async function processCollection(collectionName) {
  const snapshot = await getDocs(collection(db, collectionName));
  let updatedCount = 0;

  for (const item of snapshot.docs) {
    const original = item.data();
    const transformed = replaceInValue(original);

    if (!transformed.changed) continue;

    const path = `${collectionName}/${item.id}`;
    if (DRY_RUN) {
      console.log(`[DRY-RUN] Updated: ${path}`);
    } else {
      await updateDoc(doc(db, collectionName, item.id), transformed.value);
      console.log(`Updated: ${path}`);
    }
    updatedCount += 1;
  }

  return { scanned: snapshot.size, updated: updatedCount };
}

async function main() {
  console.log(`Starting fix script${DRY_RUN ? ' (dry-run)' : ''}...`);
  console.log(`Replacing "${SOURCE_TEXT}" -> "${TARGET_TEXT}"`);

  const summary = {};
  let totalScanned = 0;
  let totalUpdated = 0;

  for (const collectionName of COLLECTIONS) {
    try {
      const result = await processCollection(collectionName);
      summary[collectionName] = result;
      totalScanned += result.scanned;
      totalUpdated += result.updated;
      console.log(
        `Collection "${collectionName}": scanned ${result.scanned}, updated ${result.updated}`
      );
    } catch (error) {
      summary[collectionName] = { scanned: 0, updated: 0, error: error.message };
      console.error(`Collection "${collectionName}" failed:`, error.message);
    }
  }

  console.log('--- Summary ---');
  for (const [name, stats] of Object.entries(summary)) {
    if (stats.error) {
      console.log(`${name}: ERROR (${stats.error})`);
      continue;
    }
    console.log(`${name}: scanned=${stats.scanned}, updated=${stats.updated}`);
  }
  console.log(`Total scanned: ${totalScanned}`);
  console.log(`Total updated: ${totalUpdated}`);
  console.log(DRY_RUN ? 'Dry-run finished.' : 'Finished.');
}

main().catch((error) => {
  console.error('Script failed:', error);
  process.exitCode = 1;
});
