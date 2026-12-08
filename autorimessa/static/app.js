'use strict';
const $ = id => document.getElementById(id);
const [fuelKind, maintenanceKind, expenseKind, routeKind, readingKind, checklistKind] =
  ['Rifornimento','Manutenzione','Spesa','Percorso','Lettura','Lista di controllo'];
const spendingKinds = [fuelKind, maintenanceKind, expenseKind];
const activityKinds = [maintenanceKind, expenseKind, routeKind, readingKind, checklistKind];
const epoch = Date.UTC(2001,0,1);
const money = cents => (cents/100).toLocaleString('it-IT',{style:'currency',currency:'EUR'});
const fmt = n => n.toLocaleString('it-IT');
const decimal = (n, digits) => n.toLocaleString('it-IT',{maximumFractionDigits:digits});
const euroPerKm = n => n.toLocaleString('it-IT',{minimumFractionDigits:3,maximumFractionDigits:3})+' €/km';
const fuelUnit = fuel => fuel==='Elettricità'?'kWh':fuel==='Metano'?'kg':'L';
const consumptionLabel = (n,fuel) => decimal(n,2)+' '+fuelUnit(fuel)+'/100 km';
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
    fuelRef=null;
    const result=await onSave(candidate,form)||candidate;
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
  const isFuel=kind===fuelKind;
  const hasReceipt=spendingKinds.includes(kind);
  const draft=prior||{id:uid(),kind,date:seconds(new Date()),title:'',fuel:car().fuel,full:false,station:'',payment:'',notes:'',cents:0,destination:'',items:[],checks:[]};
  const originalDate=localDate(instant(draft.date));
  let receipt;
  if(!dialog(prior?'Modifica registrazione':kind,async (b,f)=>{
    const savedReceipt=hasReceipt?await receipt.value():null;
    const target=car(b);const entry=prior?target.events.find(e=>e.id===prior.id):{...draft};
    entry.kind=kind;entry.date=f.get('date')===originalDate?draft.date:seconds(new Date(f.get('date')));entry.title=f.get('title').trim();
    if(f.get('km')==='')delete entry.km;else entry.km=Number(f.get('km'));
    if(f.has('amount'))entry.cents=Math.round(Number(f.get('amount'))*100);
    if(isFuel){
      entry.quantity=Number(f.get('quantity'));entry.fuel=f.get('fuel');entry.full=f.has('full');entry.station=f.get('station');
      const address=f.get('stationAddress').trim();
      if(address)entry.stationAddress=address;else delete entry.stationAddress;
    }
    if(hasReceipt){
      if(savedReceipt)entry.receipt=savedReceipt;else delete entry.receipt;
    }
    if(f.has('payment'))entry.payment=f.get('payment');if(f.has('destination'))entry.destination=f.get('destination');
    entry.notes=f.get('notes');
    if(kind===checklistKind)entry.checks=Array.from($('fields').querySelectorAll('[data-check]'),el=>({id:el.dataset.check,name:el.dataset.name,done:el.checked})).concat(String(f.get('newChecks')).split('\n').map(s=>s.trim()).filter(Boolean).map(name=>({id:uid(),name,done:false})));
    if(f.get('refund')){
      entry.rendico={paid:f.get('refund')==='Sì',day:f.get('date').slice(0,10)};
      if(!entry.cents)throw Error('Indica un importo positivo per rendiCo.');
      if(entry.cents!==prior?.cents||entry.station!==prior?.station||
         entry.rendico.paid!==prior?.rendico?.paid||entry.rendico.day!==prior?.rendico?.day)
        fuelRef={car:target.id,event:entry.id};
    }
    if(!prior)target.events.push(entry);
  }))return;
  field('date','Data e ora','datetime-local',originalDate,{required:true});
  field('km','Contachilometri (km)','number',draft.km,{min:0,max:9999999});
  field('title','Descrizione','text',draft.title,{required:![fuelKind,readingKind].includes(kind),maxLength:200});
  if(hasReceipt){
    field('amount','Importo (€)','number',prior?draft.cents/100:'',{min:0,max:99999999,step:0.01,required:true});
    field('payment','Metodo di pagamento (carta, contanti…)','text',draft.payment);
  }
  if(isFuel){
    if(setupError)$('fields').append(node('p',setupError+' Il pieno resterà in attesa di invio.'));
    const refund=field('refund','Hai già ricevuto il rimborso completo in anticipo?','select',draft.rendico?(draft.rendico.paid?'Sì':'No'):'',{choices:['','Sì','No'],required:!prior});
    refund.options[0].textContent=prior&&!draft.rendico?'Nessun invio a rendiCo':'Seleziona';
    refund.options[0].disabled=!prior||!!draft.rendico;
    const fuel=field('fuel','Carburante','select',draft.fuel,{choices:[...new Set([draft.fuel,'Benzina','Diesel','GPL','Metano','Elettricità','Altro'])]});
    const qty=field('quantity','Quantità','number',draft.quantity,{min:0.001,max:99999,step:0.001,required:true});
    const unit=()=>qty.parentNode.firstChild.textContent='Quantità ('+fuelUnit(fuel.value)+')';fuel.onchange=unit;unit();
    field('full','Pieno completo','checkbox',draft.full);
    field('station','Distributore','text',draft.station);
    stationAddress(draft.stationAddress);
  }
  if(hasReceipt)receipt=receiptFields(draft.receipt);
  if(kind===routeKind)field('destination','Destinazione','text',draft.destination);
  if(kind===checklistKind){
    for(const check of draft.checks){const input=field(check.id,check.name,'checkbox',check.done);input.dataset.check=check.id;input.dataset.name=check.name}
    field('newChecks','Nuove voci (una per riga)','textarea');
  }
  field('notes','Note','textarea',draft.notes);
  for(const item of draft.items)$('fields').append(node('p',item.name+' · '+money(item.cents)));
}
function stationAddress(value){
  const address=field('stationAddress','Indirizzo del distributore','text',value,{maxLength:300});
  const message=node('small',null,'field-message');
  message.setAttribute('role','status');
  const credit=node('a','© OpenStreetMap');
  credit.href='https://www.openstreetmap.org/copyright';
  credit.target='_blank';credit.rel='noopener noreferrer';
  const lookup=button('Acquisisci indirizzo dalla posizione',async ()=>{
    if(!isSecureContext||!navigator.geolocation){
      message.textContent='La posizione richiede HTTPS. Apri Autorimessa da Nabu Casa oppure inserisci l’indirizzo a mano.';
      return;
    }
    lookup.disabled=true;
    const previous=address.value;
    let edited=false;
    const markEdited=()=>{edited=true};
    address.addEventListener('input',markEdited);
    message.textContent='Ricerca dell’indirizzo…';
    try{
      const {coords}=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,
        {enableHighAccuracy:true,timeout:12000,maximumAge:0}));
      if(!address.isConnected||!$('modal').open||busy)return;
      const query=new URLSearchParams({lat:coords.latitude.toFixed(4),lon:coords.longitude.toFixed(4),
        lang:'it',limit:'1',radius:'0.25'});
      const result=await fetch('https://photon.komoot.io/reverse?'+query,
        {credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)});
      if(!result.ok)throw Error();
      const data=(await result.json()).features?.[0]?.properties;
      const street=data?.street||(data?.type==='street'||data?.osm_key==='highway'?data.name:'');
      if(!street)throw Error();
      const locality=data.city||data.town||data.village||data.locality||data.county;
      const suggestion=[[street,data.housenumber].filter(Boolean).join(' '),
        [data.postcode,locality].filter(Boolean).join(' ')].filter(Boolean).join(', ');
      if(edited||address.value!==previous)return;
      if(!address.isConnected||!$('modal').open||busy)return;
      address.value=suggestion.slice(0,address.maxLength);
      message.textContent='Controlla l’indirizzo suggerito prima di salvare.';
    }catch(error){
      message.textContent=error.code===1?'Consenti l’accesso alla posizione oppure inserisci l’indirizzo a mano.':
        'Indirizzo non disponibile. Riprova o inseriscilo a mano.';
    }finally{
      address.removeEventListener('input',markEdited);
      lookup.disabled=false;
      if(message.textContent==='Ricerca dell’indirizzo…')message.textContent='';
    }
  });
  const info=node('small','Per la ricerca, la posizione viene inviata a Photon (Komoot). ');
  info.append(credit);
  $('fields').append(lookup,info,message);
}
function imageBlob(receipt){
  const bytes=Uint8Array.from(atob(receipt.data),char=>char.charCodeAt(0));
  let type;
  if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)type='image/jpeg';
  if(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71)type='image/png';
  if(bytes[0]===82&&bytes[1]===73&&bytes[2]===70&&bytes[3]===70&&
     bytes[8]===87&&bytes[9]===69&&bytes[10]===66&&bytes[11]===80)type='image/webp';
  return new Blob([bytes],{type:type||'application/octet-stream'});
}
async function prepareReceipt(file){
  if(file.size>35*1024*1024)throw Error('Scegli una foto da 35 MB o meno.');
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();
    image.src=url;
    try{await image.decode()}catch{throw Error('Formato foto non leggibile. Scegli un’immagine JPEG, PNG o WebP.')}
    const canvas=document.createElement('canvas');
    const context=canvas.getContext('2d',{alpha:false});
    const ratio=Math.min(1,2400/Math.max(image.naturalWidth,image.naturalHeight));
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    context.fillStyle='#fff';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    let encoded;
    for(const quality of [0.85,0.7,0.55]){
      encoded=canvas.toDataURL('image/jpeg',quality);
      if(encoded.length<=360000)break;
    }
    if(encoded.length>550000)throw Error('La foto resta troppo grande. Ritagliala attorno allo scontrino e riprova.');
    return {name:(file.name.replace(/\.[^.]+$/,'')||'Scontrino').slice(0,160)+'.jpg',data:encoded.split(',')[1]};
  }finally{URL.revokeObjectURL(url)}
}
function receiptFields(original){
  let receipt=original;
  let pending=null;
  const input=field('receiptFile','Foto dello scontrino','file');
  input.accept='image/*';
  const info=node('p',null,'muted');
  info.setAttribute('role','status');
  const remove=button('Rimuovi scontrino',()=>{
    if(busy)return;
    receipt=null;info.textContent='Scontrino rimosso. Salva per confermare.';draw();
  });
  const preview=button('Anteprima scontrino',()=>showReceipt(receipt));
  function draw(){
    preview.hidden=remove.hidden=!receipt;
    preview.disabled=remove.disabled=!!pending;
  }
  input.onchange=async ()=>{
    const file=input.files[0];
    input.value='';
    if(!file||busy)return;
    input.disabled=true;
    pending=prepareReceipt(file);
    draw();info.textContent='Preparazione della foto…';
    try{receipt=await pending;info.textContent='Foto pronta. Salva per archiviarla.'}
    catch(error){info.textContent=error.message}
    finally{pending=null;input.disabled=false;draw()}
  };
  $('fields').append(preview,remove,info);
  draw();
  return {async value(){
    if(pending)await pending;
    return receipt;
  }};
}
function showReceipt(receipt){
  let blob;
  try{blob=imageBlob(receipt)}catch{status('Scontrino non leggibile.');return}
  const url=URL.createObjectURL(blob);
  const viewer=$('receiptViewer');
  const image=$('receiptImage');
  image.hidden=!blob.type.startsWith('image/');
  const notice=$('receiptNotice');
  notice.hidden=!image.hidden;
  image.onerror=()=>{image.hidden=true;notice.hidden=false};
  if(!image.hidden)image.src=url;
  const link=$('receiptDownload');
  link.href=url;link.download=receipt.name||'Scontrino';
  viewer.showModal();
  viewer.addEventListener('close',()=>{
    image.removeAttribute('src');link.removeAttribute('href');URL.revokeObjectURL(url);
  },{once:true});
}
$('receiptClose').onclick=()=>$('receiptViewer').close();
function fuelIntervals(events){
  const states=new Map();
  const intervals=[];
  const fills=events.filter(e=>e.kind===fuelKind).sort((a,b)=>a.date-b.date||(a.km??0)-(b.km??0));
  for(const entry of fills){
    const state=states.get(entry.fuel)||{previous:null};
    states.set(entry.fuel,state);
    const validKm=Number.isSafeInteger(entry.km)&&entry.km>=0;
    if(!validKm||!(entry.quantity>0)||!Number.isSafeInteger(entry.cents)||entry.cents<0){
      state.start=null;
      state.previous=null;
      continue;
    }
    if(state.start&&entry.km<state.lastKm){
      state.start=null;
      state.previous=null;
    }
    if(state.start){
      state.quantity+=entry.quantity;
      state.cents+=entry.cents;
      state.lastKm=entry.km;
      if(!entry.full)state.topUps++;
      else if(entry.km>state.start.km){
        const distance=entry.km-state.start.km;
        const interval={start:state.start,end:entry,distance,quantity:state.quantity,cents:state.cents,
          consumption:100*state.quantity/distance,costPerKm:state.cents/100/distance,
          topUps:state.topUps,previous:state.previous};
        intervals.push(interval);
        state.previous=interval;
      }else state.previous=null;
    }
    if(entry.full)Object.assign(state,{start:entry,lastKm:entry.km,quantity:0,cents:0,topUps:0});
  }
  return intervals;
}
function compareMetric(current,previous,format,digits){
  const delta=current-previous;
  if(Math.abs(delta)<0.5*10**-digits)return 'invariato';
  return (delta>0?'+':'−')+format(Math.abs(delta));
}
function renderFuelIntervals(content,intervals){
  content.append(node('h2','Tra un pieno e l’altro'));
  if(!intervals.length){
    content.append(node('p','Servono due pieni completi dello stesso carburante con contachilometri e quantità registrati.'));
    return;
  }
  const totals=new Map();
  for(const interval of intervals){
    const fuel=interval.end.fuel;
    const total=totals.get(fuel)||{km:0,quantity:0,cents:0};
    total.km+=interval.distance;total.quantity+=interval.quantity;total.cents+=interval.cents;
    totals.set(fuel,total);
  }
  for(const [fuel,total] of totals){
    content.append(row('Media · '+fuel,
      fmt(total.km)+' km misurati · '+euroPerKm(total.cents/100/total.km),
      consumptionLabel(100*total.quantity/total.km,fuel)));
  }
  for(const interval of [...intervals].reverse()){
    const {start,end,distance,quantity,cents,consumption,costPerKm,topUps,previous}=interval;
    const fuel=end.fuel;
    const details=[fuel,fmt(distance)+' km',decimal(quantity,3)+' '+fuelUnit(fuel),money(cents)];
    if(topUps)details.push(topUps===1?'1 rabbocco':fmt(topUps)+' rabbocchi');
    const item=row(dateLabel(start.date)+' → '+dateLabel(end.date),details.join(' · '),
      consumptionLabel(consumption,fuel)+' · '+euroPerKm(costPerKm));
    if(previous){
      const consumptionChange=compareMetric(consumption,previous.consumption,n=>consumptionLabel(n,fuel),2);
      const costChange=compareMetric(costPerKm,previous.costPerKm,euroPerKm,3);
      item.firstElementChild.append(node('small','Rispetto all’intervallo precedente: consumo '+consumptionChange+', costo/km '+costChange+'.'));
    }
    content.append(item);
  }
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
  const expenses=c.events.filter(e=>spendingKinds.includes(e.kind));
  const intervals=fuelIntervals(c.events);
  $('spending').textContent=money(expenses.reduce((n,e)=>n+e.cents,0));
  const latest=intervals.at(-1);
  $('fuelCost').textContent=latest?euroPerKm(latest.costPerKm):'—';
  $('dueCount').textContent=c.dues.filter(d=>!d.done).length;
  for(const key of ['journal','due','analysis'])$(key+'Tab').setAttribute('aria-current',String(key===tab));
  const content=$('content');content.replaceChildren();const card=node('div',null,'card');
  if(tab==='journal'){
    content.append(node('h2','Diario del veicolo'));const input=node('input');input.type='search';input.placeholder='Cerca per attività, descrizione o distributore';input.setAttribute('aria-label','Cerca nel diario');input.value=search;content.append(input);
    function draw(){search=input.value;card.replaceChildren();const events=c.events.filter(e=>e.kind===fuelKind||activityKinds.includes(e.kind))
      .filter(e=>[e.title,e.kind,e.station,e.stationAddress,e.notes].join(' ').toLocaleLowerCase().includes(search.toLocaleLowerCase())).sort((a,b)=>b.date-a.date);
      for(const e of events){
        const details=[dateLabel(e.date),e.km!=null?fmt(e.km)+' km':'',e.station,e.stationAddress,
          e.quantity!=null?fmt(e.quantity)+' '+fuelUnit(e.fuel):'',e.kind===fuelKind&&e.full?'Pieno completo':''].filter(Boolean);
        const item=row(e.title||e.kind,details.join(' · '),spendingKinds.includes(e.kind)?money(e.cents):'',()=>activity(e.kind,e));
        if(e.receipt)item.firstElementChild.append(button('Scontrino',()=>showReceipt(e.receipt)));
        card.append(item);
      }
      if(!events.length)card.append(node('p',search?'Nessun risultato.':'Nessuna registrazione.'))}
    input.oninput=draw;draw();
  }else if(tab==='due'){
    content.append(node('h2','Scadenze'));const today=new Date();today.setHours(0,0,0,0);
    for(const d of [...c.dues].sort((a,b)=>Number(a.done)-Number(b.done)||(a.date??Infinity)-(b.date??Infinity))){
      const state=d.done?'Completata':(d.km!=null&&km>=d.km)||(d.date!=null&&instant(d.date)<today)?'Scaduta':'Aperta';
      card.append(row(d.title,[d.date!=null?dateLabel(d.date):'',d.km!=null?fmt(d.km)+' km':''].filter(Boolean).join(' · '),state,()=>due(d)))}
    if(!c.dues.length)card.append(node('p','Nessuna scadenza registrata.'));
  }else{
    renderFuelIntervals(card,intervals);
    card.append(node('h2','Uscite per categoria'));
    for(const kind of spendingKinds){const list=expenses.filter(e=>e.kind===kind);card.append(row(kind,list.length+' registrazioni',money(list.reduce((n,e)=>n+e.cents,0))))}
    const monthly=new Map();
    for(const e of expenses){const d=instant(e.date);const key=localDate(d).slice(0,7);monthly.set(key,(monthly.get(key)||0)+e.cents)}
    card.append(node('h2','Uscite per mese'));for(const [key,value] of [...monthly].sort().reverse()){const d=new Date(key+'-15T12:00');card.append(row(d.toLocaleDateString('it-IT',{month:'long',year:'numeric'}),'',money(value)))}
  }
  content.append(card);
}
$('cars').onchange=e=>{selected=e.target.value;search='';render()};
for(const key of ['journal','due','analysis'])$(key+'Tab').onclick=()=>{tab=key;render()};
$('fuel').onclick=()=>activity(fuelKind);
$('activity').onclick=()=>{if(dialog('Scegli un’attività',null))for(const k of activityKinds)$('fields').append(button(k,()=>{$('modal').close();activity(k)}))};
$('newDue').onclick=()=>due();$('newCar').onclick=$('firstCar').onclick=addCar;
function download(){const url=URL.createObjectURL(new Blob([JSON.stringify(backup)],{type:'application/json'}));const a=node('a');a.href=url;a.download='Autorimessa-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}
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
