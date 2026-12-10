let followGPS=true,gpsState='idle',operationAutoPending=false,operationTrackOwned=false;
let trackDistance=0,lastTrackFix=0,trackMessage='';
const operationActive=()=>document.body.classList.contains('operation');

function store(k,v){try{localStorage.setItem('oceannav-'+k,JSON.stringify(v));return true}catch(e){document.body.dataset.storageError='true';let msg=document.getElementById('storageWarning');if(!msg){msg=document.createElement('p');msg.id='storageWarning';msg.className='notice';msg.setAttribute('role','alert');document.querySelector('header').append(msg)}msg.textContent='No se han podido guardar los últimos cambios. Exporta tus datos y comprueba el almacenamiento del dispositivo.';return false}}
function get(k,d){try{let v=JSON.parse(localStorage.getItem('oceannav-'+k));if(v===null)return d;if(Array.isArray(d))return Array.isArray(v)?v:d;if(d!==null&&typeof d==='object')return typeof v==='object'&&!Array.isArray(v)?v:d;return v}catch(e){return d}}
const escapeHTML=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let pos=null,watch=null,tracking=false,track=[],route=null,activeWp=null,recognition=null;let zoneLayers=[],zonesVisible=false,alarmConfig=get('alarms',{wave:1.5,wind:30}),lastWeather=null;
const basePort={name:'Marina del Sur · verificar punto',lat:28.0088,lng:-16.6570};
function toggleOperation(){
  const entering=!operationActive();
  document.body.classList.remove('map-full');
  if(!entering){
    toggleOperationRoute(false);
    operationAutoPending=false;
    if(operationTrackOwned&&tracking) stopTrack();
    operationTrackOwned=false;
  }
  document.body.classList.toggle('operation',entering);
  document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v.id==='navigate'));
  document.querySelectorAll('.nav button').forEach(b=>b.classList.toggle('active',b.dataset.view==='navigate'));
  if(entering){
    setFollow(true);
    operationAutoPending=!tracking && get('autoTrackOperation',true)!==false;
    if(operationAutoPending&&OceanCore.fresh(pos)) startTrack();
    startGPS();
    requestAnimationFrame(()=>{if(operationActive()){resizeOperation();centerOnGPS(true)}});
    document.getElementById('opRecenterBtn').focus({preventScroll:true});
  }else{
    requestAnimationFrame(()=>map.invalidateSize({pan:false}));
    document.getElementById('enterOperation').focus({preventScroll:true});
  }
  renderTrackControls();
}
function returnPort(){activeWp={name:basePort.name,lat:basePort.lat,lng:basePort.lng};let a=L.latLng(basePort.lat,basePort.lng);if(route)map.removeLayer(route);route=L.polyline([pos?L.latLng(pos.lat,pos.lng):map.getCenter(),a],{color:'#ffcf61',weight:4,dashArray:'8 8'}).addTo(map);if(pos){let nm=L.latLng(pos.lat,pos.lng).distanceTo(a)/1852,br=bearing(L.latLng(pos.lat,pos.lng),a);document.getElementById('navInfo').innerHTML='<b>Regreso: '+basePort.name+'</b> · '+nm.toFixed(2)+' mn · demora '+Math.round(br)+'° <small>Verifica el punto antes de usarlo.</small>'}else{document.getElementById('navInfo').textContent='Ruta a puerto preparada. Activa GPS y verifica el punto de llegada.'}map.setView(a,14)}
function toggleZones(){zonesVisible=!zonesVisible;if(zonesVisible){let refs=[{n:'Montaña Amarilla · referencia',p:[28.010,-16.635],r:650},{n:'Rasca · referencia',p:[28.005,-16.700],r:900}];zoneLayers=refs.map(z=>L.circle(z.p,{radius:z.r,color:'#ffb85a',fillColor:'#ffb85a',fillOpacity:.12,weight:2}).bindPopup('<b>'+z.n+'</b><br>Área orientativa; consulta delimitación oficial.').addTo(map));document.getElementById('zonesBtn').classList.add('active')}else{zoneLayers.forEach(x=>map.removeLayer(x));zoneLayers=[];document.getElementById('zonesBtn').classList.remove('active')}}
function saveAlarmConfig(){alarmConfig={wave:Number(document.getElementById('waveLimit').value)||1.5,wind:Number(document.getElementById('windLimit').value)||30};store('alarms',alarmConfig);evaluateAlarms()}
function evaluateAlarms(){let a=[];if(!pos||Date.now()-pos.time>20000)a.push('GPS sin posición reciente');if(!lastWeather||Date.now()-lastWeather.fetched>900000)a.push('Meteo no disponible o caducada');if(lastWeather?.wave_height>=alarmConfig.wave)a.push('Oleaje '+lastWeather.wave_height.toFixed(2)+' m supera umbral '+alarmConfig.wave.toFixed(1)+' m');if(lastWeather?.wind_speed_10m>=alarmConfig.wind)a.push('Viento '+lastWeather.wind_speed_10m.toFixed(0)+' km/h supera umbral '+alarmConfig.wind+' km/h');if(pos?.accuracy>60)a.push('Precisión GPS baja: ±'+Math.round(pos.accuracy)+' m');if(zonesVisible&&pos&&zoneLayers.some(x=>x.getLatLng().distanceTo([pos.lat,pos.lng])<x.getRadius()))a.push('Próximo a zona sensible de referencia');let html=a.length?a.map(x=>'<p class="'+(x.includes('supera')?'alarm-critical':'alarm-warn')+'">'+x+'</p>').join(''):'<p class="ok">Sin alarmas activas con los umbrales actuales.</p>';document.getElementById('alarmList').innerHTML=html;document.getElementById('opAlert').innerHTML=a.length?'<b>ATENCIÓN:</b> '+a[0]:'<span class="ok">Sin alarmas activas.</span>';return a}
function saveDeparture(){let d={boat:document.getElementById('boat').value,skipper:document.getElementById('skipper').value.trim(),pax:document.getElementById('pax').value,mission:document.getElementById('mission').value.trim(),date:new Date().toISOString(),pos:pos?[pos.lat,pos.lng]:null,weather:lastWeather};store('departure',d);document.getElementById('departureStatus').innerHTML='<span class="ok">Parte guardado localmente a las '+new Date().toLocaleTimeString()+'</span>'}
function downloadDeparture(){let d=get('departure',null);if(!d){saveDeparture();d=get('departure',null)}let c=d.weather||{},html='<!doctype html><meta charset="utf-8"><title>Parte de salida OceanNav</title><style>body{font:16px Arial;max-width:700px;margin:35px}h1{color:#075a70}dt{font-weight:bold;margin-top:12px}</style><h1>Parte de salida · OceanNav Tenerife</h1><p><b>Generado:</b> '+new Date(d.date).toLocaleString()+'</p><dl><dt>Embarcación</dt><dd>'+escapeHTML(d.boat)+'</dd><dt>Patrón</dt><dd>'+ escapeHTML(d.skipper||'—')+'</dd><dt>Personas a bordo</dt><dd>'+ escapeHTML(d.pax||'—')+'</dd><dt>Destino / actividad</dt><dd>'+ escapeHTML(d.mission||'—')+'</dd><dt>Posición registrada</dt><dd>'+ (d.pos?d.pos.join(', '):'No disponible')+'</dd><dt>Condiciones de modelo</dt><dd>Viento '+(c.wind_speed_10m??'—')+' km/h · Ola significativa '+(c.wave_height??'—')+' m</dd></dl><p>Documento operativo auxiliar. Verificar datos y cumplir normativa aplicable.</p>';let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([html],{type:'text/html'}));a.download='oceannav-parte-salida.html';a.click();URL.revokeObjectURL(a.href)}
const map=L.map('map',{zoomControl:false}).setView([28.01,-16.67],12);L.control.zoom({position:'bottomright'}).addTo(map);
const osm=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(map);
const bathyUrl='https://ows.emodnet-bathymetry.eu/wms';
const bathy=L.tileLayer.wms(bathyUrl,{layers:'emodnet:mean_rainbowcolour',version:'1.1.1',format:'image/png',transparent:true,opacity:.75,attribution:'Batimetría: EMODnet Bathymetry'}).addTo(map);
const relief=L.tileLayer.wms('https://wms.gebco.net/mapserv?',{layers:'GEBCO_LATEST',format:'image/png',transparent:true,opacity:.60,attribution:'Relieve submarino: GEBCO'});
L.control.layers({'Mapa base':osm},{'Batimetría color (EMODnet)':bathy,'Relieve submarino (GEBCO)':relief},{collapsed:true,position:'topright'}).addTo(map);
let baseTilesLoaded=0,baseTilesFailed=0;
osm.on('loading',()=>{baseTilesLoaded=0;baseTilesFailed=0;});
osm.on('tileload',()=>{baseTilesLoaded++;});
osm.on('tileerror',()=>{
  baseTilesFailed++;
  setOperationMapStatus(baseTilesLoaded?'Faltan zonas del mapa base.':'Mapa base no disponible. El GPS es independiente.');
});
osm.on('load',()=>{
  const text=baseTilesFailed?(baseTilesLoaded?'Faltan zonas del mapa base.':'Mapa base no disponible. El GPS es independiente.'):'';
  setOperationMapStatus(text);
});
function setOperationMapStatus(text){
  document.getElementById('opMapStatus').hidden=!text;
  if(text)document.getElementById('opMapStatusText').textContent=text;
}
function retryOperationMap(){setOperationMapStatus('Actualizando mapa base…');resizeOperation();osm.redraw();}
window.addEventListener('offline',()=>setOperationMapStatus('Sin conexión: el mapa base no se descarga.'));
window.addEventListener('online',()=>{if(operationActive())retryOperationMap()});
if(navigator.onLine===false)setOperationMapStatus('Sin conexión: el mapa base no se descarga.');

