/* ==========================================================================
   Al-Labwa | firebaseconfig.js
   تهيئة Firebase (Firestore + Messaging) — يُحمَّل بعد سكربتات Firebase compat
   الاستخدام في كل صفحة:
   <script src="https://www.gstatic.com/firebasejs/10.13.2/firebase-app-compat.js"></script>
   <script src="https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore-compat.js"></script>
   <script src="https://www.gstatic.com/firebasejs/10.13.2/firebase-messaging-compat.js"></script>
   <script src="firebaseconfig.js"></script>
   <script src="app.js"></script>
   ========================================================================== */

const firebaseConfig = {
  apiKey: "AIzaSyAztMicrmOYEzHXFqsirugrBFo3x5Jr_rs",
  authDomain: "al-labwa.firebaseapp.com",
  projectId: "al-labwa",
  storageBucket: "al-labwa.firebasestorage.app",
  messagingSenderId: "333929622536",
  appId: "1:333929622536:web:860bdb24363c768ba9b5bd",
  measurementId: "G-221374TYX9"
};

// مفتاح VAPID الخاص بإشعارات الويب (Web Push)
const FCM_VAPID_KEY = "BKRowb8TrVdni0Bv5BVqzrm4IVqk5uB7lRB5627NSrmcX9xcS_rvAB9S11j9GlSiVbn-Q5KfMPKLydJ0hxUWPAA";

firebase.initializeApp(firebaseConfig);

// نجعلها متاحة بشكل عام لكل الصفحات
window.db = firebase.firestore();
window.FCM_VAPID_KEY = FCM_VAPID_KEY;

// تفعيل التخزين المؤقت دون اتصال (يحسّن السرعة على الهاتف) — تجاهل الخطأ إن كان مفعّلاً مسبقًا في تبويب آخر
try {
  window.db.enablePersistence({ synchronizeTabs: true }).catch(() => {});
} catch (e) {}

// Messaging (اختياري - يعمل فقط على https أو localhost وبعد منح الإذن)
window.messaging = null;
try {
  if (firebase.messaging && firebase.messaging.isSupported && firebase.messaging.isSupported()) {
    window.messaging = firebase.messaging();
  } else if (firebase.messaging) {
    window.messaging = firebase.messaging();
  }
} catch (e) {
  console.warn("Messaging غير مدعوم في هذا المتصفح:", e);
}

/* أسماء المجموعات (Collections) — مركزية لتفادي الأخطاء الإملائية عبر المشروع */
window.COL = {
  companies: "companies",              // الشركات
  branches: "branches",                // الأفرع
  users: "users",                      // المستخدمين
  boxes: "boxes",                      // الصناديق
  accounts: "accounts",                // الحسابات
  customers: "customers",              // الزبائن
  balances: "balances",                // الأرصدة
  exchangeTransactions: "exchangeTransactions", // حركات التصريف
  financialTransactions: "financialTransactions", // حركات مالية
  accountMatchLog: "accountMatchLog",  // سجل مطابقة الحسابات
  dollarMatchLog: "dollarMatchLog",    // سجل مطابقة الدولار
  loginLog: "loginLog"                 // سجل الدخول للنظام
};