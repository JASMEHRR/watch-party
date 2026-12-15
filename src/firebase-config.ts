/**
 * Firebase web config for "Sign in with Google" (Pro codes belong to one Google account).
 * This config is public by design; it is safe to commit. Leave the fields empty to turn sign-in off.
 * Paste the values from Firebase console > Project settings > Your apps > Web app > SDK setup and configuration.
 */
export const firebaseConfig = {
  apiKey: 'AIzaSyCJK5IxSx8tCjrwZOV2_yqCpPW7MLvNHNM',
  // Sign-in runs through the site's own address (vercel.json forwards /__/auth to Firebase),
  // so Google's popup shows onepieceit.vercel.app instead of the Firebase project id.
  authDomain: 'onepieceit.vercel.app',
  projectId: 'project-c9a32ca6-3478-4eeb-b36',
  appId: '1:172088939396:web:d850660cd78e655328c3d1',
};