let gpsMarker=L.marker([28.01,-16.67],{interactive:false,icon:L.divIcon({className:'oceannav-current-position',iconSize:[18,18],iconAnchor:[9,9]})}),probe=L.marker([28.01,-16.67],{draggable:true,icon:L.divIcon({className:'probe',iconSize:[24,24]})}).addTo(map),trackLine=L.polyline([],{color:'#35d6c4',weight:4}).addTo(map);
probe.bindTooltip('',{permanent:true,direction:'top',offset:[0,-4],className:'depth-cursor',interactive:false,opacity:1});
probe.closeTooltip();
let probeAnimation=null;
probe.on('click',()=>probeDepth(probe.getLatLng()));
probe.on('drag',()=>{if(probeAnimation!==null)return;probeAnimation=requestAnimationFrame(()=>{probeAnimation=null;probeDepth(probe.getLatLng())})});
probe.on('dragend',()=>{if(probeAnimation!==null){cancelAnimationFrame(probeAnimation);probeAnimation=null}probeDepth(probe.getLatLng())});
map.on('click',e=>{if(routePick){applyRoutePoint(e.latlng);return}probe.setLatLng(e.latlng);probeDepth(e.latlng)});
// Leaflet still owns taps, dragging and pinch zoom. Claim only a held, steady
// touch/pen on the map in an explicitly selected route-editing mode.
function installRouteMapPress(container){
  let press=null, suppress=null;
  const holdMs=480, slop=10;
  const moved=(e,p)=>Math.hypot(e.clientX-p.x,e.clientY-p.y)>slop;
  const mapSurface=e=>!e.target.closest?.('.leaflet-control,.leaflet-interactive,.leaflet-popup');
  container.addEventListener('pointerdown',e=>{
    if(!e.isPrimary){if(press)press.cancelled=true;return;}
    suppress=null;
    if(!routePick||!mapSurface(e)||!['touch','pen'].includes(e.pointerType)||e.button!==0)return;
    press={id:e.pointerId,x:e.clientX,y:e.clientY,t:e.timeStamp,pick:routePick,cancelled:false};
  },true);
  container.addEventListener('pointermove',e=>{
    if(press?.id===e.pointerId&&moved(e,press))press.cancelled=true;
  },true);
  const cancel=e=>{if(press?.id===e.pointerId)press=null;};
  container.addEventListener('pointercancel',cancel,true);
  container.addEventListener('lostpointercapture',cancel,true);
  container.addEventListener('pointerup',e=>{
    if(press?.id!==e.pointerId)return;
    const candidate=press;
    press=null;
    if(candidate.cancelled||moved(e,candidate)||routePick!==candidate.pick)return;
    if(e.timeStamp-candidate.t<holdMs)return;
    suppress={x:e.clientX,y:e.clientY,t:e.timeStamp};
    applyRoutePoint(map.mouseEventToLatLng(e));
  },true);
  container.addEventListener('contextmenu',e=>{
    if(press&&mapSurface(e))e.preventDefault();
  },true);
  container.addEventListener('click',e=>{
    if(!suppress)return;
    const handled=suppress;
    suppress=null;
    if(e.timeStamp-handled.t>1000||moved(e,handled))return;
    e.preventDefault();
    e.stopImmediatePropagation();
  },true);
  map.on('dragstart zoomstart',()=>{if(press)press.cancelled=true;});
}
installRouteMapPress(map.getContainer());

