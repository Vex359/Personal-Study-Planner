const firebaseConfig = {
  apiKey: "AIzaSyBu4Rc9ankjLHvENhhCV3rMZ3M76QJPGEU",
  authDomain: "study-planner-6ded4.firebaseapp.com",
  projectId: "study-planner-6ded4",
  storageBucket: "study-planner-6ded4.firebasestorage.app",
  messagingSenderId: "207816547363",
  appId: "1:207816547363:web:a1887635b4e12ff6c56596"
};

let db = null;
let isFirebaseReady = false;
let unsubscribe = null;
let isProcessingRemoteChange = false;

async function initFirebase() {
  try {
    firebase.initializeApp(firebaseConfig);
    db = firebase.firestore();
    isFirebaseReady = true;
    console.log("Firebase initialized");
    return true;
  } catch (e) {
    console.error("Firebase init error:", e);
    return false;
  }
}

async function loadFromFirebase() {
  if (!db || !isFirebaseReady) return null;
  try {
    const doc = await db.collection("appData").doc("state").get();
    if (doc.exists) {
      return doc.data().state;
    }
  } catch (e) {
    console.error("Load from Firebase error:", e);
  }
  return null;
}

async function saveToFirebase(state) {
  if (!db || !isFirebaseReady) return;
  try {
    await db.collection("appData").doc("state").set({ state }, { merge: true });
  } catch (e) {
    console.error("Save to Firebase error:", e);
  }
}

function subscribeToFirebaseChanges(callback) {
  if (!db || !isFirebaseReady) return;
  unsubscribe = db.collection("appData").doc("state").onSnapshot((doc) => {
    if (doc.exists && !isProcessingRemoteChange) {
      isProcessingRemoteChange = true;
      callback(doc.data().state);
      setTimeout(() => { isProcessingRemoteChange = false; }, 100);
    }
  });
}

function unsubscribeFromFirebase() {
  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
  }
}
