import { world } from './worlds.ts';
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const PER: Record<string, string[]> = {
  Earbuds: ['Only the left one was working anyway.', 'You will now hear everyone on this train.', 'Time to pretend you’re still listening to something.'],
  Phone: ['You were holding it at a weird angle, weren’t you.', 'The map was open. You needed that turn.', 'Mom was calling.', 'It had been on low power mode since lunch.'],
  Laptop: ['Unsaved. Obviously.', 'The meeting continues without you.', 'It was going to update for 40 minutes anyway.'],
  Headset: ['Welcome back to the living room.', 'You are now facing the wall.', 'The real world has worse graphics.'],
  Scooter: ['Now it’s just a very heavy scooter.', 'You’re walking. Uphill.', 'Eleven blocks to go.'],
  Car: ['The next charger is 40 miles away and in use.', 'You trusted the range estimate.', 'Hazards on. Dignity off.'],
  House: ['The fridge just made a noise.', 'You flipped a light switch anyway. Everyone does.', 'The router took it hardest.'],
  City: ['For the first time in years, stars.', 'Everyone is out on their balcony.', 'The elevator had people in it.'],
  Sun: ['Eight minutes until anyone notices.', 'You had one job.', 'Put a jacket on.'],
};
const ANY = ['One notification. That’s all it took.', 'It was probably an email.', 'Someone liked your photo from 2016.', 'Your screen time report is ready.', 'A group chat claimed another one.'];
const NEAR = ['The outlet was right there.', 'It could taste 100.', 'That one is going to bother you.'];
export function quip(device: number, pct: number) {
  if (pct >= 88) return pick(NEAR);
  return pick(Math.random() < 0.6 ? PER[world(device).name] : ANY);
}