function showView(id,btn){document.body.classList.remove('map-full');document.querySelectorAll('.view').forEach(v=>v.classList.toggle('active',v.id===id));document.querySelectorAll('.nav button').forEach(b=>b.classList.toggle('active',b===btn));if(id==='navigate')setTimeout(()=>map.invalidateSize(),80);if(id==='sea')loadSea()}function toggleMapFull(){document.body.classList.toggle('map-full');setTimeout(()=>map.invalidateSize(),120)}
function startGPS(){
  if(!navigator.geolocation){gpsState='unsupported';renderTrackControls();return}
  if(watch!==null)return;
  gpsState='waiting';
  try{
    watch=navigator.geolocation.watchPosition(fix,e=>{
      gpsState=e.code===1?'denied':'waiting';
      if(e.code===1){
        navigator.geolocation.clearWatch(watch);watch=null;pos=null;
        if(routeGPSPending){routeGPSPending=false;routeUI('Permiso GPS denegado. Puedes marcar la salida en el mapa.');}
        operationAutoPending=false;
      }
      refreshHud();
      if(typeof tickProfessional==='function')tickProfessional();
    },{enableHighAccuracy:true,maximumAge:5000,timeout:15000});
  }catch{gpsState='unsupported'}
  renderTrackControls();
}
function fix(p){
  if(!p?.coords)return;
  const next={lat:p.coords.latitude,lng:p.coords.longitude,accuracy:p.coords.accuracy,speed:p.coords.speed,course:p.coords.heading,time:p.timestamp};
  if(!OceanCore.fresh(next,Date.now(),1000)||next.time<(pos?.time??0))return;
  const firstUsable=!map._hasGPS&&OceanCore.fresh(next);
  pos=next;
  gpsState='ready';
  if(routeGPSPending&&OceanCore.fresh(pos))setRouteOriginFromGPS();
  if(OceanCore.fresh(pos)){
    gpsMarker.setLatLng(pos).addTo(map);
    if(firstUsable){
      if(!operationActive()||followGPS) centerOnGPS(true);
      map._hasGPS=true;
    }else if(operationActive()&&followGPS)centerOnGPS(false);
    if(operationAutoPending&&operationActive()) startTrack();
    if(tracking){sampleAverage(p);recordTrackFix();}
  }
  updateNav();
  if(document.getElementById('connectionToken').value)loadWeather();
  if(typeof tickProfessional==='function')tickProfessional();
}
// A single fixed local-region asset; no cursor/GPS coords in the request.
let depthGrid=null,depthLoad=null,depthRetryAt=0,probeHasSelection=false;
function requestDepthGrid(){
  if(depthGrid||depthLoad||Date.now()<depthRetryAt)return;
  depthLoad=fetch(new URL('./data/tenerife-emodnet-2024-v2.odb',document.baseURI),{signal:AbortSignal.timeout(7000)})
    .then(r=>{if(!r.ok)throw Error('Batimetría no disponible');return r.arrayBuffer()})
    .then(b=>{depthGrid=OceanDepth.decode(b)})
    .catch(()=>{depthRetryAt=Date.now()+15000})
    .finally(()=>{depthLoad=null;if(probeHasSelection)renderProbeDepth(probe.getLatLng(),false);renderBoatDepth(false)});
}
function positionDepth(ll,load=true){
  if(!ll||!Number.isFinite(ll.lat)||!Number.isFinite(ll.lng)||ll.lat<OceanDepth.SCOPE.south||ll.lat>OceanDepth.SCOPE.north||ll.lng<OceanDepth.SCOPE.west||ll.lng>OceanDepth.SCOPE.east)return {state:'out'};
  if(depthGrid)return OceanDepth.estimate(depthGrid,ll);
  if(load)requestDepthGrid();
  return {state:depthLoad?'loading':'unavailable'};
}
function depthReadout(id,value){
  const el=document.getElementById(id);
  if(el.textContent!==value)el.textContent=value;
}
function renderProbeDepth(ll,load=true){
  const result=positionDepth(ll,load),value=OceanDepth.format(result);
  for(const id of ['probeDepth','opProbeDepth'])depthReadout(id,result.state==='ok'?value:'—');
  depthReadout('depthDetailValue',value);
  depthReadout('depthDetailCoords','Punto del cursor: '+ll.lat.toFixed(5)+'°, '+ll.lng.toFixed(5)+'°');
  depthReadout('depthDetailQuality',result.interpolated?'Celda modelada/interpolada en la fuente.':'');
  if(result.state==='ok')probe.setTooltipContent(value).openTooltip();
  else probe.setTooltipContent('').closeTooltip();
}
function probeDepth(ll){probeHasSelection=true;renderProbeDepth(ll)}
function renderBoatDepth(load=true){
  const result=OceanDepth.eligiblePosition(pos)&&gpsState==='ready'?positionDepth(pos,load):{state:'gps'};
  const value=OceanDepth.format(result)+(result.interpolated?' · interp.':'');
  for(const id of ['boatDepth','opBoatDepth'])depthReadout(id,result.state==='ok'?OceanDepth.format(result):'—');
  depthReadout('depthDetailBoat','GPS: '+value);
}
function openDepthInfo(){
  const dialog=document.getElementById('depthInfo');
  if(!dialog.open)dialog.showModal();
}
window.addEventListener('online',()=>{depthRetryAt=0;if(probeHasSelection)renderProbeDepth(probe.getLatLng());renderBoatDepth()});

