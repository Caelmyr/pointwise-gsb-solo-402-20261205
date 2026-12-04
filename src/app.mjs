import { LENGTH,MASS } from './cargo.mjs';
import { RATING } from './feet.mjs';
import { showLoad } from './reaction.mjs';
import { dispatch,fit,freshBeam,lift,replay,samplePlan,shift,slide,undo } from './route.mjs';
import { acceptDelivery,receiptRows } from './acceptance.mjs';
import { decode,encode,open,save,SESSION_KEY } from './session.mjs';

const id=name=>document.getElementById(name);
const names={glass:'Glass',coil:'Coil',token:'Token'};
let state=freshBeam();

function make(tag,className,text) {
  const node=document.createElement(tag);
  if(className) node.className=className;
  if(text!==undefined) node.textContent=text;
  return node;
}

function loadText(check) {
  const values=Object.entries(check.reactions).map(([foot,fraction])=>`${foot} ${showLoad(fraction)} of ${RATING[foot]}`);
  if(check.moment!==null) values.push(`torque ${check.moment}`);
  return values.join(' · ');
}

function format(step) {
  if(step.type==='cargo') return `Slide ${names[step.id].toLowerCase()} ${step.delta>0?'right':'left'}`;
  if(step.type==='fit') return `Fit bearing ${step.id}`;
  if(step.type==='lift') return `Lift bearing ${step.id}`;
  return `Slide original P to ${step.socket}`;
}

function paintBeam() {
  const cells=[];
  for(let x=0;x<LENGTH;x++) {
    const cell=make('div','beam-cell');
    const load=Object.keys(state.cargo).find(key=>state.cargo[key]===x);
    const foot=Object.keys(state.feet).find(key=>state.feet[key]===x);
    cell.dataset.slot=x;
    const crate=make('span','crate'+(load?' '+load:''),load?`${names[load]} ${MASS[load]}`:'');
    if(load) { cell.dataset.load=load; crate.title=`${names[load]} has mass ${MASS[load]}`; }
    const seat=make('span','socket',String(x));
    if(x===5) seat.classList.add('target');
    const resting=make('span','foot'+(foot?' fitted':''),foot??'');
    if(foot) { cell.dataset.foot=foot; resting.title=`Bearing ${foot} at ${x}`; }
    cell.append(crate, seat, resting);
    cells.push(cell);
  }
  id('beam').replaceChildren(...cells);
  id('moves').textContent=`${state.history.length} accepted moves`;
  id('reaction').textContent=loadText(state.reaction);
}

function paintTickets() {
  const status=acceptDelivery(state);
  id('delivery-summary').textContent=`Cargo slots 3, 6 and 8 ${status.matchingCargo?'occupied in order':'pending'}. One bearing at socket 5 ${status.singleAtFive?`(${status.atFive})`:'pending'}.`;
  for(const key of ['quick','original']) {
    const card=document.querySelector(`[data-ticket=${key}]`);
    card.dataset.ready=String(status[key]);
    card.querySelector('b').textContent=status[key]?'Ready':'Pending';
  }
}

function paintLog() {
  id('history').replaceChildren(...state.history.map(row=>make('li','',`${format(row.step)} · ${loadText(row.reaction)}`)));
  id('undo').disabled=!state.history.length;
  id('open').disabled=localStorage.getItem(SESSION_KEY)===null;
}

function paint() { paintBeam(); paintTickets(); paintLog(); }

function message(label,isError=false) {
  id('notice').textContent=label;
  id('notice').dataset.error=String(isError);
}

function safe(callback) {
  try { callback(); }
  catch(error) { message(error.message,true); }
  paint();
}

function apply(step) {
  safe(()=>{
    const move=dispatch(state,step);
    if(!move.accepted) {
      message(`${format(step)} refused. ${move.attempted.reaction.issues.join(' ')} Proposed: ${loadText(move.attempted.reaction)}.`,true);
      return;
    }
    state=move.state;
    message(`${format(step)} accepted.`);
  });
}

function download(bytes,type,filename) {
  const anchor=make('a');
  anchor.href=URL.createObjectURL(new Blob([bytes],{type}));
  anchor.download=filename;
  anchor.click();
  setTimeout(()=>URL.revokeObjectURL(anchor.href),500);
}

id('left').onclick=()=>apply(shift(id('load').value,-1));
id('right').onclick=()=>apply(shift(id('load').value,1));
for(const foot of ['Q','J']) id(`fit${foot}`).onclick=()=>apply(fit(foot));
for(const foot of ['P','Q','J']) id(`lift${foot}`).onclick=()=>apply(lift(foot));
id('slideP').onclick=()=>apply(slide(state.feet.P===5?4:5));
id('reset').onclick=()=>safe(()=>{state=freshBeam(); message('Beam reset.');});
id('undo').onclick=()=>safe(()=>{state=undo(state); message('Last accepted move undone.');});
for(const route of ['quick','original']) id(`example-${route}`).onclick=()=>safe(()=>{
  state=replay(samplePlan(route));
  message('Practice moves replayed from a fresh beam.');
});
id('save').onclick=()=>safe(()=>{save(localStorage,state); message('Beam session saved.');});
id('open').onclick=()=>safe(()=>{state=open(localStorage); message('Beam session opened and replayed.');});
id('export').onclick=()=>download(encode(state),'application/json','bearing-shift-session.json');
id('import').onchange=async event=>{
  const file=event.target.files[0];
  event.target.value='';
  if(!file) return;
  try {
    const raw=await file.text();
    safe(()=>{state=decode(raw); message('Beam session imported and replayed.');});
  } catch(error) { message(error.message,true); }
};
id('csv').onclick=()=>download(receiptRows(state).map(row=>row.join(',')).join('\n')+'\n','text/csv','bearing-shift-ledger.csv');
paint();
