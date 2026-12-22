export const NEXT_CODE = 'NIZ-1K9';
export const STAFF_PIN = '2912'; // Shared event convenience only. Not authentication.
const prefix = 'nitzanim_v1_station01_';
let memory = {};
export function store(k,v){memory[k]=v;try{localStorage.setItem(prefix+k,JSON.stringify(v));}catch{/* private mode */}}
export function load(k){try{return JSON.parse(localStorage.getItem(prefix+k)) ?? memory[k];}catch{return memory[k];}}
export const passed = () => load('pass') === true;
export function pass(){store('pass',true);}
export function setupGate(onPass){
 const logo=document.querySelector('#logo'), dialog=document.querySelector('#staff-dialog'), form=document.querySelector('#staff-form'), pin=document.querySelector('#staff-pin'), error=document.querySelector('#staff-error');
 const open=()=>{if(dialog.open)return;pin.value='';error.hidden=true;dialog.showModal();pin.focus();};
 let hold=0;const stop=()=>{clearTimeout(hold);hold=0;};
 const begin=()=>{stop();hold=setTimeout(()=>{hold=0;open();},1500);};
 logo.addEventListener('pointerdown',e=>{if(!e.isPrimary||e.button!==0)return;logo.setPointerCapture(e.pointerId);begin();});
 for(const event of ['pointerup','pointercancel','lostpointercapture','blur'])logo.addEventListener(event,stop);
 logo.addEventListener('contextmenu',e=>e.preventDefault());
 logo.addEventListener('keydown',e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();if(!e.repeat)begin();}});
 logo.addEventListener('keyup',e=>{if(['Enter',' '].includes(e.key))stop();});
 document.querySelector('#help').addEventListener('click',open);
 document.querySelector('#staff-close').addEventListener('click',()=>dialog.close());
 form.addEventListener('submit',e=>{e.preventDefault();if(pin.value!==STAFF_PIN){error.hidden=false;pin.select();return;}pass();dialog.close();onPass();});
 return open;
}