function saveWaypoint(){if(!pos){startGPS();alert('Activa el GPS y espera la posición antes de guardar un punto.');return}let name=document.getElementById('wpName').value.trim().slice(0,80)||'Punto '+new Date().toLocaleTimeString();let wps=get('waypoints',[]);wps.push({name,lat:pos.lat,lng:pos.lng});store('waypoints',wps);document.getElementById('wpName').value='';renderWaypoints();activeWp=wps.length-1;document.getElementById('wpSelect').value=activeWp;selectWaypoint()}
function renderWaypoints(){let s=document.getElementById('wpSelect'),wps=get('waypoints',[]).filter(OceanCore.validPoint);s.innerHTML='<option value="">Sin destino</option>'+wps.map((w,i)=>'<option value="'+i+'">'+escapeHTML(w.name)+'</option>').join('')}
function selectWaypoint(){let v=document.getElementById('wpSelect').value;activeWp=v===''?null:Number(v);updateNav()}
function updateNav(){refreshHud();if(multiPath.length)return;if(activeWp===null||!pos){if(route){map.removeLayer(route);route=null}return;}let w=typeof activeWp==='object'?activeWp:get('waypoints',[])[activeWp];if(!w)return;let a=L.latLng(pos.lat,pos.lng),b=L.latLng(w.lat,w.lng),m=a.distanceTo(b)/1852,br=bearing(a,b);document.getElementById('navInfo').innerHTML='<b>'+escapeHTML(w.name)+'</b>: '+m.toFixed(2)+' mn · demora '+Math.round(br)+'°';if(route)map.removeLayer(route);route=L.polyline([a,b],{color:'#ffb85a',dashArray:'7 7'}).addTo(map);planRoute()}
function bearing(a,b){let y=Math.sin((b.lng-a.lng)*Math.PI/180)*Math.cos(b.lat*Math.PI/180),x=Math.cos(a.lat*Math.PI/180)*Math.sin(b.lat*Math.PI/180)-Math.sin(a.lat*Math.PI/180)*Math.cos(b.lat*Math.PI/180)*Math.cos((b.lng-a.lng)*Math.PI/180);return(Math.atan2(y,x)*180/Math.PI+360)%360}
function setOperationAutoTrack(enabled){store('autoTrackOperation',enabled)}
function renderTrackControls(){
  const fresh=OceanCore.fresh(pos);
  const label=tracking?'Parar track':operationAutoPending?'Cancelar track':'Iniciar track';
  const op=document.getElementById('opTrackBtn');
  op.textContent=label;
  op.setAttribute('aria-pressed',String(tracking||operationAutoPending));
  for(const id of ['trackBtn','trackBtn2'])document.getElementById(id).textContent=tracking?'Parar track':'Iniciar track';
  const signal=gpsState==='denied'?'Permiso GPS denegado':gpsState==='unsupported'?'GPS no disponible':fresh?'GPS activo · ±'+Math.round(pos.accuracy)+' m':'Esperando GPS fiable';
  const detail=tracking?(fresh?' · Grabando localmente':' · Track en pausa'):operationAutoPending?' · Inicio automático pendiente':track.length&&trackMessage?' · '+trackMessage:'';
  const status=document.getElementById('opGpsStatus');
  if(status.textContent!==signal+detail)status.textContent=signal+detail;
  document.getElementById('trackStatus').textContent=tracking?(fresh?'Registrando puntos GPS localmente.':'Grabación en pausa hasta que vuelva el GPS.'):(trackMessage||'Track inactivo.');
}
function recordTrackFix(){
  if(!OceanCore.fresh(pos)||pos.time<=lastTrackFix)return;
  const point=[pos.lat,pos.lng], previous=track.at(-1);
  if(previous&&(previous[0]!==point[0]||previous[1]!==point[1])){
    trackDistance+=L.latLng(previous).distanceTo(point);
  }
  lastTrackFix=pos.time;
  if(!previous||previous[0]!==point[0]||previous[1]!==point[1]){
    track.push(point);trackLine.addLatLng(point);
  }
}
function persistTrack(){
  if(!track.length)return true;
  const history=get('tracks',[]);
  history.unshift({date:new Date().toISOString(),points:track});
  if(!store('tracks',history.slice(0,20))){
    trackMessage='No se pudo guardar. Exporta el GPX antes de cerrar la app.';
    return false;
  }
  track=[];renderHistory();
  trackMessage='Track guardado localmente. Puedes exportar el GPX desde Bitácora.';
  return true;
}
function startTrack(){
  operationAutoPending=false;
  if(tracking||!persistTrack()){renderTrackControls();return}
  tracking=true;operationTrackOwned=operationActive();trackMessage='';
  avgDistance=0;avgSeconds=0;avgLast=null;trackDistance=0;lastTrackFix=0;
  trackLine.setLatLngs([]);
  recordTrackFix();startGPS();refreshHud();
}
function stopTrack(){
  operationAutoPending=false;tracking=false;operationTrackOwned=false;avgLast=null;
  trackMessage='Track detenido.';persistTrack();refreshHud();
}
function toggleTrack(){
  if(tracking)stopTrack();
  else if(operationAutoPending){operationAutoPending=false;renderTrackControls()}
  else startTrack();
}
function exportCurrentGPX(){let p=track.length?track:(get('tracks',[])[0]||{}).points;if(!p||!p.length){alert('Aún no hay puntos GPS para exportar.');return}let g='<?xml version="1.0" encoding="UTF-8"?><gpx version="1.1" creator="OceanNav Tenerife"><trk><name>OceanNav '+new Date().toLocaleString()+'</name><trkseg>'+p.map(x=>'<trkpt lat="'+x[0]+'" lon="'+x[1]+'"></trkpt>').join('')+'</trkseg></trk></gpx>';let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([g],{type:'application/gpx+xml'}));a.download='oceannav-derrota.gpx';a.click();URL.revokeObjectURL(a.href)}
function renderHistory(){let h=get('tracks',[]);document.getElementById('history').innerHTML=h.length?h.map(x=>'<li>'+new Date(x.date).toLocaleString()+' · '+x.points.length+' puntos</li>').join(''):'<li class="muted">No hay derrotas guardadas aún.</li>'}
let weatherFetching=false,weatherFetchedAt=0;
async function weatherRequest(kind){const token=document.getElementById('connectionToken')?.value;if(!token)throw Error('Meteo comercial sin acceso configurado. Consulta fuentes oficiales.');const ll=pos||{lat:28.01,lng:-16.67},response=await fetch('./api/meteo',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({lat:ll.lat,lng:ll.lng,kind}),signal:typeof AbortSignal.timeout==='function'?AbortSignal.timeout(20000):undefined});let data=await response.json();if(!response.ok)throw Error(data.error||'Proveedor no disponible');return data}
async function loadWeather(force=false){if(weatherFetching||(!force&&Date.now()-weatherFetchedAt<300000))return;weatherFetching=true;try{const x=await Promise.all([weatherRequest('weather'),weatherRequest('marine')]);const w=x[0].current,m=x[1].current;if(!w||!m)throw Error('Modelo incompleto');lastWeather={...w,...m,fetched:Date.now()};weatherFetchedAt=Date.now();document.getElementById('weather').textContent='Modelo Open-Meteo: viento '+(w.wind_speed_10m??'sin dato')+' km/h · dirección '+(w.wind_direction_10m??'sin dato')+'° · ola significativa '+(m.wave_height??'sin dato')+' m · período '+(m.wave_period??'sin dato')+' s · actualizado '+new Date(weatherFetchedAt).toLocaleTimeString('es-ES')+'. Confirma avisos y parte oficial.';}catch(e){document.getElementById('weather').textContent=e.message;}finally{weatherFetching=false;evaluateAlarms()}}

