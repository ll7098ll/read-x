import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

// Web API keys identify the project and are public by design.
// Access is controlled by firestore.rules and the Auth authorized-domain list.
const firebaseConfig = {
  apiKey: 'AIzaSyBoXXxVbZINAfA7f4wWtu2vgtVVWv8x9U4',
  authDomain: 'read-x.firebaseapp.com',
  projectId: 'read-x',
  storageBucket: 'read-x.firebasestorage.app',
  messagingSenderId: '176028086526',
  appId: '1:176028086526:web:12edf23580f6dac219f5af',
};

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const db = getFirestore(firebaseApp);

// Local development against `npm run emulators`. The DEV check removes this from every production build,
// so a stray setting cannot point a deployed site at an emulator.
if (import.meta.env.DEV && import.meta.env.VITE_FIREBASE_EMULATOR === '1') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}
