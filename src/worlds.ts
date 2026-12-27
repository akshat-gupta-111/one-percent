export type RGB = [number, number, number];
export const hex = (h: string): RGB => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
/** x y z  sx sy sz  corner-radius  colour(0 = body, 1 = accent, 2 = screen) */
export type Part = [number, number, number, number, number, number, number, number];
export interface World {
  name: string; dead: string; sky: Sky;
  cable: RGB; cable2: RGB; body: RGB; prong: RGB; prop: [RGB, RGB, RGB]; model: Part[]; root: number;
}
/** Each device has its own hour, and the hours run once around the clock. The sky bake and all lighting read this. */
export interface Sky {
  time: string; hor: RGB; mid: RGB; zen: RGB; lit: RGB; dark: RGB; // sky, then bright and shaded sides of clouds
  glow: RGB; disk: RGB; light: RGB; amb: number; // halo, sun or moon, and how they light the track
  el: number; high: number; cloud: number; side: number; // disk height, shadow steepness, cloud cover, how one-sided the sky is
  stars: number; aurora: number; sea: string; num: RGB;
}
const sky = (time: string, c: string, el: number, high: number, cloud: number, side: number, amb: number, sea: string, stars = 0, aurora = 0, num = '#fff6e3'): Sky => {
  const [hor, mid, zen, lit, dark, glow, disk, light] = c.split(' ').map((h) => hex('#' + h));
  return { time, hor, mid, zen, lit, dark, glow, disk, light, amb, el, high, cloud, side, stars, aurora, sea, num: hex(num) };
};
const HOURS: Sky[] = [
  //            horizon middle zenith cloud-lit cloud-dark halo disk light
  sky('7:10 pm', 'ff9440 e2473a 4c2c6a ffa05a 5a2440 ff7329 ffe9b0 ffc796', 0.13, 0.62, 0.5, 1, 0.42, '#291325'),
  sky('8:20 pm', 'e8788a 6a4a9c 1f2a63 f08aa0 2c2a5c e0607a ff9a70 b9a4e6', -0.05, 0.55, 0.52, 0.85, 0.44, '#17173c', 0.35),
  sky('10:45 pm', '2c4a86 14265a 070d2c 3f5a96 0c1433 7fa4ff f1f5ff a9c4ff', 0.21, 0.8, 0.56, 0.45, 0.36, '#07102a', 1),
  sky('2:30 am', '1c5a66 0d2348 050820 24566a 081026 4fd6b0 d9fff0 8fe6d2', 0.27, 0.9, 0.66, 0.2, 0.35, '#041423', 1, 1),
  sky('5:50 am', 'ffc2a0 d889b4 5a6cb8 ffd0b8 6a5a94 a8583c fff0d8 ffd0c0', 0.05, 0.42, 0.46, 0.9, 0.36, '#2a2a52', 0.12, 0, '#4a2a6e'),
  sky('8:30 am', 'ffe0b0 86c2ec 3a80d0 fff6e6 8fb0d4 806236 fffbe8 ffeccc', 0.23, 0.75, 0.5, 0.5, 0.3, '#0d4468', 0, 0, '#0f3f70'),
  sky('12:00 pm', 'a8dcf4 4aa6ea 1a66c8 ffffff a4bed8 fff6d8 ffffff fffaf0', 1.15, 1.9, 0.48, 0.1, 0.3, '#04506e', 0, 0, '#ffffff'),
  sky('4:15 pm', 'f8d490 8fb4c8 4a78b0 fff0cc 8c8c9c 7c5a28 fff6d0 ffe0a4', 0.24, 0.7, 0.44, 0.6, 0.32, '#1c4256', 0, 0, '#233a5c'),
  sky('6:20 pm', 'ffc83c ff8a2a b0482c ffdc70 a04428 c07416 fffbe0 ffd488', 0.17, 0.58, 0.58, 0.7, 0.4, '#4a1f14'),
];
let n = 0;
const w = (name: string, dead: string, cable: string, cable2: string,
  body: string, prong: string, prop: [string, string, string], root: number, model: Part[]): World =>
  ({ name, dead, sky: HOURS[n++], cable: hex(cable), cable2: hex(cable2), body: hex(body), prong: hex(prong),
    prop: prop.map(hex) as [RGB, RGB, RGB], model, root });