const checklist=['Combustible y motor','Chalecos, comunicaciones y botiquín','Previsión, avisos y zona de navegación','Agua, carga y personas a bordo'];function renderChecks(){let saved=get('checks',{}),box=document.getElementById('checks');box.innerHTML=checklist.map((x,i)=>'<label class="check"><input type="checkbox" '+(saved[i]?'checked':'')+' onchange="saveChecks()" data-i="'+i+'"><span>'+x+'</span></label>').join('')}
function saveChecks(){let o={};document.querySelectorAll('#checks input').forEach(x=>o[x.dataset.i]=x.checked);store('checks',o)}
function logEvent(type){let events=get('events',[]);events.unshift({type,date:new Date().toISOString(),pos:pos?[pos.lat,pos.lng]:null});store('events',events);document.getElementById('eventLog').textContent=type+' registrado: '+new Date().toLocaleString()+(pos?' · '+pos.lat.toFixed(5)+', '+pos.lng.toFixed(5):' · sin GPS');}
function emergencyText(){return pos?'EMERGENCIA · OceanNav Tenerife · '+(OceanCore.fresh(pos)?'posición GPS reciente ':'ÚLTIMA POSICIÓN CONOCIDA, NO ACTUAL ')+pos.lat.toFixed(6)+', '+pos.lng.toFixed(6)+' · precisión ±'+Math.round(pos.accuracy)+' m · registrada '+new Date(pos.time).toLocaleString('es-ES')+'.':'EMERGENCIA · posición GPS no disponible.'}
function emergency(){let t=emergencyText();navigator.clipboard?.writeText(t).catch(()=>{});document.getElementById('emergencyStatus').textContent='Posición preparada para comunicar: '+t;location.href='tel:112'}
function sharePosition(){shareTrack()}function presetRoute(name,lat,lng){activeWp={name,lat,lng};document.getElementById('wpSelect').value='';if(pos)updateNav();else{map.setView([lat,lng],14);document.getElementById('navInfo').innerHTML='<b>'+name+'</b> preparado como punto de referencia. Activa GPS y verifica carta/normativa antes de navegar.'}}
function planRoute(){let w=activeWp===null?null:(typeof activeWp==='object'?activeWp:get('waypoints',[])[activeWp]);let el=document.getElementById('planInfo');if(!w||!pos){el.textContent='Activa GPS y selecciona un destino para calcular una estimación.';return}let nm=L.latLng(pos.lat,pos.lng).distanceTo([w.lat,w.lng])/1852,kn=Math.max(.1,Number(document.getElementById('cruiseKn').value)||0),rate=Math.max(0,Number(document.getElementById('fuelRate').value)||0),reserve=Math.max(0,Number(document.getElementById('fuelReserve').value)||0),hours=nm/kn,base=hours*rate,total=base*(1+reserve/100);el.innerHTML='<b>Estimación a '+escapeHTML(w.name)+':</b> '+nm.toFixed(2)+' mn · ETA '+(hours*60).toFixed(0)+' min · consumo '+base.toFixed(1)+' L + reserva = <b>'+total.toFixed(1)+' L</b><br><small>Calculadora orientativa: confirma consumo real, combustible disponible, deriva, meteo y ruta segura.</small>'}
function shareTrack(){if(!OceanCore.fresh(pos)){alert('Activa GPS antes de compartir.');return}let u='https://www.google.com/maps?q='+pos.lat+','+pos.lng;let text='OceanNav · posición actual '+pos.lat.toFixed(6)+', '+pos.lng.toFixed(6)+' · '+new Date().toLocaleTimeString()+' · '+u;if(navigator.share)navigator.share({title:'Posición OceanNav',text,url:u});else{navigator.clipboard?.writeText(text);alert('Posición y enlace de mapa copiados. Actualiza manualmente al cambiar de posición.')}}
function voiceNote(){let R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R){document.getElementById('voiceStatus').textContent='El dictado no está disponible en este navegador.';return}if(recognition){recognition.stop();return}recognition=new R();recognition.lang='es-ES';recognition.interimResults=true;recognition.onstart=()=>{document.getElementById('voiceBtn').textContent='Detener dictado';document.getElementById('voiceStatus').textContent='Escuchando…'};recognition.onresult=e=>{document.getElementById('observation').value=[...e.results].map(r=>r[0].transcript).join(' ')};recognition.onend=()=>{recognition=null;document.getElementById('voiceBtn').textContent='🎙 Dictar';document.getElementById('voiceStatus').textContent='Dictado finalizado.'};recognition.start()}
function saveObservation(){let t=document.getElementById('observation').value.trim();if(!t)return;let a=get('observations',[]);a.unshift({t,date:new Date().toISOString(),pos:pos?[pos.lat,pos.lng]:null});store('observations',a.slice(0,100));document.getElementById('observation').value='';document.getElementById('voiceStatus').textContent='Observación guardada localmente.'}
function saveOffline(){alert('La aplicación y tus datos locales pueden consultarse sin conexión tras la primera carga. El mapa OSM necesita conexión. No se descargan zonas del servidor OSM para uso offline.')}
let seaData=null;
function chart(id,series,unit,target){series=series.filter(x=>Number.isFinite(x.v));if(series.length<2){document.getElementById(id).replaceChildren();return}let svg=document.getElementById(id),w=340,h=190,p=28,min=Math.min(...series.map(x=>x.v)),max=Math.max(...series.map(x=>x.v)),span=(max-min)||1;let xy=i=>[p+i*(w-p-8)/(series.length-1),h-p-(series[i].v-min)*(h-p-18)/span];let pts=series.map((x,i)=>xy(i).join(',')).join(' ');svg.innerHTML='<path class="gridline" d="M '+p+' '+(h-p)+' H '+(w-8)+' M '+p+' 18 V '+(h-p)+'"/><path d="M '+pts.replaceAll(' ',',L ')+'"/><text x="'+p+'" y="14">'+max.toFixed(2)+' '+unit+'</text><text x="'+p+'" y="'+(h-10)+'">'+min.toFixed(2)+' '+unit+'</text><text x="'+(w-80)+'" y="'+(h-10)+'">'+series[0].time.slice(11,16)+'–'+series.at(-1).time.slice(11,16)+'</text>';svg.onpointermove=e=>{let r=svg.getBoundingClientRect(),i=Math.max(0,Math.min(series.length-1,Math.round((e.clientX-r.left)/r.width*(series.length-1))));let a=xy(i);svg.querySelector('.dot')?.remove();svg.insertAdjacentHTML('beforeend','<circle class="chart-dot dot" cx="'+a[0]+'" cy="'+a[1]+'" r="5"/>');target(series[i])};}
function fmt(t){return new Date(t.endsWith('Z')?t:t+'Z').toLocaleString('es-ES',{weekday:'short',hour:'2-digit',minute:'2-digit',timeZone:'Atlantic/Canary'})}
function loadSea(){let ll=pos||{lat:28.01,lng:-16.67};document.getElementById('seaStatus').textContent='Actualizando modelo marino para Tenerife Sur…';weatherRequest('marine').then(d=>{let q=d.hourly,n=Math.min(72,q.time.length),rows=[];for(let i=0;i<n;i++)rows.push({time:q.time[i],wave:q.wave_height[i],dir:q.wave_direction[i],period:q.wave_period[i],wind:q.wind_wave_height[i],swell:q.swell_wave_height[i],current:q.ocean_current_velocity[i],currentDir:q.ocean_current_direction[i],level:q.sea_level_height_msl[i]});seaData=rows;document.getElementById('seaStatus').innerHTML='<b class="ok">Actualizado:</b> '+fmt(rows[0].time)+' · punto de modelo marino más próximo. Toca las curvas para ver la hora exacta.';chart('waveChart',rows.map(x=>({time:x.time,v:x.wave})),'m',x=>document.getElementById('waveDetail').innerHTML='<b>'+fmt(x.time)+'</b> · ola significativa '+x.v.toFixed(2)+' m');chart('tideChart',rows.map(x=>({time:x.time,v:x.level})),'m',x=>document.getElementById('tideDetail').innerHTML='<b>'+fmt(x.time)+'</b> · nivel modelado '+x.v.toFixed(2)+' m (referencia nivel medio global)');let ex=[];for(let i=1;i<rows.length-1;i++){if([rows[i-1].level,rows[i].level,rows[i+1].level].every(Number.isFinite)&&((rows[i].level>rows[i-1].level&&rows[i].level>rows[i+1].level)||(rows[i].level<rows[i-1].level&&rows[i].level<rows[i+1].level)))ex.push(rows[i])}document.getElementById('extrema').innerHTML=ex.slice(0,8).map(x=>'<tr><td>'+fmt(x.time)+'</td><td>'+(x.level>rows[Math.max(0,rows.indexOf(x)-1)].level?'Máximo estimado':'Mínimo estimado')+'</td><td>'+x.level.toFixed(2)+' m</td></tr>').join('')||'<tr><td colspan="3">Sin extremos resueltos por el modelo.</td></tr>';document.getElementById('marineTable').innerHTML=rows.filter((_,i)=>i%6===0).slice(0,12).map(x=>'<tr><td>'+fmt(x.time)+'</td><td>'+(Number.isFinite(x.wave)?x.wave.toFixed(2):'—')+' m · '+Math.round(x.dir)+'°</td><td>'+(Number.isFinite(x.wind)?x.wind.toFixed(2):'—')+' m</td><td>'+(Number.isFinite(x.swell)?x.swell.toFixed(2):'—')+' m</td><td>'+(Number.isFinite(x.period)?x.period.toFixed(1):'—')+' s</td><td>'+(Number.isFinite(x.current)?x.current.toFixed(1):'—')+' km/h · '+Math.round(x.currentDir)+'°</td></tr>').join('')}).catch(()=>document.getElementById('seaStatus').textContent='No se pudo cargar el modelo marino. Comprueba la conexión.')}
let routePick=null,routeOrigin=null,routeDestination=null,routeStops=[],routeGPSPending=false,etaEnabled=false;
let multiPoints=[],multiPath=[],multiLayer=null,draftLayer=null,multiMarkers=[],routeVersion=0,multiIndex=1;
function toggleOperationRoute(force){
  const show=typeof force==='boolean'?force:!document.body.classList.contains('operation-route-open');
  document.body.classList.toggle('operation-route-open',show);
  document.getElementById('opRouteBtn').setAttribute('aria-expanded',String(show));
  if(!show){routePick=null;routeGPSPending=false;routeUI();}
  else if(force!==true&&operationActive())beginRoutePick('stop');
}
function routeEntries(){return [...(routeOrigin?[{kind:'origin',p:routeOrigin,label:'Salida'}]:[]),...routeStops.map((p,index)=>({kind:'replace',p,index,label:'WP '+(index+1)})),...(routeDestination?[{kind:'destination',p:routeDestination,label:'Destino'}]:[])];}
function routeUI(message){
  const labels={origin:'Salida: mantén pulsado o toca el punto en el mapa.',destination:'Destino: mantén pulsado o toca el punto en el mapa.',stop:'Waypoint: mantén pulsado o toca el mapa. Puedes añadir varios.',replace:'Mover waypoint: mantén pulsado o toca el punto nuevo.'};
  const status=document.getElementById('routePickStatus');
  status.textContent=message||(routePick?labels[routePick.kind]:routeGPSPending?'Esperando una posición GPS reciente…':'Elige un control para fijar o editar la ruta.');
  const hint=document.getElementById('routeMapHint');
  hint.hidden=!routePick;
  hint.textContent=routePick?labels[routePick.kind]:'';
  map.getContainer().classList.toggle('route-map-picking',!!routePick);

  for(const [id,kind] of [['routeMapStart','origin'],['routeMapDestination','destination'],['routeMapWaypoint','stop']])document.getElementById(id).setAttribute('aria-pressed',String(routePick?.kind===kind));
  const list=document.getElementById('routePoints');list.replaceChildren();
  multiMarkers.forEach(m=>map.removeLayer(m));multiMarkers=[];
  for(const entry of routeEntries()){
    const {p,label,kind,index}=entry,li=document.createElement('li');
    li.textContent=label+' · '+p.lat.toFixed(5)+', '+p.lng.toFixed(5)+' ';
    const actions=kind==='replace'?[['↑','Subir',()=>moveMulti(index,-1),index===0],['↓','Bajar',()=>moveMulti(index,1),index===routeStops.length-1]]:[];
    actions.push(['Mover','Mover',()=>beginRoutePick(kind,index)],['×','Quitar',()=>removeRoutePoint(kind,index)]);
    for(const [labelText,description,fn,disabled] of actions){
      const b=document.createElement('button');b.type='button';b.textContent=labelText;b.setAttribute('aria-label',description+' '+label);b.disabled=!!disabled;b.onclick=fn;li.append(b);
    }
    list.append(li);multiMarkers.push(L.circleMarker(p,{radius:7,color:'#fff',fillColor:kind==='origin'?'#137cdb':kind==='destination'?'#cc7427':'#1684a4',fillOpacity:1,interactive:false}).bindTooltip(label,{permanent:true,direction:'top',offset:[0,-5]}).addTo(map));
  }
}
function beginRoutePick(kind,index){
  if(kind==='stop'&&routeStops.length>=98){routeUI('Límite de 98 waypoints. Quita uno antes de añadir otro.');return;}
  if(kind==='replace'&&!routeStops[index])return;
  routeGPSPending=false;
  routePick=routePick?.kind===kind&&kind!=='replace'?null:{kind,index};
  if(routePick&&operationActive())setFollow(false);
  routeUI();
  if(routePick&&!operationActive()){const el=document.getElementById('map');el.scrollIntoView?.({block:'center'});}
}
function syncRoute(){multiPoints=routeEntries().map(x=>x.p);}
function drawDraftRoute(){
  if(draftLayer){map.removeLayer(draftLayer);draftLayer=null;}
  if(multiPoints.length>=2&&!multiPath.length){
    draftLayer=L.polyline(multiPoints,{color:'#3499bd',weight:3,dashArray:'4 9',interactive:false}).addTo(map);
  }
}
function invalidateMulti(){if(typeof invalidateJourney==='function')invalidateJourney();routeVersion++;multiPath=[];multiIndex=1;if(multiLayer){map.removeLayer(multiLayer);multiLayer=null}document.getElementById('multiStatus').textContent='Ruta modificada: vuelve a calcular.'}
function commitRoute(message){
  syncRoute();activeWp=null;document.getElementById('wpSelect').value='';
  if(route){map.removeLayer(route);route=null;}
  invalidateMulti();drawDraftRoute();routeUI(message);refreshHud();
}
function applyRoutePoint(p){
  if(!routePick||!OceanCore.validPoint(p))return;
  const {kind,index}=routePick,point={lat:p.lat,lng:p.lng};
  if(kind==='origin')routeOrigin=point;
  if(kind==='destination')routeDestination=point;
  if(kind==='replace'&&routeStops[index])routeStops[index]=point;
  if(kind==='stop'&&routeStops.length<98)routeStops.push(point);
  if(kind!=='stop'||routeStops.length===98)routePick=null;
  commitRoute(kind==='stop'?(routePick?'Waypoint '+routeStops.length+' añadido. Marca otro punto en el mapa.':'Se alcanzó el límite de 98 waypoints.'):kind==='replace'?'Waypoint recolocado.':kind==='origin'?'Salida fijada en el mapa.':'Destino fijado en el mapa.');
}
function setRouteOriginFromGPS(){
  if(!OceanCore.fresh(pos))return;
  routeGPSPending=false;routePick=null;routeOrigin={lat:pos.lat,lng:pos.lng};
  commitRoute('Salida fijada con GPS (±'+Math.round(pos.accuracy)+' m).');
}
function addRouteGPS(){
  routePick=null;
  if(OceanCore.fresh(pos)){setRouteOriginFromGPS();return;}
  routeGPSPending=true;startGPS();
  if(gpsState==='unsupported'){routeGPSPending=false;routeUI('GPS no disponible. Elige la salida en el mapa.');}
  else routeUI();
}
function moveMulti(i,d){const j=i+d;if(j<0||j>=routeStops.length)return;routePick=null;[routeStops[i],routeStops[j]]=[routeStops[j],routeStops[i]];commitRoute();}
function removeRoutePoint(kind,index){
  routePick=null;routeGPSPending=false;
  if(kind==='origin')routeOrigin=null;else if(kind==='destination')routeDestination=null;else routeStops.splice(index,1);
  commitRoute();
}
function clearMulti(){routeOrigin=null;routeDestination=null;routeStops=[];routeGPSPending=false;routePick=null;commitRoute();}
function saveMulti(){
  const el=document.getElementById('multiStatus');
  if(!routeOrigin||!routeDestination){el.textContent='Fija la salida y el destino antes de guardar.';return;}
  if(!store('multiRoute',{points:multiPoints,path:multiPath,margin:document.getElementById('coastMargin').value,savedAt:Date.now()}))return;
  el.textContent='Ruta guardada en este dispositivo. Revisa la carta antes del seguimiento.';
}
function loadMulti(){
  const x=get('multiRoute',null);if(!x)return;
  let points,path;try{points=OceanCore.sanitizePoints(x.points);path=OceanCore.sanitizePoints(x.path||[],20000);}catch{return;}
  if(points.length<2)return;
  routePick=null;routeGPSPending=false;routeOrigin=points[0];routeDestination=points.at(-1);routeStops=points.slice(1,-1);
  commitRoute('Ruta guardada recuperada.');document.getElementById('coastMargin').value=x.margin||300;
  if(path.length>=2){multiPath=path;drawDraftRoute();multiLayer=L.polyline(path,{color:'#ffb85a',weight:4,dashArray:'8 6'}).bindTooltip('Propuesta guardada · revisión pendiente').addTo(map);map.fitBounds(multiLayer.getBounds(),{padding:[20,20]});document.getElementById('multiStatus').textContent='Propuesta recuperada '+(Number.isFinite(x.savedAt)?new Date(x.savedAt).toLocaleString('es-ES'):'sin fecha')+' · '+multiLength(path).toFixed(2)+' mn. Sin verificación actual de la costa. Revisa la carta antes de iniciar.';}
  refreshHud();
}
function toggleEta(){etaEnabled=!etaEnabled;for(const id of ['opEtaBtn','routeEtaBtn']){const b=document.getElementById(id);b.setAttribute('aria-pressed',String(etaEnabled));b.textContent=etaEnabled?'Desactivar ETA':'Activar ETA';}refreshHud();}
function refreshEta(){
  const info=document.getElementById('routeEtaInfo');
  const label=document.getElementById('opEta'), remaining=document.getElementById('opRemaining'), note=document.getElementById('opEtaNote');
  note.hidden=!etaEnabled;
  const show=(summary,eta='—',duration='—')=>{if(info.textContent!==summary)info.textContent=summary;if(note.textContent!==summary)note.textContent=summary;label.textContent=eta;remaining.textContent=duration;};
  if(!etaEnabled){show('ETA desactivado.','Desactivado');return;}
  if(typeof journey!=='undefined'&&journey.arrived){show('Llegada registrada.','Llegada','0 min');return;}
  const format=(seconds,source)=>{
    const total=Math.ceil(seconds/60),h=Math.floor(total/60),min=total%60;
    const duration=h?h+' h '+min+' min':min+' min';
    const arrival=new Date(Date.now()+total*60000).toLocaleString('es-ES',{hour:'2-digit',minute:'2-digit',...(total>=1440?{day:'2-digit',month:'2-digit'}:{}),timeZone:'Atlantic/Canary'});
    show('ETA '+arrival+' (Canarias) · '+duration+' · '+source,arrival,duration);
  };
  if(typeof journey!=='undefined'&&journey.active){
    if(!OceanCore.fresh(pos,Date.now(),20)){show('ETA en pausa: no hay GPS reciente y fiable.');return;}
    if(!Number.isFinite(journey.etaSeconds)){show('ETA en pausa: espera a tener velocidad GPS de al menos 0,5 kn.');return;}
    format(journey.etaSeconds,'velocidad GPS y distancia restante de la ruta');return;
  }
  if(routeOrigin&&routeDestination){
    const speed=Number(document.getElementById('etaCruiseKn').value);
    if(!Number.isFinite(speed)||speed<.5||speed>200){show('Indica una velocidad prevista entre 0,5 y 200 kn.');return;}
    const points=multiPath.length>=2?multiPath:multiPoints;
    const distance=points.slice(1).reduce((sum,p,i)=>sum+OceanCore.distance(points[i],p),0);
    if(distance<1){show('Fija puntos distintos para estimar la duración.');return;}
    format(distance/(speed*1852/3600),speed+' kn previstos desde ahora · '+(multiPath.length>=2?'propuesta sin validar':'línea recta por tramos, no es una ruta segura'));return;
  }
  const wp=activeWp===null?null:typeof activeWp==='object'?activeWp:get('waypoints',[])[activeWp];
  if(OceanCore.validPoint(wp)){
    if(!OceanCore.fresh(pos)||!Number.isFinite(pos.speed)||pos.speed<.257222){show('ETA en pausa: espera GPS reciente y al menos 0,5 kn.');return;}
    format(OceanCore.distance(pos,wp)/pos.speed,'velocidad GPS · distancia directa, no es una ruta segura');return;
  }
  show('Para estimar la llegada, fija salida y destino o selecciona un punto guardado.');
}

