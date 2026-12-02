'use strict';
const $ = id => document.getElementById(id);
const kinds = ['Rifornimento','Manutenzione','Spesa','Entrata','Percorso','Lettura','Lista di controllo'];
const epoch = Date.UTC(2001,0,1);
const money = cents => (cents/100).toLocaleString('it-IT',{style:'currency',currency:'EUR'});
const fmt = n => n.toLocaleString('it-IT');
const instant = seconds => new Date(epoch + seconds*1000);
const seconds = date => (date.getTime()-epoch)/1000;
const dateLabel = seconds => instant(seconds).toLocaleDateString('it-IT');
const uid = () => {
  const b=crypto.getRandomValues(new Uint8Array(16)); b[6]=(b[6]&15)|64; b[8]=(b[8]&63)|128;
  const h=Array.from(b,v=>v.toString(16).padStart(2,'0')).join('');
  return [h.slice(0,8),h.slice(8,12),h.slice(12,16),h.slice(16,20),h.slice(20)].join('-');
};
let setupError='', integrated=false, fuelRef=null;
let backup, revision, selected, tab='journal', onSave, busy=false, pendingRefresh=null, readingImport=false, search='';
const car = (data=backup) => data.garage.cars.find(c=>c.id===selected);
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
function button(label,fn){const b=node('button',label);b.type='button';b.onclick=fn;return b}
function status(text){$('status').textContent=text}
async function request(options){
  const res=await fetch('api/garage',{cache:'no-store',...options});
  let json;try{json=await res.json()}catch{throw Error('Sessione non disponibile. Riapri Autorimessa da Home Assistant.')}
  if(!res.ok)throw Error(json.error||'Accesso non disponibile. Riapri il garage da Home Assistant.');
  return json;
}
function refresh(){
  if(pendingRefresh||busy||readingImport||$('modal').open)return;
  pendingRefresh=loadGarage().finally(()=>{pendingRefresh=null});
}
async function loadGarage(){
  try{
    const data=await request();
    if(busy||$('modal').open)return;
    const changed=revision!==data.revision;
    integrated=data.integrated;
    setupError=data.setupError||'';
    backup=data.backup;revision=data.revision;
    if(!car())selected=backup.garage.selected||backup.garage.cars[0]?.id;
    if(changed)render();
    syncStatus(data);
  }catch(e){status(e.message+' Controlla la connessione.')}
}
function syncStatus(data, fallback=''){
  status(data.pending ? 'Garage salvato. Invii a rendiCo in attesa: '+data.pending+'. '+(data.syncError||setupError) : fallback);
  if(data.pending && integrated)$('status').append(button('Riprova invio',async e=>{
    e.currentTarget.disabled=true;
    try{
      const response=await fetch('api/fuel-sync',{method:'POST',headers:{'X-Autorimessa':'1'}});
      if(!response.ok)throw Error();
      syncStatus(await response.json(),'Invio a rendiCo completato.');
    }catch{syncStatus({pending:data.pending,syncError:'Connessione non disponibile.'})}
  }));
}
function dialog(title,save,submit='Salva',importDialog=false){
  if(!backup||busy||((pendingRefresh||readingImport)&&!importDialog))return false;
  fuelRef=null;
  $('fields').replaceChildren();$('formError').textContent='';$('modalTitle').textContent=title;
  $('submit').hidden=!save;$('submit').textContent=submit;onSave=save;
  $('modal').showModal();return true;
}
function field(name,title,type,value='',opts={}){
  const label=node('label',title);
  const el=node(type==='select'?'select':type==='textarea'?'textarea':'input');
  if(type==='select')for(const v of opts.choices)el.add(new Option(v,v));
  else if(type!=='textarea')el.type=type;
  el.name=name;
  if(type==='checkbox')el.checked=!!value;else el.value=value??'';
  for(const k of ['required','min','max','step','maxLength'])if(k in opts)el[k]=opts[k];
  label.append(el);$('fields').append(label);return el;
}
function localDate(d){return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
$('form').onsubmit=async e=>{
  e.preventDefault();if(busy||!onSave)return;
  const candidate=JSON.parse(JSON.stringify(backup));
  const form=new FormData($('form'));
  busy=true;$('submit').disabled=true;$('close').disabled=true;
  try{
    const result=onSave(candidate,form)||candidate;
    const response=await request({method:'PUT',headers:{'Content-Type':'application/json','X-Autorimessa':'1'},body:JSON.stringify({revision,backup:result,fuel:fuelRef})});
    const added=result.garage.cars.find(c=>!backup.garage.cars.some(old=>old.id===c.id));
    revision=response.revision;backup=result;if(added)selected=added.id;else if(!car())selected=result.garage.selected||result.garage.cars[0]?.id;
    $('modal').close();render();syncStatus(response,fuelRef?'Rifornimento registrato anche in rendiCo.':'Salvataggio completato.');
  }catch(err){$('formError').textContent=err.message+' Se necessario, chiudi e aggiorna la pagina prima di riprovare.'}
  finally{busy=false;$('submit').disabled=false;$('close').disabled=false}
};
$('close').onclick=()=>$('modal').close();
$('modal').oncancel=e=>{if(busy)e.preventDefault()};
function addCar(){
  if(!dialog('Aggiungi veicolo',(b,f)=>{
    const c={id:uid(),name:f.get('name').trim(),make:f.get('make'),model:f.get('model'),fuel:f.get('fuel'),plate:f.get('plate'),initialKm:Number(f.get('km')),year:'',vin:'',budget:0,events:[],dues:[]};
    if(!c.name)throw Error('Inserisci il nome del veicolo.');
    b.garage.cars.push(c);b.garage.selected=c.id;
  }))return;
  field('name','Nome del veicolo','text','',{required:true,maxLength:80});
  field('make','Marca','text');field('model','Modello','text');field('plate','Targa','text');
  field('fuel','Alimentazione','select','Benzina',{choices:['Benzina','Diesel','GPL','Metano','Elettricità','Altro']});
  field('km','Chilometri iniziali','number',0,{required:true,min:0,max:9999999});
}
function activity(kind,prior){
  const draft=prior||{id:uid(),kind,date:seconds(new Date()),title:'',fuel:car().fuel,full:false,station:'',payment:'',notes:'',cents:0,destination:'',items:[],checks:[]};
  if(!dialog(prior?'Modifica registrazione':kind,(b,f)=>{
    const target=car(b);const entry=prior?target.events.find(e=>e.id===prior.id):{...draft};
    entry.kind=kind;entry.date=seconds(new Date(f.get('date')));entry.title=f.get('title').trim();
    if(f.get('km')==='')delete entry.km;else entry.km=Number(f.get('km'));
    if(f.has('amount'))entry.cents=Math.round(Number(f.get('amount'))*100);
    if(f.has('quantity')){entry.quantity=Number(f.get('quantity'));entry.fuel=f.get('fuel');entry.full=f.has('full');entry.station=f.get('station')}
    if(f.has('payment'))entry.payment=f.get('payment');if(f.has('destination'))entry.destination=f.get('destination');
    entry.notes=f.get('notes');
    if(kind===kinds[6])entry.checks=Array.from($('fields').querySelectorAll('[data-check]'),el=>({id:el.dataset.check,name:el.dataset.name,done:el.checked})).concat(String(f.get('newChecks')).split('\n').map(s=>s.trim()).filter(Boolean).map(name=>({id:uid(),name,done:false})));
    if(f.has('refund')){
      entry.rendico={person:f.get('person').trim(),paid:f.get('refund')==='Sì',day:f.get('date').slice(0,10)};
      if(!entry.rendico.person||!entry.cents)throw Error('Indica la persona e un importo positivo per rendiCo.');
      fuelRef={car:target.id,event:entry.id};
    }
    if(!prior)target.events.push(entry);
  }))return;
  field('date','Data e ora','datetime-local',localDate(instant(draft.date)),{required:true});
  field('km','Contachilometri (km)','number',draft.km,{min:0,max:9999999});
  field('title','Descrizione','text',draft.title,{required:![kinds[0],kinds[5]].includes(kind),maxLength:200});
  if(kinds.slice(0,4).includes(kind)){
    field('amount','Importo (€)','number',prior?draft.cents/100:'',{min:0,max:99999999,step:0.01,required:true});
    field('payment','Pagamento','text',draft.payment);
  }
  if(kind===kinds[0]){
    if(setupError)$('fields').append(node('p',setupError+' Il pieno resterà in attesa di invio.'));
    field('refund','Hai già ricevuto il rimborso completo in anticipo?','select',draft.rendico?(draft.rendico.paid?'Sì':'No'):'',{choices:['','Sì','No'],required:true});
    field('person','Chi ti rimborsa? (nome in rendiCo)','text',draft.rendico?.person,{required:true,maxLength:60});
    const fuel=field('fuel','Carburante','select',draft.fuel,{choices:[...new Set([draft.fuel,'Benzina','Diesel','GPL','Metano','Elettricità','Altro'])]});
    const qty=field('quantity','Quantità','number',draft.quantity,{min:0.001,max:99999,step:0.001,required:true});
    const unit=()=>qty.parentNode.firstChild.textContent='Quantità ('+(fuel.value==='Elettricità'?'kWh':fuel.value==='Metano'?'kg':'L')+')';fuel.onchange=unit;unit();
    field('station','Distributore','text',draft.station);field('full','Pieno completo','checkbox',draft.full);
  }
  if(kind===kinds[4])field('destination','Destinazione','text',draft.destination);
  if(kind===kinds[6]){
    for(const check of draft.checks){const input=field(check.id,check.name,'checkbox',check.done);input.dataset.check=check.id;input.dataset.name=check.name}
    field('newChecks','Nuove voci (una per riga)','textarea');
  }
  field('notes','Note','textarea',draft.notes);
  for(const item of draft.items)$('fields').append(node('p',item.name+' · '+money(item.cents)));
}
function due(prior){
  if(!dialog(prior?'Modifica scadenza':'Nuova scadenza',(b,f)=>{
    const d=prior?car(b).dues.find(d=>d.id===prior.id):{id:uid()};
    d.title=f.get('title').trim();d.done=f.has('done');
    if(!d.title||(!f.get('date')&&!f.get('km')))throw Error('Inserisci il titolo e almeno una soglia tra data e km.');
    if(f.get('date'))d.date=seconds(new Date(f.get('date')+'T12:00'));else delete d.date;
    if(f.get('km'))d.km=Number(f.get('km'));else delete d.km;
    if(!prior)car(b).dues.push(d);
    if(prior&&!prior.done&&d.done&&(d.repeatMonths>0||d.repeatKm>0)){
      const next={...d,id:uid(),done:false};
      if(d.repeatMonths>0&&d.date!=null){const dt=instant(d.date);dt.setMonth(dt.getMonth()+d.repeatMonths);next.date=seconds(dt)}else delete next.date;
      if(d.repeatKm>0&&d.km!=null)next.km=d.km+d.repeatKm;else delete next.km;
      if(next.date!=null||next.km!=null)car(b).dues.push(next);
    }
  }))return;
  field('title','Titolo','text',prior?.title,{required:true});field('date','Data','date',prior?.date!=null?localDate(instant(prior.date)).slice(0,10):'');field('km','Soglia chilometrica','number',prior?.km,{min:0,max:9999999});if(prior)field('done','Completata','checkbox',prior.done);
}
function row(title,detail,right,edit){
  const wrap=node('div',null,'row'),left=node('div'),end=node('div');
  left.append(node('strong',title),node('small',detail));if(right)end.append(node('strong',right));if(edit)end.append(button('Modifica',edit));
  wrap.append(left,end);return wrap;
}
function render(){
  const cars=backup.garage.cars,c=car();$('empty').hidden=!!c;$('workspace').hidden=!c;
  if(!c)return;
  $('cars').replaceChildren(...cars.map(v=>new Option(v.name,v.id,false,v.id===selected)));
  $('carName').textContent=c.name;$('carDetail').textContent=[c.make,c.model,c.plate,c.fuel].filter(Boolean).join(' · ');
  const km=c.events.reduce((n,e)=>Math.max(n,e.km??0),c.initialKm);
  $('odometer').textContent=fmt(km)+' km';
  const spending=c.events.filter(e=>kinds.slice(0,3).includes(e.kind)).reduce((n,e)=>n+e.cents,0);
  $('spending').textContent=money(spending);$('income').textContent=money(c.events.filter(e=>e.kind===kinds[3]).reduce((n,e)=>n+e.cents,0));
  $('dueCount').textContent=c.dues.filter(d=>!d.done).length;
  for(const key of ['journal','due','analysis'])$(key+'Tab').setAttribute('aria-current',String(key===tab));
  const content=$('content');content.replaceChildren();const card=node('div',null,'card');
  if(tab==='journal'){
    content.append(node('h2','Diario del veicolo'));const input=node('input');input.type='search';input.placeholder='Cerca per attività, descrizione o distributore';input.setAttribute('aria-label','Cerca nel diario');input.value=search;content.append(input);
    function draw(){search=input.value;card.replaceChildren();const events=c.events.filter(e=>[e.title,e.kind,e.station,e.notes].join(' ').toLocaleLowerCase().includes(search.toLocaleLowerCase())).sort((a,b)=>b.date-a.date);
      for(const e of events)card.append(row(e.title||e.kind,[dateLabel(e.date),e.km!=null?fmt(e.km)+' km':'',e.station,e.quantity!=null?fmt(e.quantity)+' '+(e.fuel==='Elettricità'?'kWh':e.fuel==='Metano'?'kg':'L'):''].filter(Boolean).join(' · '),kinds.slice(0,4).includes(e.kind)?money(e.cents):'',()=>activity(e.kind,e)));
      if(!events.length)card.append(node('p',search?'Nessun risultato.':'Nessuna registrazione.'))}
    input.oninput=draw;draw();
  }else if(tab==='due'){
    content.append(node('h2','Scadenze'));const today=new Date();today.setHours(0,0,0,0);
    for(const d of [...c.dues].sort((a,b)=>Number(a.done)-Number(b.done)||(a.date??Infinity)-(b.date??Infinity))){
      const state=d.done?'Completata':(d.km!=null&&km>=d.km)||(d.date!=null&&instant(d.date)<today)?'Scaduta':'Aperta';
      card.append(row(d.title,[d.date!=null?dateLabel(d.date):'',d.km!=null?fmt(d.km)+' km':''].filter(Boolean).join(' · '),state,()=>due(d)))}
    if(!c.dues.length)card.append(node('p','Nessuna scadenza registrata.'));
  }else{
    content.append(node('h2','Uscite per categoria'));
    for(const kind of kinds.slice(0,3)){const list=c.events.filter(e=>e.kind===kind);card.append(row(kind,list.length+' registrazioni',money(list.reduce((n,e)=>n+e.cents,0))))}
    const monthly=new Map();
    for(const e of c.events.filter(e=>kinds.slice(0,3).includes(e.kind))){const d=instant(e.date);const key=localDate(d).slice(0,7);monthly.set(key,(monthly.get(key)||0)+e.cents)}
    const fills=c.events.filter(e=>e.kind===kinds[0]).sort((a,b)=>a.date-b.date);
    for(const fuel of new Set(fills.map(e=>e.fuel))){
      let last=null,partial=0,volume=0,distance=0;
      for(const e of fills.filter(v=>v.fuel===fuel)){
        if(e.km==null||!(e.quantity>0)){last=null;partial=0;continue}
        if(last!==null)partial+=e.quantity;
        if(e.full){if(last!==null&&e.km>last){distance+=e.km-last;volume+=partial}last=e.km;partial=0}
      }
      const unit=fuel==='Elettricità'?'kWh':fuel==='Metano'?'kg':'L';
      if(distance>0)card.append(row('Consumo medio · '+fuel,fmt(distance)+' km tra pieni completi',(100*volume/distance).toLocaleString('it-IT',{maximumFractionDigits:2})+' '+unit+'/100 km'));
    }
    card.append(node('h2','Uscite per mese'));for(const [key,value] of [...monthly].sort().reverse()){const d=new Date(key+'-15T12:00');card.append(row(d.toLocaleDateString('it-IT',{month:'long',year:'numeric'}),'',money(value)))}
  }
  content.append(card);
}
$('cars').onchange=e=>{selected=e.target.value;search='';render()};
for(const key of ['journal','due','analysis'])$(key+'Tab').onclick=()=>{tab=key;render()};
$('fuel').onclick=()=>activity(kinds[0]);
$('activity').onclick=()=>{if(dialog('Scegli un’attività',null))for(const k of kinds.slice(1))$('fields').append(button(k,()=>{$('modal').close();activity(k)}))};
$('newDue').onclick=()=>due();$('newCar').onclick=$('firstCar').onclick=addCar;
function download(){const url=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}));const a=node('a');a.href=url;a.download='Autorimessa-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}
$('backup').onclick=()=>{if(dialog('Dati e backup',null)){
  $('fields').append(node('p','Il backup JSON comprende tutti i veicoli e gli eventuali allegati. Conservalo in un luogo privato.'),button('Esporta backup JSON',download),button('Importa backup JSON',()=>{$('modal').close();$('file').click()}))}};
