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
/** One evening, later with every device. Colours are what the sky bake and the lighting read. */
export interface Sky { hor: RGB; mid: RGB; zen: RGB; sun: number; cloud: number; sea: string }
const sky = (hor: string, mid: string, zen: string, sun: number, cloud: number, sea: string): Sky => ({ hor: hex(hor), mid: hex(mid), zen: hex(zen), sun, cloud, sea });
const EVENING: Sky[] = [
  sky('#ffb055', '#ee5a3c', '#5b3a74', 0.15, 0.46, '#2c1526'),
  sky('#ff9440', '#e2473a', '#4c2c6a', 0.12, 0.52, '#291325'),
  sky('#ff7d48', '#cf3a4c', '#40276a', 0.1, 0.42, '#251228'),
  sky('#ff7668', '#bd3a5e', '#432260', 0.09, 0.55, '#29122a'),
  sky('#ff9b4a', '#d5432f', '#392f66', 0.08, 0.4, '#24142a'),
  sky('#ff6230', '#b52c33', '#2d1b50', 0.06, 0.56, '#200f22'),
  sky('#ff8742', '#c0353a', '#3a1e4c', 0.05, 0.48, '#251122'),
  sky('#ff4e30', '#8c2038', '#1c133a', 0.03, 0.5, '#170c1f'),
  sky('#ffb63c', '#fb4a22', '#6a2040', 0.2, 0.6, '#300f1c'),
];
let n = 0;
const w = (name: string, dead: string, cable: string, cable2: string,
  body: string, prong: string, prop: [string, string, string], root: number, model: Part[]): World =>
  ({ name, dead, sky: EVENING[n++], cable: hex(cable), cable2: hex(cable2), body: hex(body), prong: hex(prong),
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
