export const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'AIzaSyBEDXogRdk6Lx3STBZEqO2eX-_dx893Lfs',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'nomadix-a6e69.firebaseapp.com',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'nomadix-a6e69',
  storageBucket:
    process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || 'nomadix-a6e69.firebasestorage.app',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || '1087387228323',
  appId:
    process.env.EXPO_PUBLIC_FIREBASE_APP_ID || '1:1087387228323:web:31cd4950293fd27def0716',
  measurementId: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID || 'G-921K6MK6QV',
};

let firebaseAppInstance = null;

export function getFirebaseApp() {
  if (firebaseAppInstance) return firebaseAppInstance;
  try {
    const { initializeApp, getApps, getApp } = require('firebase/app');
    firebaseAppInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    return firebaseAppInstance;
  } catch {
    return null;
  }
}

export default firebaseConfig;
