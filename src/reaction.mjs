import { cargoMoment,TOTAL_MASS } from './cargo.mjs';
import { orderFeet,RATING } from './feet.mjs';

export const MAX_SINGLE_TORQUE = 2;

export function exactLoad(numerator,denominator) {
  const sign=denominator<0 ? -1 : 1;
  let a=Math.abs(numerator);
  let b=Math.abs(denominator);
  while(b) [a,b]=[b,a%b];
  return { numerator:sign*numerator/a, denominator:Math.abs(denominator)/a };
}

export function showLoad(fraction) {
  return fraction.denominator===1 ? String(fraction.numerator) : `${fraction.numerator}/${fraction.denominator}`;
}

export function beamReaction(cargo,feet) {
  const [left,right]=orderFeet(feet);
  const [leftId,leftX]=left;
  const moment=cargoMoment(cargo,leftX);
  if (!right) {
    const reactions = {[leftId]:exactLoad(TOTAL_MASS,1)};
    const issues = [];
    if (Math.abs(moment)>MAX_SINGLE_TORQUE) issues.push(`Single bearing ${leftId} would carry torque ${moment}, beyond ±${MAX_SINGLE_TORQUE}.`);
    if (TOTAL_MASS>RATING[leftId]) issues.push(`Bearing ${leftId} would carry load ${TOTAL_MASS} beyond its rating ${RATING[leftId]}.`);
    return { moment,reactions,issues };
  }
  const [rightId,rightX]=right;
  const span=rightX-leftX;
  const reactions = {[leftId]:exactLoad(TOTAL_MASS*span-moment,span),[rightId]:exactLoad(moment,span)};
  const issues = [];
  for (const [id,value] of Object.entries(reactions)) {
    if (value.numerator<0) issues.push(`Bearing ${id} would have to pull downward (${showLoad(value)}).`);
    else if (value.numerator>RATING[id]*value.denominator) issues.push(`Bearing ${id} would carry load ${showLoad(value)} beyond its rating ${RATING[id]}.`);
  }
  return { moment:null,reactions,issues };
}
