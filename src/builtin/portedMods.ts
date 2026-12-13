/** Catálogo de mods portados a India Engine (aparece en el menú "Mods"). */
export interface PortedMod {
  /** nombre de la carpeta del mod (mods/<id>) o id de la skin */
  id: string;
  name: string;
  desc: string;
  /** "mod" = contiene canciones; "skin" = se activa con un interruptor */
  kind: 'mod' | 'skin';
  tags: string[];
  /** autor original */
  author: string;
  /** zip instalable desde el menú (relativo al sitio); si no está instalado, aparece el botón INSTALAR */
  pack?: string;
  sizeMB?: number;
}

export const PORTED_MODS: PortedMod[] = [
  { id: 'Pico Mix', name: 'Pico Mix', kind: 'mod', author: 'Pico Mix (port a Psych)', tags: ['pico', 'nene', 'semana 1-7', 'erect', 'remix'],
    desc: 'Los Pico Mixes del juego base: Pico juega contra el elenco clásico, con cinemáticas, stages y personajes nuevos.' },
  { id: 'Song342', name: 'Song342 (Mod 36)', kind: 'mod', pack: './packs/Song342.zip', sizeMB: 16, author: 'Mod 36 · "hola extraño, disfruta de mi obsequio"', tags: ['song342', 'sonic', 'sonic.exe', 'javier', 'pico erect', 'picoerectfanmade', 'change stage json', 'exe'],
    desc: 'Dos canciones (song342 y picoerectfanmade) con stages de Javier y Sonic, eventos de cambio de stage, videos y scripts de UI clásica. Se instala desde aquí (16 MB) y se guarda en tu navegador.' },
  { id: 'sserafim', name: 'Sserafim BF', kind: 'skin', author: 'Skin de BF (Le Sserafim)', tags: ['skin', 'boyfriend', 'bf'],
    desc: 'Skin de Boyfriend: BF, navidad, auto y oscuro. Se activa o desactiva con ENTER.' },
];
