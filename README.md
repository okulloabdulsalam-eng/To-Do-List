# My planner

## Set up cloud backup (email)
1. In https://console.firebase.google.com create a project and register a Web app.
2. Copy `apiKey`, `authDomain`, `projectId` and `appId` into `firebase-config.js`.
3. Authentication > Sign-in method: enable Email/Password.
4. Authentication > Settings > Authorized domains: add `yourname.github.io`.
5. Create a Firestore database, then publish these rules:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

## New phone
Open the app, then Settings > Cloud backup > Sign in > Show cloud backups > Restore this backup.

## Install and use offline
1. Open your https:// link while online and check Settings says "Ready to use offline".
2. Android (Chrome): menu > Add to Home screen > Install. iPhone (Safari): Share > Add to Home Screen.
3. Open it from the new icon. On iPhone the installed app may start empty: restore a backup in Settings.
