// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";

// Your web app's Firebase configuration
const firebaseConfig = {
   apiKey: import.meta.env.VITE_FIREBASE_APIKEY,
  authDomain: "intervai-f02d2.firebaseapp.com",
  projectId: "intervai-f02d2",
  storageBucket: "intervai-f02d2.firebasestorage.app",
  messagingSenderId: "1014610856533",
  appId: "1:1014610856533:web:a39288af3fa88f7474e2dc"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

const auth = getAuth(app);

const provider = new GoogleAuthProvider();

export { auth, provider };