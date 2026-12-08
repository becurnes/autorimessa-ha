'use strict';

const sections = {
  summary:'Riepilogo', journal:'Diario', fuels:'Rifornimenti', expenses:'Spese ed entrate',
  maintenance:'Manutenzioni', analysis:'Statistiche', vehicles:'Veicoli',
  dues:'Scadenze', documents:'Documenti', settings:'Impostazioni',
};
const mobileSections = [
  ['summary','home'], ['journal','journal'], ['analysis','chart'], ['vehicles','car'],
];
const desktopMenus = {
  Archivio:['summary','documents','backup'], Veicoli:['vehicles'],
  Movimenti:['journal','fuels','expenses','maintenance'], Scadenze:['dues'],
  Statistiche:['analysis'], Strumenti:['print','export'], Impostazioni:['settings'],
  Aiuto:['shortcuts'],
};
const sectionKinds = {
  fuels:[fuelKind], expenses:[expenseKind,incomeKind], maintenance:[maintenanceKind],
};
const media = matchMedia('(min-width: 860px) and (hover: hover) and (pointer: fine), (min-width: 1024px)');
const filters = new Map();
const summaryKeys = ['odometer','spending','consumption','lastFuel','nextDue','unitPrice','fuelCost','maintenance'];
const defaultSummary = summaryKeys.slice(0,5);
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
let summaryOrder = preference('summary',defaultSummary);
if(!['auto','mobile','desktop'].includes(layout))layout='auto';
if(!['auto','light','dark'].includes(theme))theme='auto';
if(!Array.isArray(summaryOrder))summaryOrder=[...defaultSummary];
summaryOrder=[...new Set(summaryOrder.filter(key=>summaryKeys.includes(key)))];
let section='summary', detailId=null, pinned=false, pendingFocus=null;
let tabs=['summary'], period='all';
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
function icon(name) {
  const paths = {
    home:'M3 11 12 4l9 7v9h-6v-6H9v6H3z',
    journal:'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',
    chart:'M4 19h16M7 16v-5m5 5V6m5 10V9',
    car:'M4 16v3m16-3v3M4 11l2-5h12l2 5m-16 0h16v6H4zM7 14h2m6 0h2',
  };
  const make = tag => document.createElementNS('http://www.w3.org/2000/svg',tag);
  const svg=make('svg'), path=make('path');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  path.setAttribute('d',paths[name]);
  svg.append(path);
  return svg;
}
function go(next, focus=true) {
  if(!sections[next])return;
  section=next;
  detailId=null;
  if(desktop()&&!tabs.includes(next))tabs.push(next);
  render();
  if(focus){
    window.scrollTo(0,0);
    $('screenTitle')?.focus({preventScroll:true});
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
  const h=node('h1',title);
  h.id='screenTitle';
  h.tabIndex=-1;
  target.append(h);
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
  if(key==='print')window.print();
  if(key==='export')exportRegister();
  if(key==='shortcuts')showShortcuts();
}
function renderMenu() {
  const nav=$('desktopMenu');
  nav.replaceChildren();
  const labels={backup:'Dati e backup', print:'Stampa vista', export:'Esporta registro CSV', shortcuts:'Scorciatoie da tastiera'};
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
function renderTools(c) {
  const tools=$('desktopTools');
  tools.replaceChildren();
  if(!c){
    tools.append(linkButton('Nuovo veicolo',()=>addCar(),'primary'),button('Dati e backup',openBackup));
    return;
  }
  const commands={
    summary:['Nuovo rifornimento',()=>activity(fuelKind)],
    journal:['Nuova attività',openActivity],
    fuels:['Nuovo rifornimento',()=>activity(fuelKind)],
    expenses:['Nuova spesa',()=>activity(expenseKind)],
    maintenance:['Nuova manutenzione',()=>activity(maintenanceKind)],
    vehicles:['Nuovo veicolo',()=>addCar()],
    dues:['Nuova scadenza',()=>due()],
    documents:['Allega documento',addDocument],
  };
  if(commands[section])tools.append(linkButton(...commands[section],'primary'));
  if(section==='vehicles')tools.append(button('Modifica anagrafica',()=>addCar(c)));
  if(section==='expenses')tools.append(button('Nuova entrata',()=>activity(incomeKind)));
  if(section==='summary'||section==='fuels')tools.append(button('Altra attività',openActivity));
  if(isRegister()){
    tools.append(button('Cerca',()=>{
      $('registerSearch').focus();
      $('registerSearch').select();
    }),button('Esporta CSV',exportRegister));
  }
  if(section!=='vehicles')tools.append(button(pinned?'Chiudi anagrafica affiancata':'Affianca anagrafica',()=>{
    pinned=!pinned;
    render();
  }));
  const control=vehicleSelect(c);
  control.classList.add('desktop-vehicle');
  control.lastChild.id='vehicleChoice';
  tools.append(control);
}
function renderMobileNav() {
  const nav=$('mobileNav');
  nav.replaceChildren();
  for(const [key,glyph] of mobileSections){
    const target=linkButton(sections[key],()=>go(key));
    target.prepend(icon(glyph));
    const active=key===section||(key==='vehicles'&&['documents','dues'].includes(section))||
      (key==='journal'&&isRegister());
    if(active)target.setAttribute('aria-current','page');
    nav.append(target);
  }
}
function renderTabs(parent) {
  const strip=node('div',null,'worktabs');
  strip.setAttribute('aria-label','Viste aperte');
  for(const key of tabs){
    const group=node('div',null,'worktab');
    const activate=button(sections[key],()=>go(key));
    if(key===section)activate.setAttribute('aria-current','page');
    group.append(activate);
    if(key!=='summary'){
      const close=linkButton('×',()=>{
        const index=tabs.indexOf(key);
        tabs=tabs.filter(tab=>tab!==key);
        if(section===key)go(tabs[index-1]??'summary');else render();
      },'close-tab');
      close.setAttribute('aria-label','Chiudi '+sections[key]);
      group.append(close);
    }
    strip.append(group);
  }
  parent.append(strip);
}
function render() {
  const wide=desktop();
  document.documentElement.dataset.layout=wide?'desktop':'mobile';
  document.documentElement.dataset.theme=theme;
  $('desktopHeader').hidden=!wide;
  $('desktopStatus').hidden=!wide;
  $('mobileHeader').hidden=wide;
  const c=car();
  const area=$('workspace');
  $('empty').hidden=!backup||!!c||section==='settings';
  area.hidden=!backup||(!c&&section!=='settings');
  $('mobileNav').hidden=wide||!c;
  $('desktopTitle').textContent=sections[section];
  $('statusVehicle').textContent=c?[c.name,c.plate].filter(Boolean).join(' · '):'';
  $('statusRecords').textContent='';
  if(wide){
    if(!$('desktopMenu').children.length)renderMenu();
    renderTools(c);
  }else if(c)renderMobileNav();
  if(area.hidden)return;
  area.replaceChildren();
  if(wide){
    if(!tabs.includes(section))tabs.push(section);
    renderTabs(area);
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
function tile(label,value,context,action,category) {
  const tile=linkButton('',action,'metric '+category);
  tile.append(node('span',label),node('strong',value),node('small',context));
  return tile;
}
function nextDue(c) {
  const km=vehicleKm(c);
  return c.dues.filter(item=>!item.done).sort((a,b)=>
    Number(isOverdue(b,km))-Number(isOverdue(a,km)) ||
    (a.date??Infinity)-(b.date??Infinity) || (a.km??Infinity)-(b.km??Infinity))[0];
}
function renderSummary(screen,c) {
  heading(screen,'Riepilogo',desktop()?null:c.name);
  if(!desktop()){
    const top=node('div',null,'mobile-actions');
    const chooser=vehicleSelect(c);
    chooser.lastChild.id='vehicleChoice';
    top.append(chooser,linkButton('＋ Rifornimento',()=>activity(fuelKind),'primary'),button('Altra attività',openActivity));
    screen.append(top);
  }
  const endMonth=localDay(new Date()).slice(0,7);
  const ordered=[...c.events].sort((a,b)=>b.date-a.date);
  const monthExpenses=ordered.filter(event=>spendingKinds.includes(event.kind)&&localDay(instant(event.date)).startsWith(endMonth));
  const lastFuel=ordered.find(event=>event.kind===fuelKind);
  const intervals=fuelIntervals(c.events), latest=intervals.at(-1);
  const intervalsForFuel=latest?intervals.filter(interval=>interval.end.fuel===latest.end.fuel):[];
  const measured=intervalsForFuel.reduce((total,x)=>total+x.distance,0);
  const quantity=intervalsForFuel.reduce((total,x)=>total+x.quantity,0);
  const next=nextDue(c);
  const price=lastFuel?eventPrice(lastFuel):null;
  const nextText=next?[next.date!=null?dateLabel(next.date):'',next.km!=null?fmt(next.km)+' km':''].filter(Boolean).join(' · '):'Nessuna aperta';
  const lastMaintenance=ordered.find(event=>event.kind===maintenanceKind);
  const showMonthExpenses=()=>{
    const filter=filterState('expenses');
    const end=new Date();
    end.setMonth(end.getMonth()+1,0);
    Object.assign(filter,{query:'',start:endMonth+'-01',end:localDay(end),kind:'',order:'date',ascending:false});
    go('expenses');
  };
  const metrics={
    odometer:['Contachilometri',fmt(vehicleKm(c))+' km','Lettura più alta registrata',()=>go('vehicles'),'reading'],
    spending:['Spese del mese',money(sumCents(monthExpenses)),monthExpenses.length+' registrazioni',showMonthExpenses,'expense'],
    consumption:['Consumo medio',measured?consumptionLabel(100*quantity/measured,latest.end.fuel):'—',measured?fmt(measured)+' km misurati':'Servono due pieni completi',()=>go('analysis'),'fuel'],
    lastFuel:['Ultimo rifornimento',lastFuel?money(lastFuel.cents):'—',lastFuel?dateLabel(lastFuel.date):'Nessun rifornimento',()=>lastFuel?openEvent('fuels',lastFuel):go('fuels'),'fuel'],
    nextDue:['Prossima scadenza',next?(isOverdue(next,vehicleKm(c))?'Scaduta':nextText):'—',next?(isOverdue(next,vehicleKm(c))?next.title+' · '+nextText:next.title):nextText,()=>go('dues'),'maintenance'],
    unitPrice:['Prezzo carburante',price!=null?decimal(price,3)+' €/'+fuelUnit(lastFuel.fuel):'—',price!=null?dateLabel(lastFuel.date):'Prezzo non disponibile',()=>go('analysis'),'fuel'],
    fuelCost:['Costo carburante/km',latest?euroPerKm(latest.costPerKm):'—','Ultimo intervallo tra pieni',()=>go('analysis'),'expense'],
    maintenance:['Ultima manutenzione',lastMaintenance?dateLabel(lastMaintenance.date):'—',lastMaintenance?.title||'Manutenzioni registrate',()=>go('maintenance'),'maintenance'],
  };
  const grid=node('div',null,'summary-grid');
  for(const key of new Set(summaryOrder.filter(key=>Object.hasOwn(metrics,key))))grid.append(tile(...metrics[key]));
  if(!grid.children.length)grid.append(node('p','Scegli gli indicatori da mostrare nelle impostazioni.'));
  screen.append(grid);
  const recent=node('section',null,'recent');
  recent.append(node('h2','Attività recenti'));
  for(const event of ordered.slice(0,4))recent.append(eventRow(event,()=>openEvent('journal',event)));
  if(!ordered.length)recent.append(node('p','Nessuna registrazione.'));
  recent.append(linkButton('Apri diario',()=>go('journal'),'text-action'));
  screen.append(recent);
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
  const item=linkButton('',action,'event-row '+categoryClass(event.kind));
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
      const scroll=node('div',null,'table-scroll');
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
  screen.append(actions,vehicleIdentity(c));
}
function isOverdue(item,km) {
  return !item.done&&((item.km!=null&&km>=item.km)||(item.date!=null&&instant(item.date)<todayStart()));
}
function renderDues(screen,c,wide) {
  heading(screen,'Scadenze',wide?null:c.name);
  if(!wide)screen.append(linkButton('Nuova scadenza',()=>due(),'primary'));
  const km=vehicleKm(c);
  const list=[...c.dues].sort((a,b)=>Number(a.done)-Number(b.done)||Number(isOverdue(b,km))-Number(isOverdue(a,km))||(a.date??Infinity)-(b.date??Infinity));
  const records=list.map(item=>{
    const state=item.done?'Completata':isOverdue(item,km)?'Scaduta':'Aperta';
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
  const wrapper=node('div',null,'table-scroll');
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
  lastFuel:'Ultimo rifornimento', nextDue:'Prossima scadenza', unitPrice:'Prezzo carburante',
  fuelCost:'Costo carburante/km', maintenance:'Ultima manutenzione',
};
function renderSettings(screen) {
  heading(screen,'Impostazioni');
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
    if(event.code==='KeyN'){event.preventDefault();$('desktopTools').querySelector('.primary')?.click()}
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
$('mobileSettings').onclick=()=>go('settings');
$('firstCar').onclick=()=>addCar();
media.addEventListener('change',()=>{if(layout==='auto')render()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
window.addEventListener('focus',refresh);
render();
refresh();
