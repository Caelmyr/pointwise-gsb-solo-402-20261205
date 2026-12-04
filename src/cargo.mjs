export const LENGTH = 9;
export const MASS = Object.freeze({glass:3, coil:2, token:1});
export const INITIAL_CARGO = Object.freeze({glass:2, coil:5, token:8});
export const TOTAL_MASS = Object.values(MASS).reduce((total, mass) => total + mass, 0);

export function cargoMoment(cargo, about) {
  return Object.entries(MASS).reduce((sum,[id,mass]) => sum + (cargo[id] - about) * mass, 0);
}

export function shiftCargo(cargo,id,delta) {
  if (!Object.hasOwn(MASS,id) || (delta !== -1 && delta !== 1)) throw new Error('Choose a named load and one neighboring slot.');
  const target = cargo[id] + delta;
  if (target < 0 || target >= LENGTH) throw new Error(`Slot ${target} is off the beam.`);
  if (Object.values(cargo).includes(target)) throw new Error(`Slot ${target} already holds a load.`);
  return { ...cargo, [id]:target };
}