$('firstImport').onclick=()=>$('file').click();
$('file').onchange=async e=>{
  const file=e.target.files[0];
  e.target.value='';
  if(!file||readingImport)return;

  readingImport=true;
  $('firstImport').disabled=true;
  try{
    status('Lettura del file…');
    if(file.size>16*1024*1024)throw Error('Il file supera il limite di 16 MiB.');
    const contents=await file.text();
    let incoming;
    try{incoming=JSON.parse(contents.replace(/^\uFEFF/,''))}catch{
      throw Error('Il file non è un JSON valido. Seleziona Storico-Yaris.json dopo aver estratto lo ZIP.');
    }
    const cars=incoming?.garage?.cars;
    if(incoming?.version!==1||!Array.isArray(cars)||!cars.length){
      throw Error('Seleziona un backup Autorimessa con almeno un veicolo.');
    }

    // Returning from the iOS file picker can trigger a garage refresh.
    // Wait for that refresh before showing the import confirmation.
    await pendingRefresh;
    if(!dialog('Conferma importazione',()=>incoming,'Importa garage',true)){
      throw Error('Il garage non è disponibile. Riapri Autorimessa e riprova.');
    }
    status('');
    const replacing=backup.garage.cars.length>0;
    const label=cars.length===1?'1 veicolo':cars.length+' veicoli';
    $('fields').append(node('p',label+' nel file '+file.name+'.'));
    if(replacing){
      $('fields').append(node('p','L’importazione sostituirà il garage attuale.'),button('Scarica il backup del garage attuale',download));
    }
  }catch(err){
    await pendingRefresh;
    status(err.message);
  }finally{
    readingImport=false;
    $('firstImport').disabled=false;
  }
};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});window.addEventListener('focus',refresh);
refresh();