function multiLength(path){let m=0;for(let i=1;i<path.length;i++)m+=L.latLng(path[i-1]).distanceTo(path[i]);return m/1852}
let coastWorker=null,coastAbort=null;
async function calculateCoastal(){invalidateMulti();drawDraftRoute();const version=routeVersion,el=document.getElementById('multiStatus');if(!routeOrigin||!routeDestination){el.textContent='Fija la salida y el destino antes de calcular.';return}const margin=Number(document.getElementById('coastMargin').value);if(!Number.isFinite(margin)||margin<100||margin>1000){el.textContent='Margen permitido: 100–1000 m.';return}coastAbort?.abort();coastWorker?.terminate();coastAbort=new AbortController();const timer=setTimeout(()=>coastAbort.abort(),35000);routePick=null;routeGPSPending=false;routeUI();el.textContent='Consultando línea costera OSM…';try{let south=Math.min(...multiPoints.map(p=>p.lat))-.06,north=Math.max(...multiPoints.map(p=>p.lat))+.06,west=Math.min(...multiPoints.map(p=>p.lng))-.06,east=Math.max(...multiPoints.map(p=>p.lng))+.06;south=Math.floor(south*100)/100;north=Math.ceil(north*100)/100;west=Math.floor(west*100)/100;east=Math.ceil(east*100)/100;if(north-south>.8||east-west>.8)throw Error('Área demasiado extensa.');const query='[out:json][timeout:25];way["natural"="coastline"]('+[south,west,north,east].join(',')+');out tags geom;';const response=await fetch('https://overpass.private.coffee/api/interpreter?data='+encodeURIComponent(query),{signal:coastAbort.signal});if(!response.ok)throw Error('Servicio costero no disponible');const data=await response.json();if(data.remark)throw Error('Línea costera incompleta');if(version!==routeVersion)return;el.textContent='Calculando propuesta experimental…';const path=await new Promise((resolve,reject)=>{let w=new Worker('./coastal-worker.js');coastWorker=w;let timeout=setTimeout(()=>{w.terminate();reject(Error('Tiempo de cálculo superado'))},15000);w.onmessage=e=>{clearTimeout(timeout);w.terminate();e.data.error?reject(Error(e.data.error)):resolve(e.data.path)};w.onerror=()=>{clearTimeout(timeout);w.terminate();reject(Error('Motor de rutas no disponible en este navegador'))};w.postMessage({id:version,points:multiPoints,elements:data.elements,margin})});if(version!==routeVersion)return;multiPath=path;drawDraftRoute();multiIndex=1;if(route){map.removeLayer(route);route=null}multiLayer=L.polyline(path,{color:'#ffb85a',weight:4,dashArray:'8 6'}).bindTooltip('Propuesta experimental · no validada').addTo(map);map.fitBounds(multiLayer.getBounds(),{padding:[20,20]});el.textContent='Propuesta experimental: '+multiLength(path).toFixed(2)+' mn · margen OSM '+margin+' m. Revisa cada tramo con carta oficial: no comprueba bajos, tráfico, obstáculos ni restricciones. La línea costera puede ser incompleta.';refreshHud();}catch(e){if(version===routeVersion)el.textContent='Sin propuesta: '+(e.name==='AbortError'?'Consulta cancelada o agotada.':e.message)+' Verifica carta oficial.'}finally{clearTimeout(timer)}}


