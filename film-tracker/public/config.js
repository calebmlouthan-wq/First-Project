// Fill these in once (see film-tracker/README.md). All three are meant to sit in a web page; none is a password.
export default {
  // Firebase console → Project settings → Your apps → Web app → "firebaseConfig"
  firebase: {
    apiKey: 'AIzaSyDeWQsYAv11vHruGi6TU8-TAiAu6yjspN4',
    authDomain: 'film-tracker-5ddd3.firebaseapp.com',
    projectId: 'film-tracker-5ddd3',
    appId: '1:552291092788:web:8e3849c7018870512afd61',
  },
  // Google Cloud console → APIs & Services → Credentials → "Web client (auto created by Google Service)" → Client ID
  googleClientId: '552291092788-v3jbe41h4jtd6ikhgjgl95l2q4n42djn.apps.googleusercontent.com',
  // themoviedb.org → Settings → API → "API Read Access Token"
  // shortcut: this token is visible to anyone who opens the page; if it gets abused, move TMDB calls behind a Firebase Function.
  tmdbToken: 'eyJhbGciOiJIUzI1NiJ9.eyJhdWQiOiI2YzkzNDE1YjFkNTNkY2ViMzQ0ZmVhNjM2MDI0MjY4OCIsIm5iZiI6MTc5NjkzNjE2NS45NDU5OTk5LCJzdWIiOiI2YjFiMTFlNWYwMWZlNDYwNDhlMmM3NjQiLCJzY29wZXMiOlsiYXBpX3JlYWQiXSwidmVyc2lvbiI6MX0.dp0LD-T5Ass4jP2i_Hy1ZycHCE4EjF7tL17aJ0vLgk8',
};
