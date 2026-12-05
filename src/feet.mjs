export const BASE_FEET = Object.freeze({P:4});
export const RATING = Object.freeze({P:6,Q:6,J:4});
export const SPARE_SOCKET = Object.freeze({Q:5,J:6});

export function orderFeet(feet) {
  return Object.entries(feet).sort((left,right) => left[1] - right[1]);
}

export function placeFoot(feet,id) {
  if (!Object.hasOwn(SPARE_SOCKET,id) || Object.hasOwn(feet,id)) throw new Error('Choose an available spare bearing.');
  const socket = SPARE_SOCKET[id];
  if (Object.keys(feet).length !== 1) throw new Error('The beam already has two bearings.');
  if (Object.values(feet).includes(socket)) throw new Error(`Socket ${socket} is already in use.`);
  return { ...feet, [id]:socket };
}

export function moveOriginal(feet,target) {
  if (!Object.hasOwn(feet,'P') || Object.keys(feet).length !== 2) throw new Error('Support the beam with two bearings before sliding the original bearing.');
  if (![4,5].includes(target) || Math.abs(feet.P - target) !== 1) throw new Error('The original bearing slides only between sockets 4 and 5.');
  if (Object.values(feet).includes(target)) throw new Error(`Socket ${target} is already in use.`);
  return {...feet, P:target};
}

export function liftFoot(feet,id) {
  if (Object.keys(feet).length !== 2 || !Object.hasOwn(feet,id)) throw new Error('Only lift a fitted bearing while a second bearing is in place.');
  const next={...feet};
  delete next[id];
  return next;
}
