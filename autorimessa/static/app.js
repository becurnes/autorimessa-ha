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
let setupError='', integrated=false, fuelRef=null, fuelDelete=null;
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
function dialog(title,save,submit='Salva',importDialog=false,success='Salvataggio completato.'){
  if(!backup||busy||((pendingRefresh||readingImport)&&!importDialog))return false;
  fuelRef=null;
  $('fields').replaceChildren();$('formError').textContent='';$('modalTitle').textContent=title;
  $('submit').hidden=!save;$('submit').textContent=submit;
  onSave=save&&{save,success};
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
    fuelDelete=null;
    const result=await onSave.save(candidate,form)||candidate;
    const response=await request({method:'PUT',headers:{'Content-Type':'application/json','X-Autorimessa':'1'},
      body:JSON.stringify({revision,backup:result,fuel:fuelRef,fuelDelete})});
    const added=result.garage.cars.find(c=>!backup.garage.cars.some(old=>old.id===c.id));
    revision=response.revision;backup=response.backup;
    if(added)selected=added.id;else if(!car())selected=backup.garage.selected||backup.garage.cars[0]?.id;
    const message=fuelRef?'Rifornimento registrato anche in rendiCo.':onSave.success;
    $('modal').close();render();syncStatus(response,message);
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
      if(f.get('unitPrice'))entry.unitPrice=Number(f.get('unitPrice'));else delete entry.unitPrice;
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
  if(hasReceipt&&!isFuel){
    field('amount','Importo (€)','number',prior?draft.cents/100:'',{min:0,max:99999999,step:0.01,required:true});
    field('payment','Metodo di pagamento (carta, contanti…)','text',draft.payment);
  }
  if(isFuel){
    if(setupError)$('fields').append(node('p',setupError+' Il pieno resterà in attesa di invio.'));
    const refund=field('refund','Hai già ricevuto il rimborso completo in anticipo?','select',draft.rendico?(draft.rendico.paid?'Sì':'No'):'',{choices:['','Sì','No'],required:!prior});
    refund.options[0].textContent=prior&&!draft.rendico?'Nessun invio a rendiCo':'Seleziona';
    refund.options[0].disabled=!prior||!!draft.rendico;
    const fuel=field('fuel','Carburante','select',draft.fuel,{choices:[...new Set([draft.fuel,'Benzina','Diesel','GPL','Metano','Elettricità','Altro'])]});
    fuelAmounts(draft,prior,fuel);
    field('payment','Metodo di pagamento (carta, contanti…)','text',draft.payment);
    field('full','Pieno completo','checkbox',draft.full);
    const station=field('station','Distributore','text',draft.station,{maxLength:200});
    stationAddress(station,draft.stationAddress);
  }
  if(hasReceipt)receipt=receiptFields(draft.receipt);
  if(kind===routeKind)field('destination','Destinazione','text',draft.destination);
  if(kind===checklistKind){
    for(const check of draft.checks){const input=field(check.id,check.name,'checkbox',check.done);input.dataset.check=check.id;input.dataset.name=check.name}
    field('newChecks','Nuove voci (una per riga)','textarea');
  }
  field('notes','Note','textarea',draft.notes);
  for(const item of draft.items)$('fields').append(node('p',item.name+' · '+money(item.cents)));
  if(prior){
    const remove=button(isFuel?'Elimina rifornimento':'Elimina dal Diario',()=>{
      if(busy)return;
      $('modal').close();
      deleteEntry(prior);
    });
    remove.className='delete-entry';
    $('fields').append(remove);
  }
}
function fuelAmounts(draft,prior,fuel){
  const quantity=field('quantity','Quantità','number',draft.quantity,{min:0.001,max:99999,step:0.001,required:true});
  const amount=field('amount','Importo (€)','number',prior?draft.cents/100:'',{min:0,max:99999999,step:0.01,required:true});
  const price=field('unitPrice','Costo unitario','number',draft.unitPrice,{min:0,step:0.001});
  function updateUnits(){
    const unit=fuelUnit(fuel.value);
    quantity.parentNode.firstChild.textContent=unit==='L'?'Litri (L)':'Quantità ('+unit+')';
    price.parentNode.firstChild.textContent='Costo (€/'+unit+')';
  }
  fuel.onchange=updateUnits;
  updateUnits();
  $('fields').append(node('small','Inserisci due valori. Il terzo si calcola usando gli ultimi due che hai modificato.'));

  const inputs=[quantity,amount,price];
  const value=input=>input.value===''?NaN:Number(input.value);
  let sources=[amount,quantity].filter(input=>Number.isFinite(value(input)));
  let calculated=null;
  function calculate(){
    if(sources.length!==2)return;
    calculated=inputs.find(input=>!sources.includes(input));
    const q=value(quantity), a=value(amount), p=value(price);
    const result=calculated===amount?q*p:calculated===quantity?a/p:a/q;
    const digits=calculated===amount?2:3;
    const scale=10**digits;
    const rounded=Math.round((result+Number.EPSILON*Math.max(1,result))*scale)/scale;
    calculated.value=Number.isFinite(rounded)&&rounded>=0?rounded.toFixed(digits):'';
  }
  if(price.value==='')calculate();
  else if(prior)calculated=price;
  for(const input of inputs){
    input.addEventListener('input',()=>{
      if(!Number.isFinite(value(input))){
        sources=sources.filter(source=>source!==input);
        if(calculated&&calculated!==input)calculated.value='';
        calculated=null;
        return;
      }
      sources=[...sources.filter(source=>source!==input),input].slice(-2);
      calculate();
    });
  }
}
function deleteEntry(entry){
  const isFuel=entry.kind===fuelKind;
  const title=isFuel?'Eliminare il rifornimento?':'Eliminare la registrazione?';
  const confirm=isFuel?'Elimina rifornimento':'Elimina registrazione';
  const success=isFuel?'Rifornimento eliminato.':'Registrazione eliminata.';
  if(!dialog(title,b=>{
    const vehicle=car(b);
    vehicle.events=vehicle.events.filter(e=>e.id!==entry.id);
    if(isFuel)fuelDelete={car:vehicle.id,event:entry.id};
  },confirm,false,success))return;
  const amount=spendingKinds.includes(entry.kind)?money(entry.cents):'';
  $('fields').append(node('p',[entry.title||entry.kind,dateLabel(entry.date),entry.station,amount].filter(Boolean).join(' · ')));
  if(entry.receipt)$('fields').append(node('p','Verrà eliminata anche la foto allegata.'));
  if(isFuel&&entry.rendico)$('fields').append(node('p','La cancellazione verrà inviata anche a rendiCo. I movimenti bancari importati restano disponibili.'));
}
function stationAddress(station,value){
  const address=field('stationAddress','Indirizzo del distributore','text',value,{maxLength:300});
  const message=node('small',null,'field-message');
  message.setAttribute('role','status');
  const results=node('ul',null,'station-results');
  const credit=node('a','Fonte: MIMIT · Osservaprezzi Carburanti');
  credit.href='https://www.mimit.gov.it/index.php/it/open-data/elenco-dataset/carburanti-prezzi-praticati-e-anagrafica-degli-impianti';
  credit.target='_blank';credit.rel='noopener noreferrer';
  const positionButton=button('Distributori vicini a me',()=>{
    if(!isSecureContext||!navigator.geolocation){
      message.textContent='Il GPS richiede HTTPS. Usa Nabu Casa oppure cerca per comune.';
      return;
    }
    find(async ()=>{
      try{
        const {coords}=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,
          {enableHighAccuracy:false,timeout:10000,maximumAge:60000}));
        return {lat:Number(coords.latitude.toFixed(3)),lon:Number(coords.longitude.toFixed(3)),accuracy:Math.round(coords.accuracy)};
      }catch(error){
        throw Error(error.code===1?'Il browser non ha consentito il GPS. Cerca per comune o per distributore.':
          'Posizione non disponibile. Cerca per comune o per distributore.');
      }
    });
  });
  const query=field('stationQuery','Cerca per comune o distributore','search','',{maxLength:100});
  query.addEventListener('keydown',event=>{
    if(event.key==='Enter'){event.preventDefault();searchButton.click()}
  });
  const searchButton=button('Cerca nell’anagrafica',()=>find(()=>{
    const value=query.value.trim();
    if(value.length<2)throw Error('Scrivi almeno due caratteri. Ad esempio: Saronno o un nome di distributore.');
    return {query:value};
  }));
  function showStation(item){
    const select=button(item.name,()=>{
      station.value=item.name;address.value=item.address;
      results.replaceChildren();
      message.textContent='Distributore selezionato. Puoi correggere nome e indirizzo.';
    });
    select.append(node('small',[item.address,item.distance!=null?'circa '+fmt(item.distance)+' m':''].filter(Boolean).join(' · ')));
    const li=node('li');
    li.append(select);
    return li;
  }
  async function find(params){
    positionButton.disabled=searchButton.disabled=true;
    results.replaceChildren();
    message.textContent='Ricerca dei distributori…';
    try{
      const data=await params();
      if(!address.isConnected||!$('modal').open||busy)return;
      const response=await fetch('api/stations',{method:'POST',
        headers:{'Content-Type':'application/json','X-Autorimessa':'1'},body:JSON.stringify(data)});
      const list=await response.json();
      if(!response.ok)throw Error(list.error||'Anagrafica MIMIT non disponibile.');
      results.replaceChildren(...list.stations.map(showStation));
      message.textContent=list.stations.length?'Scegli il distributore corretto.':'Nessun distributore trovato. Prova con il comune o inserisci i dati a mano.';
    }catch(error){
      message.textContent=error.message;
    }finally{
      positionButton.disabled=searchButton.disabled=false;
      if(message.textContent==='Ricerca dei distributori…')message.textContent='';
    }
  }
  // Put the location action before the text-search input.
  query.parentNode.before(positionButton);
  const info=node('small');
  info.append(credit);
  $('fields').append(searchButton,info,message,results);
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
async function archiveReceipt(receipt){
  const response=await fetch('api/receipts',{method:'POST',
    headers:{'Content-Type':'application/octet-stream','X-Autorimessa':'1'},body:receipt.blob});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(data.error||'Foto non archiviata. Controlla la connessione e riprova.');
  return {name:receipt.name,photo:data.photo};
}
async function prepareReceipt(file){
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();
    image.src=url;
    try{await image.decode()}catch{
      if(/\.hei[cf]$/i.test(file.name)||/^image\/hei[cf]$/i.test(file.type)){
        return {name:file.name||'Scontrino.heic',blob:file};
      }
      throw Error('Foto non leggibile. Riprova con uno scatto o un file JPEG, PNG o WebP.');
    }
    const canvas=document.createElement('canvas');
    const ratio=Math.min(1,2400/Math.max(image.naturalWidth,image.naturalHeight));
    canvas.width=Math.max(1,Math.round(image.naturalWidth*ratio));
    canvas.height=Math.max(1,Math.round(image.naturalHeight*ratio));
    const context=canvas.getContext('2d',{alpha:false});
    context.fillStyle='#fff';
    context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.88));
    if(!blob)throw Error('Impossibile preparare la foto. Riprova con un altro scatto.');
    return {name:(file.name.replace(/\.[^.]+$/,'')||'Scontrino').slice(0,160)+'.jpg',blob};
  }finally{URL.revokeObjectURL(url)}
}
function receiptFields(original){
  let receipt=original;
  let pending=null;
  let error=null;
  const input=field('receiptFile','Foto dello scontrino','file');
  input.accept='image/*';
  const info=node('p',null,'muted');
  info.setAttribute('role','status');
  const remove=button('Rimuovi scontrino',()=>{
    if(busy)return;
    receipt=null;error=null;info.textContent='Scontrino rimosso. Salva per confermare.';draw();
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
    error=null;
    pending=prepareReceipt(file);
    draw();info.textContent='Preparazione della foto…';
    try{receipt=await pending;info.textContent='Foto pronta. Salva per archiviarla.'}
    catch(cause){error=cause;info.textContent=cause.message}
    finally{pending=null;input.disabled=false;draw()}
  };
  $('fields').append(preview,remove,info);
  draw();
  return {async value(){
    if(pending)await pending;
    if(error)throw error;
    if(receipt?.blob)receipt=await archiveReceipt(receipt);
    return receipt;
  }};
}
async function showReceipt(receipt){
  const viewer=$('receiptViewer');
  if(viewer.open)return;
  const image=$('receiptImage');
  const notice=$('receiptNotice');
  const link=$('receiptDownload');
  const share=$('receiptShare');
  image.hidden=true;
  notice.hidden=false;
  notice.textContent='Caricamento dello scontrino…';
  link.hidden=true;
  share.hidden=true;
  viewer.showModal();
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  viewer.addEventListener('close',cancel,{once:true});
  try{
    let blob=receipt.blob;
    if(receipt.photo){
      const response=await fetch('api/receipts/'+receipt.photo,{signal:controller.signal});
      if(!response.ok)throw Error();
      blob=await response.blob();
    }
    if(!blob)blob=imageBlob(receipt);
    if(controller.signal.aborted)return;
    const url=URL.createObjectURL(blob);
    viewer.addEventListener('close',()=>{
      image.removeAttribute('src');link.removeAttribute('href');share.onclick=null;URL.revokeObjectURL(url);
    },{once:true});
    const canPreview=blob.type.startsWith('image/');
    image.hidden=!canPreview;
    notice.hidden=canPreview;
    notice.textContent='L’anteprima non è disponibile per questo file.';
    image.onerror=()=>{image.hidden=true;notice.hidden=false};
    if(canPreview)image.src=url;
    const name=receipt.name||'Scontrino';
    link.href=url;link.download=name;link.hidden=false;
    const file=new File([blob],name,{type:blob.type});
    if(navigator.canShare?.({files:[file]})){
      share.hidden=false;
      share.onclick=()=>navigator.share({files:[file]}).catch(error=>{
        if(error.name!=='AbortError'){
          notice.textContent='Usa Scarica per salvare lo scontrino.';
          notice.hidden=false;
        }
      });
    }
  }catch{
    if(!controller.signal.aborted)notice.textContent='Scontrino non disponibile. Riprova tra poco.';
  }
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
function download(){
  const link=node('a');link.href='api/export';link.download='Autorimessa-backup.json';link.click();
}
async function prepareImport(incoming){
  const attachments=incoming.garage.cars.flatMap(car=>Array.isArray(car.events)?car.events:[])
    .filter(event=>typeof event?.receipt?.data==='string'&&!event.receipt.photo);
  for(const [index,event] of attachments.entries()){
    $('formError').textContent='Ripristino scontrini: '+(index+1)+' di '+attachments.length+'…';
    const receipt=event.receipt;
    event.receipt=await archiveReceipt({name:receipt.name,blob:imageBlob(receipt)});
  }
  $('formError').textContent='';
  return incoming;
}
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
    if(!dialog('Conferma importazione',()=>prepareImport(incoming),'Importa garage',true)){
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
