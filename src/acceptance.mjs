import { showLoad } from './reaction.mjs';

const ORDER={glass:3,coil:6,token:8};

export function acceptDelivery(state,moves=state.history.length) {
  const matchingCargo=Object.entries(ORDER).every(([key,slot])=>state.cargo[key]===slot);
  const atFive=Object.entries(state.feet).filter(([,slot])=>slot===5).map(([id])=>id).at(0)??null;
  const singleAtFive=Object.keys(state.feet).length===1 && atFive!==null;
  const base=matchingCargo && singleAtFive;
  return {matchingCargo,singleAtFive,atFive,moves,
    quick:base && atFive==='Q' && moves<=4, original:base && atFive==='P' && moves<=7};
}

export function receiptRows(state) {
  const header=['Move','Action','Glass slot','Coil slot','Token slot','P slot','Q slot','J slot','Torque','P load','Q load','J load','Quick ticket','Original ticket'];
  const rows=state.history.map((item,index)=>{
    const action={cargo:`${item.step.id} ${item.step.delta>0?'right':'left'}`,fit:`fit ${item.step.id}`,lift:`lift ${item.step.id}`,slide:`slide P to ${item.step.socket}`}[item.step.type];
    const travel=acceptDelivery(item,index+1);
    const loads=['P','Q','J'].map(id=>item.reaction.reactions[id]?showLoad(item.reaction.reactions[id]):'');
    return [index+1,action,item.cargo.glass,item.cargo.coil,item.cargo.token,item.feet.P??'',item.feet.Q??'',item.feet.J??'',item.reaction.moment??'',...loads,travel.quick,travel.original];
  });
  return [header,...rows];
}
