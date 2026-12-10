import { activarFilasLaterales } from './ui/lateral';
import { activarSensacion } from './ui/sensacion';
import { activarVibracionClic, pedirPersistenciaSiInstalada, pintarFranja, registrarServiceWorker } from './ui/arranque';
import { iniciarCancion } from './ui/cancion';
import { activarFondo } from './ui/fondo';
import { iniciarLista } from './ui/lista';
import { iniciarTema } from './ui/tema';

activarSensacion();
activarFilasLaterales();
activarFondo();
iniciarTema();
activarVibracionClic();
pintarFranja();
iniciarCancion();
iniciarLista();
registrarServiceWorker();
pedirPersistenciaSiInstalada();
