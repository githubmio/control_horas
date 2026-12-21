// Configuración de Firebase para compartir los datos con un código.
//
// Mientras esto sea null, la app funciona igual que siempre (solo en el dispositivo)
// y en Ajustes aparece un aviso de que falta configurar Firebase.
//
// Cómo rellenarlo (5 minutos, gratis): mira el apartado "Compartir con un código"
// del README. Al final de ese proceso Firebase te enseña un bloque
// `const firebaseConfig = { ... }`: copia aquí solo lo que hay entre las llaves.
//
// Estos valores NO son secretos (van dentro de cualquier app web que use Firebase);
// lo que protege los datos son las reglas de firestore.rules.

export const firebaseConfig = {
  apiKey: 'AIzaSyB1VE6AOlcOX3_kfFhGl0nu_FrCYImY18s',
  authDomain: 'compartido-62b1a.firebaseapp.com',
  projectId: 'compartido-62b1a',
  storageBucket: 'compartido-62b1a.firebasestorage.app',
  messagingSenderId: '76690103901',
  appId: '1:76690103901:web:c691a8930aa1b1d73337b4',
};

// Ejemplo:
// export const firebaseConfig = {
//   apiKey: 'AIza...',
//   authDomain: 'mi-proyecto.firebaseapp.com',
//   projectId: 'mi-proyecto',
//   storageBucket: 'mi-proyecto.appspot.com',
//   messagingSenderId: '1234567890',
//   appId: '1:1234567890:web:abcdef',
// };