export const WORLDS: World[] = [
  w('Earbuds', 'Earbuds died', '#fffaf0', '#f3d9a6', '#2a2440', '#d9dcea', ['#fffdf6', '#2a2440', '#ffe9a8'], 0,
    [[0, .6, 0, 1.3, 1.2, 1.2, .6, 0], [.1, -.5, 0, .5, 1.7, .5, .25, 0], [-.55, .65, 0, .5, .7, .7, .25, 1]]),
  w('Phone', 'Phone died', '#ffffff', '#bfdcf2', '#1c2350', '#dfe6f5', ['#1c2350', '#ffffff', '#bfe9ff'], 3,
    [[0, 0, 0, 1.5, 3, .25, .12, 0], [0, 0, .1, 1.3, 2.75, .12, .05, 2], [-.4, 1, -.18, .5, .5, .15, .07, 1]]),
  w('Laptop', 'Laptop died', '#fbf8ff', '#cdbdf5', '#2b1b57', '#e6e0f7', ['#f3eeff', '#2b1b57', '#7a5be8'], 5,
    [[0, -.9, .9, 3, .18, 2, .08, 0], [0, .15, -.15, 3, 2, .16, .08, 0], [0, .15, -.05, 2.7, 1.7, .1, .04, 2]]),
  w('Headset', 'Headset died', '#fff1f5', '#e58fb0', '#3b1430', '#4c1030', ['#fff4f8', '#4c1030', '#ffd9e7'], 7,
    [[0, 0, 0, 2.6, 1.3, 1.1, .5, 0], [0, 0, .5, 2.2, .9, .4, .2, 1], [0, .1, -1, 2.3, .5, 1.6, .25, 2]]),
  w('Scooter', 'Scooter died', '#fbfffe', '#b3e6e2', '#0b3d4a', '#dff5f3', ['#0b3d4a', '#ffffff', '#ffd23f'], 2,
    [[0, -1, 0, .5, .2, 2.8, .1, 0], [0, .3, -1.3, .18, 2.8, .18, .09, 0], [0, 1.7, -1.3, 1.5, .18, .18, .09, 1], [0, -1.3, 1.3, .25, .8, .8, .4, 2], [0, -1.3, -1.3, .25, .8, .8, .4, 2]]),
  w('Car', 'Car died', '#ffffff', '#b9c6ff', '#0e1547', '#dfe5ff', ['#ffffff', '#0e1547', '#ffd23f'], 4,
    [[0, -.2, 0, 1.9, .8, 4, .3, 0], [0, .5, .2, 1.6, .8, 2, .35, 1], [-.9, -.6, 1.2, .35, .8, .8, .4, 1], [.9, -.6, 1.2, .35, .8, .8, .4, 1], [-.9, -.6, -1.2, .35, .8, .8, .4, 1], [.9, -.6, -1.2, .35, .8, .8, .4, 1]]),
  w('House', 'House went dark', '#fff6e8', '#e0a566', '#3a2a4d', '#43230c', ['#fffaf2', '#3a2a4d', '#ffcf5c'], 1,
    [[0, -.5, 0, 2.4, 2, 2.4, .08, 0], [0, .75, 0, 2.8, .5, 2.8, .12, 1], [0, 1.15, 0, 1.8, .5, 1.8, .12, 1], [0, -.4, 1.2, .8, .8, .1, .04, 2]]),
  w('City', 'City blacked out', '#f4f4ff', '#a7abea', '#ffd23f', '#ffffff', ['#4a50a8', '#ffd86b', '#7a81e6'], 6,
    [[0, 0, 0, 1.2, 5, 1.2, .06, 0], [1.2, -1, .3, 1, 3, 1, .06, 2], [-1.1, -.6, -.2, .9, 3.8, .9, .06, 2], [0, 2.7, 0, .15, 1, .15, .07, 1], [.2, 1, .61, .5, .3, .06, .02, 1], [-.2, -.6, .61, .5, .3, .06, .02, 1]]),
  w('Sun', 'Sun went out', '#fffbe8', '#f0a63a', '#40215c', '#40215c', ['#ffffff', '#ff9d1c', '#ffe03d'], 8,
    [[0, 0, 0, 2.4, 2.4, 2.4, 1.2, 1], [2, 0, 0, .9, .3, .3, .15, 0], [-2, 0, 0, .9, .3, .3, .15, 0], [0, 2, 0, .3, .9, .3, .15, 0], [0, -2, 0, .3, .9, .3, .15, 0]]),
];
export const world = (d: number) => WORLDS[d % WORLDS.length];
/** After the Sun it keeps going: Earbuds 2, Phone 2, … */
export const deviceName = (d: number) => {
  const lap = Math.floor(d / WORLDS.length);
  return world(d).name + (lap ? ` ${lap + 1}` : '');
};
export const DANGER = hex('#ff3b30');
export const CHARGE = hex('#2fd158');
