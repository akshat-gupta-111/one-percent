import { admin, redis } from '../server/core.js';
const run = async (req) => {
  try { return await admin(req, redis(process.env), process.env); } catch (e) { console.error(e); return Response.json({ error: 'Something went wrong. Try again in a minute.' }, { status: 500 }); }
};
export const POST = run;
export const GET = run;
