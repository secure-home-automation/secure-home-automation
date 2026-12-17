// Firebase web config for the planning poker app.
// These values are NOT secrets: they only identify the Firebase project.
// Access is enforced by the Firestore security rules (firestore.rules),
// which only let the team's Google accounts read or write anything.
// Paste the config from Firebase console > Project settings > Your apps > Web app.
export const firebaseConfig = {
  apiKey: "PASTE_API_KEY",
  authDomain: "PASTE_PROJECT_ID.firebaseapp.com",
  projectId: "PASTE_PROJECT_ID",
  storageBucket: "PASTE_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "PASTE_SENDER_ID",
  appId: "PASTE_APP_ID",
};
