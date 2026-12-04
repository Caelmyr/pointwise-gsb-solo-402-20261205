import { replay } from './route.mjs';

export const SESSION_KEY='bearing-shift/workshop-v1';

export function encode(state) {
  return JSON.stringify({version:1,steps:state.history.map(item=>item.step)},null,2);
}

export function decode(text) {
  let parsed;
  try { parsed=JSON.parse(text); }
  catch { throw new Error('The session file is invalid JSON.'); }
  if(parsed?.version!==1 || !Array.isArray(parsed.steps)) throw new Error('The session file format is unsupported.');
  return replay(parsed.steps);
}

export function save(storage,state) {
  storage.setItem(SESSION_KEY,encode(state));
}

export function open(storage) {
  const raw=storage.getItem(SESSION_KEY);
  if(raw===null) throw new Error('There is no saved beam session.');
  return decode(raw);
}