let sensorHeading=null,sensorTime=0,sensorListening=false,sensorKind='',avgDistance=0,avgSeconds=0,avgLast=null;
let theme=get('displayTheme','auto');const themeMedia=matchMedia('(prefers-color-scheme: dark)');
function applyTheme(){let actual=theme==='auto'?(themeMedia.matches?'dark':'day'):theme;document.body.classList.toggle('day',actual==='day');document.body.classList.toggle('night',actual==='night');for(const id of ['normalTheme','opTheme'])document.getElementById(id).textContent='Tema: '+({auto:'Auto',dark:'Oscuro',day:'Día',night:'Noche'}[theme])}
function cycleTheme(){let modes=['auto','day','dark','night'];theme=modes[(modes.indexOf(theme)+1)%modes.length];store('displayTheme',theme);applyTheme()}
themeMedia.addEventListener?.('change',applyTheme);applyTheme();
function readOrientation(e){let h=null;if(Number.isFinite(e.webkitCompassHeading)&&e.webkitCompassAccuracy!==-1){h=e.webkitCompassHeading;sensorKind='Sensor (referencia del sistema)'}else if(e.absolute===true&&Number.isFinite(e.alpha)){h=360-e.alpha;sensorKind='Sensor absoluto'}if(h!==null){sensorHeading=(h%360+360)%360;sensorTime=Date.now()}}
async function enableCompass(){if(sensorListening)return;let D=window.DeviceOrientationEvent;let status=document.getElementById('sensorStatus');if(!D){status.textContent='Sensor no compatible';alert(status.textContent);return}try{if(typeof D.requestPermission==='function'&&await D.requestPermission()!=='granted')throw Error('Permiso no concedido');window.addEventListener('deviceorientationabsolute',readOrientation);window.addEventListener('deviceorientation',readOrientation);sensorListening=true;status.textContent='Esperando orientación absoluta. Mantén el teléfono horizontal y alineado; no equivale al rumbo de proa.';document.getElementById('opSensorBtn').textContent='Sensor activo';document.getElementById('normalSensorBtn').textContent='Sensor activo'}catch(e){status.textContent='Sensor no disponible: '+e.message;alert(status.textContent)}}
function sampleAverage(p){if(!tracking){avgLast=null;return}let t=p.timestamp,sp=p.coords.speed;if(!Number.isFinite(sp)||sp<0||p.coords.accuracy>60){avgLast=null;return}if(avgLast){let dt=(t-avgLast.t)/1000;if(dt>0&&dt<=20){avgDistance+=(sp+avgLast.sp)*.5*dt;avgSeconds+=dt}}avgLast={t,sp}}

