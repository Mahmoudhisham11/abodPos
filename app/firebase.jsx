import { getApp, getApps, initializeApp } from "firebase/app";
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyBjfPS9z-KBPCv-QQMZhU-Puf3461a2BFU",
  authDomain: "cashatabod.firebaseapp.com",
  projectId: "cashatabod",
  storageBucket: "cashatabod.firebasestorage.app",
  messagingSenderId: "422137345819",
  appId: "1:422137345819:web:df9513752c0722172545be"
}

// Initialize Firebase (مرة واحدة حتى مع الـ Hot Reload)
const isFirstInit = getApps().length === 0;
const app = isFirstInit ? initializeApp(firebaseConfig) : getApp();

function createDb() {
  // في المتصفح: كاش محلي دائم (IndexedDB) — المنتجات والبيانات تفضل متاحة لو النت قطع،
  // والتحميل بيبقى أسرع. على السيرفر (SSR) نستخدم الافتراضي.
  if (isFirstInit && typeof window !== "undefined") {
    try {
      return initializeFirestore(app, {
        localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      });
    } catch (error) {
      console.warn("Firestore persistent cache unavailable, using default:", error);
    }
  }
  return getFirestore(app);
}

export const db = createDb()
