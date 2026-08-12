/* ==========================================================================
   Al-Labwa | app.js
   طبقة مساعدة مشتركة تُحمَّل في كل صفحات النظام (بعد firebaseconfig.js)
   تشمل: الجلسة/التوكن، الحراسة (Auth Guard)، التنبيهات والأصوات، التنسيقات،
   مساعدات Firestore، والثيم.
   ========================================================================== */

const App = (() => {

  const SESSION_KEY = "labwa_session"; // { userId, branchId, companyId, username, fullName, token }

  /* ------------------------------------------------------------------ *
   * الجلسة المحلية
   * ------------------------------------------------------------------ */
  function getSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); }
    catch (e) { return null; }
  }
  function setSession(data) { localStorage.setItem(SESSION_KEY, JSON.stringify(data)); }
  function clearSession() { localStorage.removeItem(SESSION_KEY); }

  /* ------------------------------------------------------------------ *
   * حراسة الصفحات: يجب استدعاؤها في بداية كل صفحة محمية (ليست login/admin)
   * تتحقق من وجود جلسة، ثم تراقب التوكن لحظيًا لمنع تعدد الجلسات
   * ------------------------------------------------------------------ */
  function requireAuth(onReady) {
    const s = getSession();
    if (!s || !s.userId || !s.token) {
      redirectToLogin();
      return;
    }
    // مراقبة لحظية لتوكن المستخدم لإجباره على الخروج عند تسجيل دخول من جهاز آخر
    db.collection(COL.users).doc(s.userId).onSnapshot((doc) => {
      if (!doc.exists) { forceLogout("تم حذف حسابك من النظام."); return; }
      const data = doc.data();
      if (data.token !== s.token) {
        forceLogout("تم تسجيل الدخول لهذا الحساب من جهاز آخر.");
        return;
      }
      if (data.isActive === false) {
        forceLogout("تم إيقاف هذا الحساب من قبل الإدارة.");
        return;
      }
    });
    if (typeof onReady === "function") onReady(s);
  }

  function redirectToLogin() {
    const inFrame = window.self !== window.top;
    const target = "login.html";
    if (inFrame) { window.top.location.href = target; }
    else { window.location.href = target; }
  }

  function forceLogout(message) {
    clearSession();
    if (message) sessionStorage.setItem("labwa_logout_msg", message);
    redirectToLogin();
  }

  /* لصفحات المحتوى الفرعية: إن فُتحت مباشرة خارج index.html نعيد توجيهها للحاضنة */
  function ensureHostedInShell(pageFile) {
    if (window.self === window.top) {
      window.location.href = "index.html?page=" + pageFile;
    }
  }

  async function logout() {
    const s = getSession();
    if (s && s.userId) {
      try {
        await db.collection(COL.users).doc(s.userId).update({ token: null });
        await db.collection(COL.loginLog).add({
          branchId: s.branchId || null,
          userId: s.userId,
          type: "logout",
          timestamp: firebase.firestore.FieldValue.serverTimestamp()
        });
      } catch (e) { /* ignore */ }
    }
    clearSession();
    window.top.location.href = "login.html";
  }

  /* ------------------------------------------------------------------ *
   * تسجيل الدخول
   * ------------------------------------------------------------------ */
  async function sha256(text) {
    const enc = new TextEncoder().encode(text);
    const buf = await crypto.subtle.digest("SHA-256", enc);
    return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
  }

  function genToken() {
    return "tok_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 12);
  }

  async function login(username, password) {
    const passHash = await sha256(password);
    const snap = await db.collection(COL.users).where("username", "==", username.trim()).limit(1).get();
    if (snap.empty) throw new Error("اسم المستخدم غير موجود.");
    const userDoc = snap.docs[0];
    const u = userDoc.data();
    if (u.isActive === false) throw new Error("هذا الحساب موقوف حاليًا.");
    if (u.password !== passHash) throw new Error("كلمة المرور غير صحيحة.");

    const token = genToken();
    await db.collection(COL.users).doc(userDoc.id).update({
      token,
      lastLoginAt: firebase.firestore.FieldValue.serverTimestamp()
    });

    let branchName = "", companyId = null;
    if (u.branchId) {
      const b = await db.collection(COL.branches).doc(u.branchId).get();
      if (b.exists) { branchName = b.data().name; companyId = b.data().companyId; }
    }

    setSession({
      userId: userDoc.id, branchId: u.branchId || null, companyId,
      username: u.username, fullName: u.fullName || u.username,
      branchName, token
    });

    await db.collection(COL.loginLog).add({
      branchId: u.branchId || null, userId: userDoc.id, type: "login",
      timestamp: firebase.firestore.FieldValue.serverTimestamp()
    });

    return getSession();
  }

  /* ------------------------------------------------------------------ *
   * الأصوات والتنبيهات (Toast)
   * ------------------------------------------------------------------ */
  let audioCtx = null;
  function beep(freqStart, freqEnd, duration) {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freqStart, audioCtx.currentTime);
      osc.frequency.linearRampToValueAtTime(freqEnd, audioCtx.currentTime + duration);
      gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(); osc.stop(audioCtx.currentTime + duration);
    } catch (e) { /* ignore */ }
  }

  function playSound(type) {
    const file = type === "success" ? "sucsess.mp3" : "fail.mp3";
    const a = new Audio(file);
    a.volume = 0.6;
    a.play().catch(() => {
      // ملف الصوت غير متوفر بعد داخل المجلد → صوت بديل مُولَّد
      if (type === "success") beep(520, 880, 0.22); else beep(420, 180, 0.28);
    });
  }

  function ensureToastWrap() {
    let wrap = document.querySelector(".toast-wrap");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "toast-wrap";
      document.body.appendChild(wrap);
    }
    return wrap;
  }

  function toast(message, type = "info", withSound = true) {
    // إن كانت الصفحة محمّلة داخل iframe ضمن index.html، نُمرر الطلب للحاضنة
    // لتظهر التنبيهات فوق كامل الشاشة بدل الاقتصار على مساحة الإطار
    if (window.self !== window.top) {
      try {
        window.top.postMessage({ labwaToast: true, message, type, withSound }, "*");
        return;
      } catch (e) { /* fallback للعرض المحلي */ }
    }
    renderToastLocally(message, type, withSound);
  }

  function renderToastLocally(message, type, withSound) {
    const wrap = ensureToastWrap();
    const el = document.createElement("div");
    el.className = "toast " + type;
    const icon = type === "success" ? "✓" : type === "error" ? "✕" : "ℹ";
    el.innerHTML = `<span>${icon}</span><span>${message}</span>`;
    wrap.appendChild(el);
    if (withSound && (type === "success" || type === "error")) playSound(type);
    setTimeout(() => { el.style.opacity = "0"; el.style.transition = ".25s"; setTimeout(() => el.remove(), 250); }, 3200);
  }


  /* ------------------------------------------------------------------ *
   * تنسيقات الأرقام والتاريخ
   * ------------------------------------------------------------------ */
  function fmtNum(n) {
    n = Number(n || 0);
    return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  }
  function fmtIQD(n) { return fmtNum(n) + " د.ع"; }
  function fmtUSD(n) { return "$" + fmtNum(n); }
  function fmtDate(ts) {
    if (!ts) return "-";
    const d = ts.toDate ? ts.toDate() : new Date(ts);
    return d.toLocaleDateString("ar-IQ", { year: "numeric", month: "short", day: "numeric" }) +
      " - " + d.toLocaleTimeString("ar-IQ", { hour: "2-digit", minute: "2-digit" });
  }
  function startOfDay(d = new Date()) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function endOfDay(d = new Date()) { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; }
  function daysAgo(n) { const x = new Date(); x.setDate(x.getDate() - n); return x; }

  /* ------------------------------------------------------------------ *
   * مساعدات Firestore عامة
   * ------------------------------------------------------------------ */
  const FieldValue = () => firebase.firestore.FieldValue;
  const Timestamp = () => firebase.firestore.Timestamp;

  async function addDocWithId(colName, data) {
    const ref = db.collection(colName).doc();
    await ref.set({ ...data, createdAt: FieldValue().serverTimestamp() });
    return ref.id;
  }

  async function updateBalance(branchId, refId, refType, deltaOrValue, mode = "delta") {
    // يبحث عن رصيد موجود لهذا العنصر (حساب/صندوق) أو ينشئه
    const q = await db.collection(COL.balances)
      .where("branchId", "==", branchId).where("refId", "==", refId).limit(1).get();
    if (q.empty) {
      await addDocWithId(COL.balances, {
        branchId, refId, refType,
        actualBalance: mode === "delta" ? deltaOrValue : deltaOrValue,
        updatedAt: FieldValue().serverTimestamp()
      });
    } else {
      const doc = q.docs[0];
      const current = doc.data().actualBalance || 0;
      const next = mode === "delta" ? current + deltaOrValue : deltaOrValue;
      await doc.ref.update({ actualBalance: next, updatedAt: FieldValue().serverTimestamp() });
    }
  }

  function withLoading(btn, isLoading, labelWhileLoading = "جارِ الحفظ...") {
    if (!btn) return;
    if (isLoading) {
      btn.dataset.label = btn.innerHTML;
      btn.innerHTML = `<span class="loader" style="width:16px;height:16px;border-width:2px;"></span> ${labelWhileLoading}`;
      btn.disabled = true;
    } else {
      btn.innerHTML = btn.dataset.label || btn.innerHTML;
      btn.disabled = false;
    }
  }

  /* ------------------------------------------------------------------ *
   * الإشعارات (FCM) — تسجيل التوكن فقط. الإرسال الفعلي يتطلب Cloud Function
   * ------------------------------------------------------------------ */
  async function registerPushToken(userId) {
    if (!window.messaging) return null;
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return null;
      const token = await window.messaging.getToken({ vapidKey: window.FCM_VAPID_KEY });
      if (token && userId) {
        await db.collection(COL.users).doc(userId).update({ fcmToken: token });
      }
      window.messaging.onMessage((payload) => {
        const n = payload.notification || {};
        toast(n.body || n.title || "إشعار جديد", "info");
      });
      return token;
    } catch (e) { console.warn("تعذر تفعيل الإشعارات:", e); return null; }
  }

  return {
    getSession, setSession, clearSession, requireAuth, redirectToLogin, forceLogout,
    ensureHostedInShell, logout, login, sha256, genToken,
    toast, renderToastLocally, playSound,
    fmtNum, fmtIQD, fmtUSD, fmtDate, startOfDay, endOfDay, daysAgo,
    addDocWithId, updateBalance, withLoading, FieldValue, Timestamp,
    registerPushToken
  };
})();

