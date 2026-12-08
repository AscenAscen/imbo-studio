// Firebase 연결 (단지 아틀라스와 같은 프로젝트)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import * as A from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import * as F from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { FIREBASE_CONFIG, OWNER_EMAIL } from "./config.js";

export const CONFIG_OK = !String(FIREBASE_CONFIG.apiKey).startsWith("여기에") && !OWNER_EMAIL.startsWith("내이메일");
export const OWNER = OWNER_EMAIL.trim().toLowerCase();

export const app = CONFIG_OK ? initializeApp(FIREBASE_CONFIG) : null;
export const auth = app ? A.getAuth(app) : null;

// 기기에 자료를 저장해 두는 방식 (빠른 검색·무료 사용량 절약·인터넷 약할 때도 보기)
let _db = null;
if (app) {
  try {
    _db = F.initializeFirestore(app, {
      localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() })
    });
  } catch (e) {
    _db = F.getFirestore(app);
  }
}
export const db = _db;
export { A, F };
