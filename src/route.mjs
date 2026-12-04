import { INITIAL_CARGO,shiftCargo } from './cargo.mjs';
import { BASE_FEET,liftFoot,moveOriginal,placeFoot } from './feet.mjs';
import { beamReaction } from './reaction.mjs';

export const shift=(id,delta)=>({type:'cargo',id,delta});
export const fit=id=>({type:'fit',id});
export const lift=id=>({type:'lift',id});
export const slide=socket=>({type:'slide',socket});

export function freshBeam() {
  return {cargo:{...INITIAL_CARGO},feet:{...BASE_FEET},reaction:beamReaction(INITIAL_CARGO,BASE_FEET),history:[]};
}

export function dispatch(state,step) {
  const next={cargo:state.cargo,feet:state.feet};
  let action;
  if(step?.type==='cargo') {
    next.cargo=shiftCargo(state.cargo,step.id,step.delta);
    action=shift(step.id,step.delta);
  } else if(step?.type==='fit') {
    next.feet=placeFoot(state.feet,step.id);
    action=fit(step.id);
  } else if(step?.type==='lift') {
    next.feet=liftFoot(state.feet,step.id);
    action=lift(step.id);
  } else if(step?.type==='slide') {
    next.feet=moveOriginal(state.feet,step.socket);
    action=slide(step.socket);
  } else throw new Error('Choose a valid workshop action.');
  const attempted={...next,reaction:beamReaction(next.cargo,next.feet)};
  if(attempted.reaction.issues.length) return {state,accepted:false,attempted};
  const record={step:action,...attempted};
  return {state:{...attempted,history:[...state.history,record]},accepted:true,attempted};
}

export function replay(steps) {
  return steps.reduce((state,step)=>{
    const result=dispatch(state,step);
    if (!result.accepted) throw new Error('A saved recipe contains an unsafe move.');
    return result.state;
  },freshBeam());
}

export function undo(state) {
  return state.history.length ? replay(state.history.slice(0,-1).map(item=>item.step)) : state;
}

export function samplePlan(contract) {
  if(contract==='quick') return [fit('Q'),shift('glass',1),shift('coil',1),lift('P')];
  if(contract==='original') return [fit('J'),shift('glass',1),shift('coil',1),shift('coil',1),slide(5),lift('J'),shift('coil',-1)];
  throw new Error('Choose one of the two practice plans.');
}
