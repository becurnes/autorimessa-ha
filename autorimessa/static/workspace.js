'use strict';

const sections = {
  summary:'Riepilogo', journal:'Diario', fuels:'Rifornimenti', expenses:'Spese ed entrate',
  maintenance:'Manutenzioni', analysis:'Statistiche', vehicles:'Veicoli',
  dues:'Scadenze', documents:'Documenti', settings:'Impostazioni',
};
const mobileSections = [
  ['summary','heart'], ['journal','book'], ['analysis','chart'], ['vehicles','car'],
];
const desktopMenus = {
  Archivio:['documents','backup'], Veicoli:['summary','vehicles','newCar'],
  Movimenti:['journal','fuels','expenses','maintenance'], Scadenze:['dues'],
  Statistiche:['analysis'], Strumenti:['print','export','expenses','extra','income','pin'], '?':['settings','shortcuts'],
};
const sectionKinds = {
  fuels:[fuelKind], expenses:[expenseKind,incomeKind], maintenance:[maintenanceKind],
};
const media = matchMedia('(min-width: 701px)');
const filters = new Map();
const summaryKeys = ['odometer','spending','consumption','lastFuel','nextDue','unitPrice','fuelCost','maintenance'];
const defaultSummary = ['consumption','spending','nextDue'];
const preference = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem('autorimessa.2.'+key)) ?? fallback; }
  catch { return fallback; }
};
function storePreference(key,value) {
  try { localStorage.setItem('autorimessa.2.'+key,JSON.stringify(value)); }
  catch { status('La preferenza vale solo per questa apertura.'); }
}
let layout = preference('layout','auto');
let theme = preference('theme','auto');
let summaryOrder=preference('summary',defaultSummary);
if(!['auto','mobile','desktop'].includes(layout))layout='auto';
if(!['auto','light','dark'].includes(theme))theme='auto';
if(!Array.isArray(summaryOrder))summaryOrder=[...defaultSummary];
summaryOrder=[...new Set(summaryOrder.filter(key=>summaryKeys.includes(key)))];
let section='summary', detailId=null, pinned=false, pendingFocus=null;
const fixedTabs=['summary','fuels','maintenance','documents','dues'];
let tabs=[], period='all';
const desktop = () => layout==='desktop'||(layout==='auto'&&media.matches);
const vehicleKm = c => c.events.reduce((value,event)=>Math.max(value,event.km??0),c.initialKm);
const localDay = date => localDate(date).slice(0,10);
const todayStart = () => new Date(new Date().setHours(0,0,0,0));
const categoryClass = kind => ({
  [fuelKind]:'fuel', [maintenanceKind]:'maintenance', [expenseKind]:'expense',
  [incomeKind]:'expense', [readingKind]:'reading', [routeKind]:'reading', [checklistKind]:'reading',
})[kind]||'reading';
function linkButton(label,action,className) {
  const control=button(label,action);
  if(className)control.className=className;
  return control;
}
const icons = {
  car:'<path d="M3 16v-5l3-6h12l3 6v5M3 12h18M5 16v3m14-3v3M6 14h2m8 0h2"/>',
  user:'<circle cx="12" cy="12" r="10"/><circle cx="12" cy="9" r="3"/><path d="M5 19c0-7 14-7 14 0"/>',
  fuel:'<path d="M4 21V3h10v18M2 21h14M6 6h6v6H6M14 13h2c4 0 0 7 4 7 3 0 2-4 2-8l-4-4"/>',
  wallet:'<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M3 8V5l14-3v3m4 6h-6v5h6"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6m10-6v6M3 11h18"/>',
  heart:'<path d="M20 5c-3-3-7-1-8 2-1-3-5-5-8-2-4 4 0 9 8 16 8-7 12-12 8-16M3 12h5l2-4 3 8 2-4h6"/>',
  book:'<path d="M12 5C8 2 4 3 2 4v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-2-1-6-2-10 1v15"/>',
  chart:'<path d="M3 3v18h19M7 17v-6m5 6V5m5 12V8"/>',
  new:'<path d="M5 2h10l4 4v16H5zM15 2v5h4M8 14h8m-4-4v8"/>',
  save:'<path d="M3 3h15l3 3v15H3zM7 3v7h10V3M7 21v-7h10v7"/>',
  edit:'<path d="m4 16 13-13 4 4L8 20l-5 1zM14 6l4 4"/>',
  search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  print:'<path d="M6 8V2h12v6M6 17H3V8h18v9h-3M6 14h12v8H6z"/>',
  wrench:'<path d="M14 3a6 6 0 0 0-7 8L2 17l5 5 6-6a6 6 0 0 0 8-7l-4 4-5-5z"/>',
  close:'<path d="m5 5 14 14M19 5 5 19"/>',
  down:'<path d="m6 9 6 6 6-6"/>'
};
function icon(name) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  // The paths come from the approved prototype. Data from the garage uses text nodes.
  svg.innerHTML=icons[name]||icons.book;
  return svg;
}
function go(next, focus=true) {
  if(!sections[next])return;
  section=next;
  detailId=null;
  if(desktop()&&!fixedTabs.includes(next)&&!tabs.includes(next))tabs.push(next);
  render();
  if(focus){
    window.scrollTo(0,0);
    (desktop()?$('screenTitle'):$('mobileTitle'))?.focus({preventScroll:true});
  }
}
function selectControl(label, items, value, onChange) {
  const wrap=node('label',label,'filter-control'), select=node('select');
  for(const [key,title] of items)select.add(new Option(title,key,false,key===value));
  select.onchange=()=>onChange(select.value);
  wrap.append(select);
  return wrap;
}
function vehicleSelect(c) {
  return selectControl('Veicolo',backup.garage.cars.map(record=>[record.id,record.name]),c.id,id=>{
    selected=id; detailId=null; render();
    $('vehicleChoice')?.focus({preventScroll:true});
  });
}
function heading(target,title,subtitle) {
  if(desktop())return;
  $('mobileTitle').textContent=title;
  if(subtitle)target.append(node('p',subtitle,'subtitle'));
}
function openActivity() {
  if(!dialog('Nuova attività',null))return;
  for(const kind of activityKinds){
    $('fields').append(button(kind,()=>{
      $('modal').close();
      activity(kind);
    }));
  }
}
function menuAction(key) {
  if(sections[key]){
    if(car()||key==='settings')go(key);
    else status('Aggiungi o importa un veicolo per aprire il registro.');
    return;
  }
  if(key==='backup')openBackup();
  if(key==='newCar')addCar();
  if(key==='extra'&&car())openActivity();
  if(key==='income'&&car())activity(incomeKind);
  if(key==='pin'&&car()){pinned=!pinned;render()}
  if(key==='print')window.print();
  if(key==='export')exportRegister();
  if(key==='shortcuts')showShortcuts();
}
function renderMenu() {
  const nav=$('desktopMenu');
  nav.replaceChildren();
  const labels={pin:'Affianca o chiudi anagrafica', newCar:'Aggiungi veicolo', extra:'Nuova attività', income:'Nuova entrata', backup:'Dati e backup', print:'Stampa vista', export:'Esporta registro CSV', shortcuts:'Scorciatoie da tastiera'};
  for(const [label,keys] of Object.entries(desktopMenus)){
    const menu=node('details'), summary=node('summary',label), items=node('div',null,'dropdown');
    for(const key of keys){
      items.append(button(sections[key]||labels[key],()=>{
        menu.open=false;
        summary.focus();
        menuAction(key);
      }));
    }
    menu.addEventListener('toggle',()=>{
      if(menu.open)for(const sibling of nav.children)if(sibling!==menu)sibling.open=false;
    });
    menu.append(summary,items);
    nav.append(menu);
  }
}
function toolButton(label,glyph,action) {
  const control=button(label,action), square=node('span',null,'toolicon');
  square.append(icon(glyph));
  control.prepend(square);
  return control;
}
function renderTools(c) {
  const tools=$('desktopTools');
  tools.replaceChildren();
  const contextual={
    dues:()=>due(),
    documents:addDocument,
    vehicles:()=>addCar(),
    fuels:()=>activity(fuelKind),
    maintenance:()=>activity(maintenanceKind),
    expenses:()=>activity(expenseKind),
  };
  const makeNew=contextual[section]||openActivity;
  const search=()=>{
    if(!isRegister())go('journal',false);
    $('registerSearch')?.focus();
    $('registerSearch')?.select();
  };
  const add=toolButton('Nuovo','new',c?makeNew:()=>addCar());
  add.dataset.shortcut='new';
  tools.append(add);
  if(!c){tools.append(toolButton('Backup','book',openBackup));return}
  tools.append(
    toolButton('Salva','save',download),
    toolButton('Modifica','edit',()=>addCar(c)),
    toolButton('Ricerca','search',search),
    toolButton('Stampa','print',()=>window.print()),
    toolButton('Rifornimento','fuel',()=>activity(fuelKind)),
    toolButton('Manutenzione','wrench',()=>activity(maintenanceKind)),
    toolButton('Chiudi','close',()=>{
      if(detailId){detailId=null;render()}
      else if(pinned){pinned=false;render()}
      else if(section!=='summary')go('summary');
    }),
  );
  tools.children[1].setAttribute('aria-label','Salva una copia del garage');
  tools.children[1].title='Scarica il backup del garage';
  tools.lastElementChild.className='close-tool';
  tools.lastElementChild.disabled=section==='summary'&&!pinned;
  // Secondary functions are in the menu so the toolbar retains the prototype's density.
}
function renderMobileNav() {
  const nav=$('mobileNav');
  nav.replaceChildren();
  for(const [key,glyph] of mobileSections){
    const target=linkButton(sections[key],()=>go(key));
    target.prepend(icon(glyph));
    const active=key===section||(key==='vehicles'&&['documents','dues'].includes(section))||
      (key==='journal'&&isRegister());
    if(active){target.classList.add('active');target.setAttribute('aria-current','page')}
    nav.append(target);
  }
}
function renderTabs(parent) {
  const strip=node('nav',null,'dtabs');
  strip.setAttribute('aria-label','Sezioni e viste aperte');
  for(const key of [...fixedTabs,...tabs]){
    const activate=button(key==='summary'?'Anagrafica':sections[key],()=>go(key));
    if(key===section){
      activate.classList.add('active');
      activate.setAttribute('aria-current','page');
    }
    strip.append(activate);
    if(!fixedTabs.includes(key)){
      const close=linkButton('×',()=>{
        const index=tabs.indexOf(key);
        tabs=tabs.filter(tab=>tab!==key);
        if(section===key)go(tabs[index-1]??'summary');else render();
      },'close-tab');
      close.setAttribute('aria-label','Chiudi '+sections[key]);
      strip.append(close);
    }
  }
  parent.append(strip);
}
function inputLabel(label,value) {
  const wrap=node('label',label,'field'), input=node('input');
  input.readOnly=true;
  input.value=value||'—';
  wrap.append(input);
  return wrap;
}
function identityStrip(c) {
  const panel=node('div',null,'identity');
  const index=backup.garage.cars.indexOf(c);
  const title=[c.make,c.model].filter(Boolean).join(' ')||c.name;
  panel.append(inputLabel('Codice',String(index+1).padStart(4,'0')),
    inputLabel('Marca / Modello',title),inputLabel('Targa',c.plate));
  if(backup.garage.cars.length>1){
    const select=vehicleSelect(c);
    select.lastChild.id='vehicleChoice';
    panel.append(select);
  }
  return panel;
}
function render() {
  const wide=desktop();
  const mode=wide?'desktop':'mobile';
  document.documentElement.dataset.layout=mode;
  document.body.dataset.mode=mode;
  $('app').className=mode;
  document.documentElement.dataset.theme=theme;
  $('desktopHeader').hidden=!wide;
  $('desktopStatus').hidden=!wide;
  $('mobileHeader').hidden=wide;
  const c=car();
  const area=$('workspace');
  $('empty').hidden=!backup||!!c||section==='settings';
  area.hidden=!backup||(!c&&section!=='settings');
  $('mobileNav').hidden=wide||!c;
  $('mobileTitle').textContent=sections[section];
  $('statusVehicle').textContent=c?'Veicolo '+(backup.garage.cars.indexOf(c)+1)+' di '+backup.garage.cars.length:'';
  $('statusDate').textContent=new Date().toLocaleDateString('it-IT');
  $('statusRecords').textContent='';
  if(wide){
    if(!$('desktopMenu').children.length)renderMenu();
    renderTools(c);
  }else if(c)renderMobileNav();
  if(area.hidden)return;
  area.replaceChildren();
  if(wide){
    if(!fixedTabs.includes(section)&&!tabs.includes(section))tabs.push(section);
    const title=node('h1',section==='summary'?'ANAGRAFICA VEICOLO':sections[section].toUpperCase(),'section-title');
    title.id='screenTitle';title.tabIndex=-1;
    area.append(title);
    if(c)area.append(identityStrip(c));
    renderTabs(area);
  }
  if(c){
    const reminder=inspectionReminder(c);
    if(reminder)area.append(reminder);
  }
  const work=node('div',null,wide?'desktop-work':'mobile-work');
  const screen=node('section',null,'screen');
  work.append(screen);
  area.append(work);
  if(wide&&pinned&&c&&section!=='vehicles'){
    work.classList.add('with-inspector');
    const panel=node('aside',null,'vehicle-inspector');
    panel.append(node('h2','Anagrafica veicolo'),vehicleIdentity(c,true));
    work.append(panel);
  }
  if(!wide&&['dues','documents'].includes(section)){
    screen.append(linkButton('‹ Veicoli',()=>go('vehicles'),'back'));
  }
  if(section==='settings')renderSettings(screen);
  else if(section==='summary')renderSummary(screen,c);
  else if(isRegister())renderRegister(screen,c,wide);
  else if(section==='vehicles')renderVehicle(screen,c,wide);
  else if(section==='analysis')renderAnalysis(screen,c);
  else if(section==='dues')renderDues(screen,c,wide);
  else if(section==='documents')renderDocuments(screen,c,wide);
  if(pendingFocus){
    const selector=pendingFocus;
    pendingFocus=null;
    document.querySelector(selector)?.focus({preventScroll:true});
  }
}
function tile(label,value,context,action,glyph,color,unit='',chart=null) {
  const card=linkButton('',action,'tile'), caption=node('div',label,'tile-label '+color);
  caption.prepend(icon(glyph));
  const line=node('div',null,'metricrow'), details=node('div');
  const metric=node(color==='red'?'strong':'div',value,color==='red'?'':'metric');
  if(unit)metric.append(' ',node('em',unit));
  details.append(metric,node('span',context,'muted'));
  line.append(details);
  if(chart)line.append(chart);
  card.append(caption,line);
  return card;
}
function nextDue(c) {
  const km=vehicleKm(c);
  return c.dues.filter(item=>!item.done).sort((a,b)=>
    Number(isOverdue(b,km))-Number(isOverdue(a,km)) ||
    (a.date??Infinity)-(b.date??Infinity) || (a.km??Infinity)-(b.km??Infinity))[0];
}
function dueCaption(item,km) {
  if(!item)return 'Nessuna aperta';
  if(isOverdue(item,km))return 'Scaduta';
  if(item.date==null)return fmt(item.km-km)+' km rimanenti';
  const date=instant(item.date);
  date.setHours(0,0,0,0);
  const days=Math.round((date-todayStart())/86400000);
  return days===0?'Oggi':'Tra '+days+(days===1?' giorno':' giorni');
}
function consumptionBars(points) {
  const chart=icon('chart');
  chart.replaceChildren();
  chart.setAttribute('viewBox','0 0 100 48');
  if(!points.length){chart.hidden=true;return chart}
  const maximum=Math.max(...points), step=99/points.length;
  points.forEach((value,i)=>{
    const height=44*value/maximum;
    const rect=document.createElementNS(chart.namespaceURI,'rect');
    for(const [name,attribute] of Object.entries({
      x:i*step,y:48-height,width:Math.min(6,step-1),height,rx:2,fill:'#e78b24',opacity:.45+i*.05,
    }))rect.setAttribute(name,attribute);
    chart.append(rect);
  });
  return chart;
}
function consumptionSummary(c) {
  const cutoff=todayStart();
  cutoff.setDate(cutoff.getDate()-29);
  const intervals=fuelIntervals(c.events).filter(interval=>
    interval.end.date>=seconds(cutoff)&&interval.end.date<=seconds(new Date()));
  const latest=intervals.at(-1), compatible=intervals.filter(x=>x.end.fuel===latest?.end.fuel);
  const distance=compatible.reduce((total,x)=>total+x.distance,0);
  const quantity=compatible.reduce((total,x)=>total+x.quantity,0);
  if(!distance)return {value:'—', unit:'', points:[]};
  const fuel=latest.end.fuel, liquid=fuelUnit(fuel)==='L';
  return {
    value:decimal(liquid?distance/quantity:100*quantity/distance,1),
    unit:liquid?'km/l':fuelUnit(fuel)+'/100 km',
    points:compatible.slice(-11).map(x=>liquid?x.distance/x.quantity:x.consumption),
  };
}
function desktopGroup(name,fields) {
  const group=node('fieldset',null,'group');
  group.append(node('legend',name));
  for(const [label,value] of fields)group.append(inputLabel(label,value));
  return group;
}
function renderDesktopSummary(screen,c,events,spent,consumption) {
  const km=vehicleKm(c);
  const latest=fuelIntervals(c.events).at(-1);
  const upcoming=c.dues.filter(due=>!due.done)
    .sort((a,b)=>(a.date??Infinity)-(b.date??Infinity)||(a.km??Infinity)-(b.km??Infinity));
  const dueFields=upcoming.slice(0,3).map(item=>[
    item.title,[item.date!=null?dateLabel(item.date):'',item.km!=null?fmt(item.km)+' km':''].filter(Boolean).join(' · '),
  ]);
  if(!dueFields.length)dueFields.push(['Scadenze aperte','Nessuna']);
  const groups=node('div',null,'groups');
  groups.append(
    desktopGroup('Dati tecnici',[
      ['Alimentazione',c.fuel],['Alimentazione secondaria',c.secondaryFuel],
      ['Capacità serbatoio',c.tankCapacity!=null?decimal(c.tankCapacity,2):''],
      ['Chilometri iniziali',fmt(c.initialKm)+' km'],['Chilometraggio',fmt(km)+' km'],
    ]),
    desktopGroup('Identificazione',[
      ['Immatricolazione',c.year],['Nome',c.name],['Telaio',c.vin],['Marca',c.make],['Modello',c.model],
    ]),
    desktopGroup('Scadenze amministrative',dueFields),
    desktopGroup('Riepilogo economico',[
      ['Spese mese',money(spent)],['Consumo medio',[consumption.value,consumption.unit].join(' ').trim()],
      ['Costo chilometrico',latest?euroPerKm(latest.costPerKm):''],
    ]),
  );
  screen.append(groups,node('h3','ULTIMI MOVIMENTI'));
  if(!events.length){screen.append(node('p','Nessuna registrazione.','empty-message'));return}
  screen.append(simpleTable(['Data','Tipologia','Km','Importo'],events.slice(0,3).map(event=>[
    dateLabel(event.date),linkButton(event.title||event.kind,()=>openEvent('journal',event),'record-link'),
    event.km!=null?fmt(event.km):'—',eventAmount(event)||'—',
  ])));
}
function renderSummary(screen,c) {
  const now=new Date(), month=localDay(now).slice(0,7);
  const ordered=[...c.events].sort((a,b)=>b.date-a.date);
  const monthExpenses=ordered.filter(event=>spendingKinds.includes(event.kind)&&
    localDay(instant(event.date)).startsWith(month)&&event.date<=seconds(now));
  const spent=sumCents(monthExpenses), consumption=consumptionSummary(c);
  if(desktop()){renderDesktopSummary(screen,c,ordered,spent,consumption);return}

  const km=vehicleKm(c);
  const chooser=linkButton('',()=>go('vehicles'),'vehicle'), vehicle=node('span');
  vehicle.append(node('small','Veicolo selezionato'),node('strong',c.name),node('small',fmt(km)+' km'));
  chooser.append(vehicle,icon('down'));
  screen.append(chooser,node('h2','In evidenza'));

  const lastFuel=ordered.find(event=>event.kind===fuelKind), next=nextDue(c);
  const latest=fuelIntervals(c.events).at(-1);
  const price=lastFuel?eventPrice(lastFuel):null;
  const lastMaintenance=ordered.find(event=>event.kind===maintenanceKind);
  const monthLabel=now.toLocaleDateString('it-IT',{month:'long',year:'numeric'});
  const metrics={
    odometer:['Contachilometri',fmt(km),'Lettura più alta registrata',()=>go('vehicles'),'car','orange','km'],
    spending:['Spese del mese',money(spent),monthLabel[0].toUpperCase()+monthLabel.slice(1),()=>go('analysis'),'wallet','green'],
    consumption:['Consumo medio',consumption.value,'Ultimi 30 giorni',()=>go('analysis'),'fuel','orange',consumption.unit,consumptionBars(consumption.points)],
    lastFuel:['Ultimo rifornimento',lastFuel?money(lastFuel.cents):'—',lastFuel?dateLabel(lastFuel.date):'Nessun rifornimento',()=>lastFuel?openEvent('fuels',lastFuel):go('fuels'),'fuel','orange'],
    nextDue:['Prossime scadenze',next?.title||'—',dueCaption(next,km),()=>go('dues'),'calendar','red'],
    unitPrice:['Prezzo carburante',price!=null?decimal(price,3)+' €/'+fuelUnit(lastFuel.fuel):'—',price!=null?dateLabel(lastFuel.date):'Prezzo non disponibile',()=>go('analysis'),'fuel','orange'],
    fuelCost:['Costo carburante/km',latest?euroPerKm(latest.costPerKm):'—','Ultimo intervallo tra pieni',()=>go('analysis'),'wallet','green'],
    maintenance:['Ultima manutenzione',lastMaintenance?dateLabel(lastMaintenance.date):'—',lastMaintenance?.title||'Manutenzioni registrate',()=>go('maintenance'),'wrench','red'],
  };
  for(const key of summaryOrder)screen.append(tile(...metrics[key]));
  if(!summaryOrder.length)screen.append(node('p','Scegli gli indicatori da mostrare nelle impostazioni.'));
  const quick=node('div',null,'quick');
  quick.append(button('+ Rifornimento',()=>activity(fuelKind)),button('+ Spesa',()=>activity(expenseKind)),button('+ Evento',openActivity));
  screen.append(node('h2','Registrazione rapida'),quick);
}
function isRegister() { return section==='journal'||Object.hasOwn(sectionKinds,section); }
function openEvent(target,event) {
  go(target,false);
  detailId=event.id;
  render();
  $('eventDetailTitle')?.focus();
}
function filterState(key) {
  if(!filters.has(key))filters.set(key,{query:'',kind:'',start:'',end:'',order:'date',ascending:false,limit:60});
  return filters.get(key);
}
function compareEvents(a,b,key) {
  const value = event => key==='title'?event.title||event.kind:key==='unit'?eventPrice(event):event[key];
  const left=value(a), right=value(b);
  if(left==null||right==null)return left==null?(right==null?0:1):-1;
  return typeof left==='number'&&typeof right==='number'?left-right:String(left).localeCompare(String(right),'it',{numeric:true});
}
function matchingEvents(c,key) {
  const filter=filterState(key), query=filter.query.trim().toLocaleLowerCase('it');
  const kinds=sectionKinds[key];
  return c.events.filter(event=>{
    if((kinds&&!kinds.includes(event.kind))||(filter.kind&&event.kind!==filter.kind))return false;
    const day=localDay(instant(event.date));
    if((filter.start&&day<filter.start)||(filter.end&&day>filter.end))return false;
    return !query||[event.title,event.kind,event.station,event.stationAddress,event.destination,event.notes].join(' ').toLocaleLowerCase('it').includes(query);
  }).sort((a,b)=>(filter.ascending?1:-1)*compareEvents(a,b,filter.order)||b.date-a.date);
}
function eventPrice(event) {
  if(event.kind!==fuelKind)return null;
  return event.unitPrice??(event.quantity>0?event.cents/100/event.quantity:null);
}
function eventAmount(event) {
  return (spendingKinds.includes(event.kind)||event.kind===incomeKind)?money(event.cents):'';
}
function eventRow(event,action) {
  const item=linkButton('',action,'event-row record '+categoryClass(event.kind));
  const text=node('span');
  text.append(node('strong',event.title||event.kind),node('small',[event.kind,event.station||event.destination].filter(Boolean).join(' · ')));
  const value=node('span',null,'row-numbers');
  value.append(node('strong',eventAmount(event)),node('small',dateLabel(event.date)));
  item.append(text,value);
  return item;
}
const registerColumns = [
  ['date','Data',e=>dateLabel(e.date)], ['kind','Tipo',e=>e.kind],
  ['title','Descrizione',e=>e.title||e.station||e.kind], ['km','Km',e=>e.km!=null?fmt(e.km):'—'],
  ['quantity','Quantità',e=>e.quantity!=null?decimal(e.quantity,3)+' '+fuelUnit(e.fuel):'—'],
  ['unit','Prezzo unitario',e=>eventPrice(e)!=null?decimal(eventPrice(e),3)+' €/'+fuelUnit(e.fuel):'—'],
  ['cents','Importo',e=>eventAmount(e)||'—'],
];
function renderRegister(screen,c,wide) {
  const key=section, state=filterState(key);
  heading(screen,sections[key],wide?null:c.name);
  const detail=c.events.find(event=>event.id===detailId);
  if(!wide&&detail){
    screen.replaceChildren(linkButton('‹ '+sections[key],()=>go(key),'back'),eventDetails(detail,false));
    return;
  }
  if(!wide){
    const shortcuts=node('div',null,'register-shortcuts');
    for(const view of ['journal','fuels','expenses','maintenance']){
      const shortcut=button(sections[view],()=>go(view));
      if(view===key)shortcut.setAttribute('aria-current','page');
      shortcuts.append(shortcut);
    }
    const create={
      journal:['Nuova attività',openActivity],
      fuels:['Registra rifornimento',()=>activity(fuelKind)],
      expenses:['Nuova spesa',()=>activity(expenseKind)],
      maintenance:['Nuova manutenzione',()=>activity(maintenanceKind)],
    };
    screen.append(linkButton(...create[key],'primary'),shortcuts);
  }
  const form=node('div',null,'filters');
  const search=node('input'); search.type='search'; search.placeholder='Cerca per descrizione o distributore';
  search.setAttribute('aria-label','Cerca nel registro'); search.id='registerSearch'; search.value=state.query;
  form.append(search);
  const results=node('div',null,'register-results');
  function selectEvent(event) {
    detailId=event.id;
    if(wide){
      results.querySelector('.record-detail')?.remove();
      for(const row of results.querySelectorAll('tbody tr'))row.dataset.selected=String(row.dataset.event===event.id);
      results.append(eventDetails(event,true));
      $('eventDetailTitle')?.focus({preventScroll:true});
    }else{
      render();
      window.scrollTo(0,0);
      $('eventDetailTitle')?.focus({preventScroll:true});
    }
  }
  function draw(){
    const active=c.events.find(event=>event.id===detailId);
    const events=matchingEvents(c,key);
    results.replaceChildren();
    $('statusRecords').textContent=events.length+' registrazioni';
    const visible=events.slice(0,state.limit);
    if(wide&&visible.length){
      const scroll=node('div',null,'table-scroll tablewrap');
      const table=node('table',null,'register-table'), header=node('thead'), tr=node('tr'), body=node('tbody');
      const columns=registerColumns.filter(([name])=>key==='fuels'||!['quantity','unit'].includes(name));
      for(const [name,title] of columns){
        const th=node('th'); th.scope='col';
        if(state.order===name)th.setAttribute('aria-sort',state.ascending?'ascending':'descending');
        const sort=button(title+ (state.order===name?(state.ascending?' ↑':' ↓'):''),()=>{
          state.ascending=state.order===name?!state.ascending:!['date','cents','km','quantity','unit'].includes(name);
          state.order=name;
          state.limit=60;
          draw();
          results.querySelector('[data-sort="'+name+'"]')?.focus();
        });
        sort.dataset.sort=name;
        th.append(sort);
        tr.append(th);
      }
      header.append(tr);
      for(const event of visible){
        const line=node('tr');
        line.dataset.event=event.id;
        line.dataset.selected=String(event.id===detailId);
        for(const [name,,get] of columns){
          const value=get(event),cell=node('td');
          if(name==='title'){
            const control=linkButton(value,()=>selectEvent(event),'record-link');
            control.dataset.record=event.id;
            cell.append(control);
          }else cell.textContent=value;
          line.append(cell);
        }
        line.addEventListener('click',e=>{if(!e.target.closest('button'))selectEvent(event)});
        line.addEventListener('dblclick',()=>activity(event.kind,event));
        body.append(line);
      }
      table.append(header,body);
      scroll.append(table);
      results.append(scroll);
    }else for(const event of visible)results.append(eventRow(event,()=>selectEvent(event)));
    if(!events.length)results.append(node('p','Nessuna registrazione corrispondente.','empty-message'));
    if(events.length>visible.length)results.append(button('Mostra altre registrazioni',()=>{
      state.limit+=60;
      draw();
      results.querySelectorAll(wide?'.record-link':'.event-row')[visible.length]?.focus();
    }));
    if(wide&&events.length){
      const costs=events.filter(event=>spendingKinds.includes(event.kind));
      const income=events.filter(event=>event.kind===incomeKind);
      if(costs.length||income.length)results.append(node('p',[
        costs.length?'Uscite '+money(sumCents(costs)):'',income.length?'Entrate '+money(sumCents(income)):'',
      ].filter(Boolean).join(' · '),'register-total'));
    }
    if(wide&&active)results.append(eventDetails(active,true));
  }
  const update=()=>{state.limit=60;draw()};
  search.oninput=()=>{state.query=search.value;update()};
  if(key==='journal'||key==='expenses'){
    const kinds=sectionKinds[key]||[fuelKind,...activityKinds];
    form.append(selectControl('Tipo',[['','Tutti'],...kinds.map(kind=>[kind,kind])],state.kind,value=>{
      state.kind=value;update();
    }));
  }
  const dates=node('details',null,'date-filters');
  dates.append(node('summary','Intervallo date'));
  dates.open=!!(state.start||state.end);
  for(const [fieldName,label] of [['start','Dal'],['end','Al']]){
    const wrapper=node('label',label,'filter-control'), input=node('input');
    input.type='date';input.value=state[fieldName];
    input.onchange=()=>{state[fieldName]=input.value;update()};
    wrapper.append(input);
    dates.append(wrapper);
  }
  form.append(dates);
  screen.append(form,results);
  draw();
}
function definition(pairs,className) {
  const list=node('dl',null,className||'definitions');
  for(const [label,value] of pairs){
    if(value==null||value==='')continue;
    const item=node('div');
    item.append(node('dt',label),node('dd',value));
    list.append(item);
  }
  return list;
}
function eventDetails(event,wide) {
  const panel=node('section',null,wide?'record-detail inspector':'record-detail');
  const title=node(wide?'h2':'h1',event.title||event.kind);
  title.id='eventDetailTitle';
  title.tabIndex=-1;
  panel.append(title);
  const when=instant(event.date);
  panel.append(definition([
    ['Tipo',event.kind],['Data',when.toLocaleString('it-IT',{dateStyle:'medium',timeStyle:'short'})],
    ['Importo',eventAmount(event)],['Contachilometri',event.km!=null?fmt(event.km)+' km':''],
    ['Quantità',event.quantity!=null?decimal(event.quantity,3)+' '+fuelUnit(event.fuel):''],
    ['Prezzo unitario',eventPrice(event)!=null?decimal(eventPrice(event),3)+' €/'+fuelUnit(event.fuel):''],
    ['Carburante',event.kind===fuelKind?event.fuel:''],['Pieno',event.kind===fuelKind?(event.full?'Completo':'Parziale'):''],
    ['Distributore',event.station],['Indirizzo',event.stationAddress],['Pagamento',event.payment],
    ['Rimborso',event.rendico?(event.rendico.paid?'Già ricevuto':'Da ricevere'):''],
    ['Destinazione',event.destination],['Note',event.notes],
  ]));
  const actions=node('div',null,'inline-actions');
  actions.append(linkButton('Modifica',()=>activity(event.kind,event),'primary'),button('Elimina',()=>deleteEntry(event)));
  if(event.receipt)actions.append(button('Scontrino',()=>showReceipt(event.receipt)));
  if(wide)actions.append(button('Chiudi dettaglio',()=>{
    detailId=null;
    pendingFocus='[data-record="'+event.id+'"]';
    render();
  }));
  panel.append(actions);
  return panel;
}
function vehicleIdentity(c,compact=false) {
  const panel=node('div',null,compact?'identity compact':'identity');
  const groups=[
    ['Identificazione',[['Nome',c.name],['Marca',c.make],['Modello',c.model],['Targa',c.plate],['Immatricolazione',c.year],['Telaio',c.vin]]],
    ['Dati tecnici',[['Alimentazione',c.fuel],['Alimentazione secondaria',c.secondaryFuel],['Capacità serbatoio',c.tankCapacity!=null?decimal(c.tankCapacity,2):''],['Chilometri iniziali',fmt(c.initialKm)+' km'],['Contachilometri',fmt(vehicleKm(c))+' km']]],
  ];
  if(!compact){
    groups.push(['Dati economici',[['Budget',c.budget?money(c.budget):''],['Acquisto',c.purchaseCents!=null?money(c.purchaseCents):''],['Vendita',c.saleCents!=null?money(c.saleCents):'']]]);
    groups.push(['Note',[['Note',c.notes]]]);
  }
  for(const [caption,entries] of groups){
    if(!entries.some(([,value])=>value!=null&&value!==''))continue;
    const fieldset=node('section',null,'identity-group');
    fieldset.append(node(compact?'h3':'h2',caption),definition(entries));
    panel.append(fieldset);
  }
  return panel;
}
function renderVehicle(screen,c,wide) {
  heading(screen,wide?'Anagrafica veicolo':'Veicoli',c.name);
  const actions=node('div',null,'inline-actions');
  if(!wide){
    const chooser=vehicleSelect(c);chooser.lastChild.id='vehicleChoice';
    actions.append(chooser,button('Aggiungi veicolo',()=>addCar()),button('Modifica anagrafica',()=>addCar(c)));
  }
  actions.append(button('Scadenze',()=>go('dues')),button('Documenti',()=>go('documents')),button('Aggiorna chilometri',()=>activity(readingKind)));
  if(wide)actions.prepend(button('Modifica anagrafica',()=>addCar(c)));
  screen.append(actions,vehicleIdentity(c));
}
function inspectionDue(c, today=todayStart()) {
  const open=c.dues.filter(item=>!item.done&&/^\s*(?:prossima\s+)?revisione\b/i.test(item.title));
  const dated=open.filter(item=>item.date!=null).sort((a,b)=>a.date-b.date);
  // Prefer the next scheduled entry. If only past entries remain, use the most recent.
  return dated.find(item=>localDay(instant(item.date))>=localDay(today))??dated.at(-1)??open[0];
}
function inspectionState(item,today=todayStart()) {
  if(item?.date==null)return 'missing';
  const date=instant(item.date);
  date.setHours(0,0,0,0);
  if(date<today)return 'expired';
  const from=new Date(date.getFullYear(),date.getMonth()-3,1);
  const lastDay=new Date(from.getFullYear(),from.getMonth()+1,0).getDate();
  from.setDate(Math.min(date.getDate(),lastDay));
  return from<=today?'soon':null;
}
function inspectionReminder(c) {
  const today=todayStart(), item=inspectionDue(c,today), state=inspectionState(item,today);
  if(!state)return null;
  const banner=node('aside',null,'inspection-banner');
  banner.dataset.inspection=state;
  banner.setAttribute('aria-labelledby','inspectionTitle');
  const label={
    missing:'Inserisci la scadenza della revisione',
    soon:'Prenota la revisione',
    expired:'Revisione scaduta',
  }[state];
  const description={
    missing:'Registra la data per '+c.name+' e ricevi il promemoria tre mesi prima.',
    soon:state==='soon'?'La revisione di '+c.name+' scade il '+dateLabel(item.date)+'.':'',
    expired:state==='expired'?'La scadenza di '+c.name+' era il '+dateLabel(item.date)+'. Prenota la revisione o aggiorna la data se l’hai già fatta.':'',
  }[state];
  const title=node('strong',label);
  title.id='inspectionTitle';
  const content=node('div');
  content.append(title,node('p',description));
  banner.append(icon('calendar'),content,button(state==='missing'?'Inserisci data':'Aggiorna data',()=>due(item,true)));
  return banner;
}
function isOverdue(item,km) {
  return !item.done&&((item.km!=null&&km>=item.km)||(item.date!=null&&instant(item.date)<todayStart()));
}
function renderDues(screen,c,wide) {
  heading(screen,'Scadenze',wide?null:c.name);
  const actions=node('div',null,'inline-actions');
  if(!wide)actions.append(linkButton('Nuova scadenza',()=>due(),'primary'));
  actions.append(button('Scadenza revisione',()=>due(inspectionDue(c),true)));
  screen.append(actions);
  const km=vehicleKm(c);
  const list=[...c.dues].sort((a,b)=>Number(a.done)-Number(b.done)||Number(isOverdue(b,km))-Number(isOverdue(a,km))||(a.date??Infinity)-(b.date??Infinity));
  const records=list.map(item=>{
    const state=item.done?'Completata':[dueCaption(item,km),item.repeatMonths?'ogni '+item.repeatMonths+' mesi':'',item.repeatKm?'ogni '+fmt(item.repeatKm)+' km':''].filter(Boolean).join(' · ');
    const date=item.date!=null?dateLabel(item.date):'';
    const distance=item.km!=null?fmt(item.km)+' km':'';
    return {item, state, date, distance};
  });
  if(wide){
    screen.append(simpleTable(['Scadenza','Data','Chilometri','Stato',''],records.map(({item,state,date,distance})=>[
      item.title,date||'—',distance||'—',state,button('Modifica',()=>due(item)),
    ])));
  }else for(const {item,state,date,distance} of records)screen.append(row(item.title,[date,distance].filter(Boolean).join(' · '),state,()=>due(item)));
  if(!records.length)screen.append(node('p','Nessuna scadenza registrata.'));
}
function simpleTable(headers,rows) {
  const wrapper=node('div',null,'table-scroll tablewrap');
  const table=node('table',null,'register-table');
  const head=node('thead'), line=node('tr'), body=node('tbody');
  for(const header of headers){const cell=node('th',header);cell.scope='col';line.append(cell)}
  head.append(line);
  for(const values of rows){
    const line=node('tr');
    for(const value of values){
      const cell=node('td');
      cell.append(value instanceof Node?value:String(value));
      line.append(cell);
    }
    body.append(line);
  }
  table.append(head,body);
  wrapper.append(table);
  return wrapper;
}
function downloadBlob(blob,name) {
  const url=URL.createObjectURL(blob), anchor=node('a');
  anchor.href=url;anchor.download=name;
  document.body.append(anchor);
  anchor.click();anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30_000);
}
function downloadDocument(doc) {
  try {
    const bytes=Uint8Array.from(atob(doc.data),char=>char.charCodeAt(0));
    downloadBlob(new Blob([bytes],{type:'application/octet-stream'}),doc.name);
  }catch{status('Documento non disponibile.')}
}
function addDocument() {
  if(!dialog('Allega documento',async (b,f)=>{
    const upload=f.get('document');
    if(!upload?.size)throw Error('Scegli un documento.');
    if(upload.size>4*1024*1024)throw Error('Scegli un documento fino a 4 MB.');
    if(!/\.(pdf|jpg|jpeg|png|webp|heic)$/i.test(upload.name))throw Error('Scegli un PDF o un’immagine supportata.');
    const encoded=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result.split(',')[1]);
      reader.onerror=()=>reject(Error('Impossibile leggere il documento.'));
      reader.readAsDataURL(upload);
    });
    const target=car(b);
    (target.documents??=[]).push({name:upload.name,data:encoded});
  }))return;
  const control=field('document','PDF o immagine, fino a 4 MB','file','',{required:true});
  control.accept='.pdf,.jpg,.jpeg,.png,.webp,.heic';
}
function renderDocuments(screen,c,wide) {
  heading(screen,'Documenti',wide?null:c.name);
  if(!wide)screen.append(linkButton('Allega documento',addDocument,'primary'));
  const scontrini=c.events.filter(event=>event.receipt).sort((a,b)=>b.date-a.date);
  const documents=(c.documents??[]).map(doc=>[doc.name,'Documento veicolo','',button('Scarica',()=>downloadDocument(doc))]);
  const receipts=scontrini.map(event=>[event.receipt.name||'Scontrino',event.title||event.kind,dateLabel(event.date),button('Apri scontrino',()=>showReceipt(event.receipt))]);
  for(const [label,records] of [['Documenti del veicolo',documents],['Scontrini',receipts]]){
    screen.append(node('h2',label));
    if(!records.length){screen.append(node('p','Nessun allegato.','empty-message'));continue}
    if(wide)screen.append(simpleTable(['Nome','Origine','Data',''],records));
    else for(const [name,source,date,action] of records){
      const item=row(name,[source,date].filter(Boolean).join(' · '));
      item.lastElementChild.append(action);
      screen.append(item);
    }
  }
}
function sumCents(events) {
  return events.reduce((total,event)=>total+event.cents,0);
}
function periodEvents(c) {
  if(period==='all')return c.events;
  const cutoff=todayStart();
  if(period==='month')cutoff.setDate(1);
  if(period==='quarter'){
    cutoff.setDate(1);
    cutoff.setMonth(cutoff.getMonth()-2);
  }
  if(period==='year')cutoff.setMonth(0,1);
  const start=seconds(cutoff);
  return c.events.filter(event=>event.date>=start&&event.date<=seconds(new Date()));
}
function barChart(title,points,formatter) {
  const part=node('section',null,'chart-group');
  part.append(node('h2',title));
  if(!points.length){part.append(node('p','Nessun dato nell’intervallo.'));return part}
  const min=Math.min(0,...points.map(point=>point[1])),max=Math.max(1,...points.map(point=>point[1]));
  for(const [label,value] of points){
    const item=node('div',null,'chart-row'), metric=node('meter');
    metric.min=min;metric.max=max;metric.value=value;
    metric.setAttribute('aria-label',label+': '+formatter(value));
    item.append(node('span',label),metric,node('strong',formatter(value)));
    part.append(item);
  }
  return part;
}
function renderAnalysis(screen,c) {
  heading(screen,'Statistiche',desktop()?null:c.name);
  screen.append(selectControl('Periodo',[
    ['all','Tutto lo storico'],['month','Questo mese'],['quarter','Ultimi tre mesi'],['year','Quest’anno'],
  ],period,value=>{
    period=value;
    render();
    $('statisticsPeriod')?.focus();
  }));
  screen.lastElementChild.lastChild.id='statisticsPeriod';
  const events=periodEvents(c), expenses=events.filter(event=>spendingKinds.includes(event.kind));
  const monthly=new Map();
  for(const event of expenses){
    const month=localDay(instant(event.date)).slice(0,7);
    monthly.set(month,(monthly.get(month)||0)+event.cents);
  }
  const chart=node('div',null,'charts');
  chart.append(barChart('Uscite per mese',[...monthly].sort().reverse().map(([month,value])=>[
    new Date(month+'-15T12:00').toLocaleDateString('it-IT',{month:'short',year:'numeric'}),value,
  ]),money));
  chart.append(barChart('Uscite per categoria',spendingKinds.map(kind=>[kind,sumCents(expenses.filter(event=>event.kind===kind))]),money));
  const priced=events.filter(event=>eventPrice(event)!=null).sort((a,b)=>b.date-a.date);
  for(const fuel of new Set(priced.map(event=>event.fuel))){
    const entries=priced.filter(event=>event.fuel===fuel).slice(0,8);
    chart.append(barChart('Prezzo unitario · '+(fuel||'Carburante'),entries.map(event=>[dateLabel(event.date),eventPrice(event)]),value=>decimal(value,3)+' €/'+fuelUnit(fuel)));
  }
  screen.append(chart);
  const visible=new Set(events.map(event=>event.id));
  const note=node('div',null,'analysis-data');
  renderFuelIntervals(note,fuelIntervals(c.events).filter(interval=>visible.has(interval.end.id)));
  note.append(linkButton('Apri registro rifornimenti',()=>go('fuels'),'text-action'));
  screen.append(note);
}
const summaryLabels={
  odometer:'Contachilometri', spending:'Spese del mese', consumption:'Consumo medio',
  lastFuel:'Ultimo rifornimento', nextDue:'Prossime scadenze', unitPrice:'Prezzo carburante',
  fuelCost:'Costo carburante/km', maintenance:'Ultima manutenzione',
};
function renderSettings(screen) {
  heading(screen,'Impostazioni');
  if(!car())screen.append(linkButton('‹ Garage',()=>go('summary'),'back'));
  const display=node('section',null,'settings-group');
  display.append(node('h2','Aspetto'),selectControl('Interfaccia',[
    ['auto','Automatica'],['mobile','Mobile'],['desktop','Desktop'],
  ],layout,value=>{
    layout=value;storePreference('layout',value);pendingFocus='#layout';render();
  }),selectControl('Tema mobile',[
    ['auto','Come il dispositivo'],['light','Chiaro'],['dark','Scuro'],
  ],theme,value=>{
    theme=value;storePreference('theme',value);pendingFocus='#theme';render();
  }));
  display.querySelectorAll('select').forEach((select,index)=>{select.id=index?'theme':'layout'});
  screen.append(display);
  const pins=node('section',null,'settings-group');
  pins.append(node('h2','Indicatori nel riepilogo'));
  const list=node('ol',null,'preferences');
  const order=[...new Set([...summaryOrder,...summaryKeys])].filter(key=>Object.hasOwn(summaryLabels,key));
  for(const [index,key] of order.entries()){
    const item=node('li'), label=node('label',summaryLabels[key]), check=node('input');
    check.type='checkbox';check.id='pin-'+key;check.checked=summaryOrder.includes(key);
    check.onchange=()=>{
      const active=new Set(summaryOrder);
      if(check.checked)active.add(key);else active.delete(key);
      summaryOrder=order.filter(metric=>active.has(metric));
      storePreference('summary',summaryOrder);pendingFocus='#'+check.id;render();
    };
    label.prepend(check);item.append(label);
    if(check.checked){
      const up=linkButton('↑',()=>movePin(key,-1),'move-pin'), down=linkButton('↓',()=>movePin(key,1),'move-pin');
      up.disabled=index===0;down.disabled=index===summaryOrder.length-1;
      up.setAttribute('aria-label','Sposta su '+summaryLabels[key]);
      down.setAttribute('aria-label','Sposta giù '+summaryLabels[key]);
      item.append(up,down);
    }
    list.append(item);
  }
  pins.append(list);screen.append(pins);
  const data=node('section',null,'settings-group');
  data.append(node('h2','Dati'),button('Dati e backup',openBackup));
  if(desktop())data.append(button('Scorciatoie da tastiera',showShortcuts));
  screen.append(data);
}
function movePin(key,direction) {
  const index=summaryOrder.indexOf(key), neighbor=index+direction;
  if(neighbor<0||neighbor>=summaryOrder.length)return;
  [summaryOrder[index],summaryOrder[neighbor]]=[summaryOrder[neighbor],summaryOrder[index]];
  storePreference('summary',summaryOrder);pendingFocus='#pin-'+key;render();
}
function exportRegister() {
  const c=car();
  if(!c||!isRegister()){status('Apri un registro per esportarne le righe filtrate.');return}
  const columns=registerColumns.filter(([name])=>section==='fuels'||!['quantity','unit'].includes(name));
  const cells=value=>{
    const safe=/^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(value)?"'"+value:value;
    return '"'+safe.replaceAll('"','""')+'"';
  };
  const rows=[columns.map(([,title])=>title),...matchingEvents(c,section).map(event=>columns.map(([,,get])=>get(event)))];
  downloadBlob(new Blob(['\uFEFF'+rows.map(line=>line.map(cells).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'Autorimessa-'+section+'.csv');
}
function showShortcuts() {
  if(!dialog('Scorciatoie da tastiera',null))return;
  $('fields').append(definition([
    ['Alt + Maiusc + N','Nuova registrazione o elemento della sezione'],
    ['Cmd/Ctrl + S','Salva il modulo aperto'],['Alt + Maiusc + F','Cerca nel registro'],
    ['Cmd/Ctrl + P','Stampa questa vista'],['Esc','Chiudi il pannello attivo'],
    ['Frecce su e giù','Passa alla riga precedente o successiva'],
  ]));
}
document.addEventListener('keydown',event=>{
  if(!desktop()||event.defaultPrevented)return;
  const key=event.key.toLowerCase(), modal=$('modal');
  if((event.metaKey||event.ctrlKey)&&key==='s'&&modal.open&&!$('submit').hidden){
    event.preventDefault();
    if(!busy)$('form').requestSubmit();
    return;
  }
  if(modal.open||$('receiptViewer').open)return;
  if(key==='escape'){
    const menu=$('desktopMenu').querySelector('details[open]');
    if(menu){menu.open=false;menu.firstElementChild.focus()}
    else if(detailId){pendingFocus='[data-record="'+detailId+'"]';detailId=null;render()}
  }
  if(event.altKey&&event.shiftKey&&!event.ctrlKey&&!event.metaKey){
    if(event.code==='KeyN'){event.preventDefault();$('desktopTools').querySelector('[data-shortcut=new]')?.click()}
    if(event.code==='KeyF'&&isRegister()){event.preventDefault();$('registerSearch').focus()}
  }
  if(['arrowup','arrowdown'].includes(key)&&event.target.matches('.record-link')){
    const next=key==='arrowup'?'previousElementSibling':'nextElementSibling';
    const target=event.target.closest('tr')[next]?.querySelector('.record-link');
    if(target){event.preventDefault();target.focus()}
  }
});
document.addEventListener('click',event=>{
  if(!event.target.closest('#desktopMenu'))for(const menu of $('desktopMenu').querySelectorAll('details[open]'))menu.open=false;
});
$('desktopIcon').append(icon('car'));
$('mobileSettings').append(icon('user'));
$('mobileSettings').onclick=()=>go('settings');
$('firstCar').onclick=()=>addCar();
media.addEventListener('change',()=>{if(layout==='auto')render()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
window.addEventListener('focus',refresh);
render();
refresh();