function centerOnGPS(zoom){
  if(!OceanCore.fresh(pos))return false;
  if(zoom)map.setView(pos,Math.max(map.getZoom(),14),{animate:false});
  else map.panTo(pos,{animate:false});
  return true;
}
function setFollow(enabled){
  followGPS=enabled;
  const b=document.getElementById('followBtn');
  b.textContent=followGPS?'Seguir GPS ✓':'Seguir GPS';
  b.setAttribute('aria-pressed',String(followGPS));
}
function recenterOperation(){setFollow(true);if(!centerOnGPS(true))startGPS()}
function toggleFollow(){
  if(followGPS)setFollow(false);else recenterOperation();
}
map.on('dragstart',()=>{if(operationActive()&&followGPS)setFollow(false)});
function resizeOperation(){
  if(!operationActive())return;
  map.invalidateSize({pan:false,debounceMoveend:true});
  if(followGPS)centerOnGPS(false);
}
if(window.ResizeObserver)new ResizeObserver(resizeOperation).observe(document.getElementById('map'));
window.addEventListener('resize',resizeOperation);
function refreshHud(){const put=(id,v)=>document.getElementById(id).textContent=v;put('opAvg',avgSeconds>0?(avgDistance/avgSeconds*1.943844).toFixed(1)+' kn':'—');let sensorFresh=sensorHeading!==null&&Date.now()-sensorTime<5000;let sensorText=sensorFresh?Math.round(sensorHeading)%360+'° · '+sensorKind:'—';put('opSensor',sensorText);put('normalSensor',sensorText);put('opWind',Number.isFinite(lastWeather?.wind_speed_10m)?(lastWeather.wind_speed_10m/1.852).toFixed(1)+' kn · modelo':'—');const fresh=OceanCore.fresh(pos);if(!fresh&&map.hasLayer(gpsMarker))map.removeLayer(gpsMarker);const kn=fresh&&Number.isFinite(pos.speed)&&pos.speed>=0?pos.speed*1.943844:null;const heading=fresh&&Number.isFinite(pos.course)&&kn!==null&&kn>=0.5?pos.course:null;for(const id of ['needle','opNeedle']){let el=document.getElementById(id);el.style.visibility=heading===null?'hidden':'visible';if(heading!==null){el.style.transformBox='view-box';el.style.transformOrigin='120px 120px';el.style.transform='rotate('+heading+'deg)';}}put('opSpeed',kn===null?'—':kn.toFixed(1));put('speed',kn===null?'—':kn.toFixed(1));put('opCourse',heading===null?'—':Math.round(heading)%360+'°');put('course',heading===null?'—':Math.round(heading)%360+'°');put('opHeading',heading===null?'COG no disponible':Math.round(heading)%360+'° · '+['N','NE','E','SE','S','SO','O','NO'][Math.round(heading/45)%8]);document.getElementById('opBar').style.width=(kn===null?0:Math.min(100,kn/40*100))+'%';put('opAccuracy',fresh?'±'+Math.round(pos.accuracy)+' m':'Sin señal reciente');let w=activeWp===null?null:typeof activeWp==='object'?activeWp:get('waypoints',[])[activeWp];put('opDestination',w?.name||'Sin destino');let nm=fresh&&w?L.latLng(pos.lat,pos.lng).distanceTo([w.lat,w.lng])/1852:null;put('opDistance',nm===null?'—':nm.toFixed(2)+' mn');if(multiPath.length){put('opDestination','Propuesta sin seguimiento');nm=null;put('opDistance',multiLength(multiPath).toFixed(2)+' mn total');}if(!multiPath.length&&routeOrigin&&routeDestination){put('opDestination','Destino en mapa');put('opDistance',multiLength(multiPoints).toFixed(2)+' mn por tramos');}put('opTrip',tracking?(trackDistance/1852).toFixed(2)+' mn':'Track inactivo');renderTrackControls();put('accuracy',fresh?Math.round(pos.accuracy):'—');if(typeof refreshProfessional==='function')refreshProfessional();refreshEta();renderBoatDepth()}
setInterval(refreshHud,1000);
document.getElementById('opAutoTrack').checked=get('autoTrackOperation',true)!==false;routeUI();renderWaypoints();renderHistory();renderChecks();document.getElementById('waveLimit').value=alarmConfig.wave;document.getElementById('windLimit').value=alarmConfig.wind;loadWeather();loadSea();if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js');
