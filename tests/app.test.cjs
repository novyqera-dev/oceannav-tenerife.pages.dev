const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{JSDOM}=require('jsdom');
function setup(saved={}){const dom=new JSDOM(fs.readFileSync('index.html','utf8'),{url:'https://oceannav.example/',runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window;w.matchMedia=()=>({matches:true,addEventListener(){}});w.alert=()=>{};w.confirm=()=>true;w.fetch=async()=>({ok:false,status:503,json:async()=>({error:'Unavailable'}),text:async()=>''});w.setInterval=()=>0;w.ResizeObserver=class{observe(){}};w.SVGSVGElement.prototype.createSVGRect=()=>({});w.URL.createObjectURL=()=> 'blob:test';w.URL.revokeObjectURL=()=>{};w.navigator.geolocation={watchPosition:()=>1,clearWatch(){}};w.navigator.clipboard={writeText:async()=>{}};for(const[k,v]of Object.entries(saved))w.localStorage.setItem('oceannav-'+k,JSON.stringify(v));for(const script of ['vendor/leaflet.js','nav-core.js','bathymetry.js','app.js','professional.js','connected.js'])vm.runInContext(fs.readFileSync(script,'utf8'),dom.getInternalVMContext(),{filename:script});return dom}
function gps(w,{lat=28.01,lng=-16.67,accuracy=5,speed=5,heading=90,time=Date.now()}={}){w.eval(`fix({coords:{latitude:${lat},longitude:${lng},accuracy:${accuracy},speed:${speed},heading:${heading}},timestamp:${time}})`)}
test('app initialises every section and receives GPS without a ReferenceError',async()=>{const dom=setup(),w=dom.window;gps(w);assert.equal(w.document.getElementById('speed').textContent,'9.7');assert.equal(w.eval('followGPS'),true);assert.equal(w.document.getElementById('course').textContent,'90°');assert.equal(w.document.querySelectorAll('#needle,#opNeedle').length,2);await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
test('no compass data is invented at rest; expired GPS is withdrawn',async()=>{const dom=setup(),w=dom.window;gps(w,{speed:0});assert.equal(w.document.getElementById('course').textContent,'—');w.eval('pos.time=Date.now()-30000;refreshHud()');assert.equal(w.document.getElementById('speed').textContent,'—');assert.equal(w.document.getElementById('accuracy').textContent,'—');await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
test('anchor needs precision; alarm latches after two different outside fixes and clears only on disarm',async()=>{const dom=setup(),w=dom.window;w.eval('armAnchor()');assert.equal(w.eval('anchor'),null);gps(w);w.eval('armAnchor()');assert.ok(w.eval('anchor'));gps(w,{lat:28.012,time:Date.now()+1});assert.equal(w.eval('anchorLatched'),false);w.eval('tickProfessional();tickProfessional()');assert.equal(w.eval('anchorLatched'),false);gps(w,{lat:28.013,time:Date.now()+2});assert.equal(w.eval('anchorLatched'),true);gps(w);assert.equal(w.eval('anchorLatched'),true);w.eval('disarmAnchor()');assert.equal(w.eval('anchorLatched'),false);await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
test('MOB never uses map centre, preserves original position and survives reload',async()=>{const dom=setup(),w=dom.window;w.eval('markMOB()');assert.equal(w.eval('mob'),null);gps(w);w.eval('markMOB()');const m=w.eval('({...mob})');gps(w,{lat:28.02});w.eval('markMOB()');assert.equal(w.eval('mob.lat'),m.lat);w.eval('resolveMOB()');assert.equal(w.eval('mob.active'),false);assert.equal(JSON.parse(w.localStorage.getItem('oceannav-events'))[0].type,'MOB resuelto');await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
test('route review, GPS and departure proximity are required; edits stop tracking',async()=>{const dom=setup(),w=dom.window;gps(w);w.eval('multiPath=[{lat:28.01,lng:-16.67},{lat:28.02,lng:-16.67}];startJourney()');assert.equal(w.eval('journey.active'),false);w.document.getElementById('routeReviewed').checked=true;w.eval('startJourney()');assert.equal(w.eval('journey.active'),true);w.eval('invalidateMulti()');assert.equal(w.eval('journey.active'),false);assert.equal(w.document.getElementById('routeReviewed').checked,false);await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
test('stored waypoint names and dive labels cannot inject markup',async()=>{const dom=setup({waypoints:[{lat:28,lng:-16,name:'<img src=x onerror="alert(1)">'}],diveSites:[{lat:28,lng:-16,name:'<img src=x onerror="alert(1)">'}]}),w=dom.window;gps(w);w.eval('activeWp=0;updateNav();planRoute()');assert.equal(w.document.querySelectorAll('#navInfo img,#planInfo img,#wpSelect img,#diveList img').length,0);assert.ok(w.document.getElementById('navInfo').textContent.includes('<img'));w.eval('diveLayers[0].openTooltip()');assert.equal(w.document.querySelectorAll('.leaflet-tooltip img').length,0);await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
test('offline overlay rejects bad coordinates, unsupported geometry and missing license',async()=>{const dom=setup(),w=dom.window;const data={format:'oceannav-offline-geojson',title:'Own',source:'https://example.org',license:'CC0',geojson:{type:'FeatureCollection',features:[{geometry:{type:'Point',coordinates:[-16,28]},properties:{name:'A'}}]}};w.testMap=data;assert.equal(w.eval('validateOfflineMap(testMap).geojson.features.length'),1);data.license='';assert.throws(()=>w.eval('validateOfflineMap(testMap)'));data.license='CC0';data.geojson.features[0].geometry.coordinates=[-16,91];assert.throws(()=>w.eval('validateOfflineMap(testMap)'));await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
test('Signal K stale position is not renewed by a later speed-only message',async()=>{const dom=setup(),w=dom.window;let now=Date.now();w.testDelta={context:'vessels.urn:mrn:imo:mmsi:123456789',updates:[{timestamp:new Date(now-25000).toISOString(),values:[{path:'navigation.position',value:{latitude:28.01,longitude:-16.67}}]}]};w.eval('consumeDelta(testDelta)');const previous=w.eval('[...traffic.values()][0].time');w.testDelta.updates=[{timestamp:new Date(now).toISOString(),values:[{path:'navigation.speedOverGround',value:5}]}];w.eval('consumeDelta(testDelta)');assert.equal(w.eval('[...traffic.values()][0].time'),previous);await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
test('missing meteo/AI credentials cause no public provider request and local copilot works',async()=>{const dom=setup(),w=dom.window;w.document.getElementById('copilotQuestion').value='estado del fondeo';w.eval('askLocalCopilot()');assert.ok(w.document.getElementById('copilotProvider').textContent.includes('sin IA'));await assert.rejects(w.eval("weatherRequest('weather')"),/acceso/);await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
test('invalid stored arrays fall back; local storage failures are visible',async()=>{const dom=setup({waypoints:{bad:'data'},diveSites:{bad:'data'}}),w=dom.window;assert.equal(w.document.querySelectorAll('#wpSelect option').length,1);w.Storage.prototype.setItem=()=>{throw Error('Quota')};assert.equal(w.eval("store('x',{})"),false);assert.ok(w.document.getElementById('storageWarning').textContent.includes('No se han podido guardar'));await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
test('saved route restores geometry offline and always clears route review',async()=>{const dom=setup(),w=dom.window;w.eval('routeOrigin={lat:28,lng:-16};routeDestination={lat:28.01,lng:-16};syncRoute();multiPath=[...multiPoints];saveMulti();clearMulti();loadMulti()');assert.equal(w.eval('multiPath.length'),2);assert.equal(w.document.getElementById('routeReviewed').checked,false);assert.ok(w.document.getElementById('multiStatus').textContent.includes('Sin verificación actual'));await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
test('sensor orientation stays distinct from COG and expires independently',async()=>{const dom=setup(),w=dom.window;gps(w,{heading:90});w.eval('readOrientation({absolute:true,alpha:180});refreshHud()');assert.equal(w.document.getElementById('course').textContent,'90°');assert.ok(w.document.getElementById('opSensor').textContent.startsWith('180°'));w.eval('sensorTime=Date.now()-6000;refreshHud()');assert.equal(w.document.getElementById('opSensor').textContent,'—');await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
test('stored active MOB is restored but an anchor watch must be armed again',async()=>{const dom=setup({mob:{lat:28,lng:-16,time:Date.now(),accuracy:5,active:true},anchor:{lat:28,lng:-16,radius:60}}),w=dom.window;assert.equal(w.eval('mob.active'),true);assert.equal(w.eval('anchor'),null);assert.ok(w.document.getElementById('anchorStatus').textContent.includes('vuelve a activar'));await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
test('EMODnet uses a fixed local grid, separate from the rainbow layer',async()=>{
 const dom=setup(),w=dom.window,requests=[];
 const f=fs.readFileSync('data/tenerife-emodnet-2024-v2.odb');
 w.fetch=async url=>{requests.push(String(url));return {ok:true,arrayBuffer:async()=>f.buffer.slice(f.byteOffset,f.byteOffset+f.length)}};
 assert.equal(w.eval('bathy.wmsParams.layers'),'emodnet:mean_rainbowcolour');
 w.eval("map.fire('click',{latlng:L.latLng(27.98,-16.70)})");
 await w.eval('depthLoad');
 assert.deepEqual(requests,['https://oceannav.example/data/tenerife-emodnet-2024-v2.odb']);
 assert.equal(w.document.getElementById('probeDepth').textContent,'704,2 m');
 await new Promise(resolve=>setImmediate(resolve));dom.window.close();
});
test('emergency text identifies stale location and live GPS marker is withdrawn',async()=>{const dom=setup(),w=dom.window;gps(w);assert.ok(w.eval('emergencyText()').includes('posición GPS reciente'));w.eval('pos.time=Date.now()-30000;refreshHud()');assert.ok(w.eval('emergencyText()').includes('ÚLTIMA POSICIÓN CONOCIDA, NO ACTUAL'));assert.equal(w.eval('map.hasLayer(gpsMarker)'),false);await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
function clickOperation(w,id){w.eval(w.document.getElementById(id).getAttribute('onclick'))}
test('operation starts GPS and track on first reliable fix, and stop persists without a forced download',async()=>{
 const dom=setup(),w=dom.window,d=w.document;let watches=0,downloads=0;
 w.navigator.geolocation.watchPosition=()=>{watches++;return 1};
 w.HTMLAnchorElement.prototype.click=()=>{downloads++};
 clickOperation(w,'enterOperation');
 assert.equal(d.body.classList.contains('operation'),true);
 assert.equal(watches,1);
 assert.equal(w.eval('tracking'),false);
 assert.equal(d.getElementById('opTrackBtn').textContent,'Cancelar track');
 const now=Date.now();
 gps(w,{lat:28.023,lng:-16.681,accuracy:500,time:now-5});
 assert.equal(w.eval('tracking'),false);
 gps(w,{lat:28.023,lng:-16.681,time:now-4});
 assert.equal(w.eval('tracking'),true);
 assert.equal(w.eval('track.length'),1);
 gps(w,{lat:28.024,lng:-16.681,time:now-3});
 assert.equal(w.eval('track.length'),2);
 assert.ok(w.eval('trackDistance')>100);
 clickOperation(w,'opTrackBtn');
 assert.equal(w.eval('tracking'),false);
 assert.equal(JSON.parse(w.localStorage.getItem('oceannav-tracks'))[0].points.length,2);
 assert.equal(downloads,0);
 gps(w,{lat:28.025,lng:-16.681,time:now-2});
 assert.equal(w.eval('tracking'),false);
 clickOperation(w,'opTrackBtn');
 assert.equal(w.eval('tracking'),true);
 clickOperation(w,'exitOperation');
 assert.equal(w.eval('tracking'),false);
 await new Promise(resolve=>setImmediate(resolve));dom.window.close();
});
test('operation allows cancelling auto-record and suspending map follow without stopping GPS',async()=>{
 const dom=setup(),w=dom.window,d=w.document;
 clickOperation(w,'enterOperation');clickOperation(w,'opTrackBtn');
 gps(w,{lat:28.023,lng:-16.681});
 assert.equal(w.eval('tracking'),false);
 w.eval("map.fire('dragstart')");
 assert.equal(d.getElementById('followBtn').getAttribute('aria-pressed'),'false');
 assert.equal(w.eval('watch'),1);
 clickOperation(w,'opRecenterBtn');
 assert.equal(d.getElementById('followBtn').getAttribute('aria-pressed'),'true');
 await new Promise(resolve=>setImmediate(resolve));dom.window.close();
});
test('disabling auto-track is persistent; a track started before Operation is not stopped on leaving',async()=>{
 const dom=setup({autoTrackOperation:false}),w=dom.window,d=w.document;
 assert.equal(d.getElementById('opAutoTrack').checked,false);
 clickOperation(w,'enterOperation');gps(w);
 assert.equal(w.eval('tracking'),false);
 clickOperation(w,'exitOperation');clickOperation(w,'trackBtn');
 clickOperation(w,'enterOperation');clickOperation(w,'exitOperation');
 assert.equal(w.eval('tracking'),true);
 await new Promise(resolve=>setImmediate(resolve));dom.window.close();
});
test('temporary GPS errors keep one watch; permission denial cancels pending automatic recording',async()=>{
 const dom=setup(),w=dom.window,d=w.document;let fail,watchers=0,cleared=0;
 w.navigator.geolocation.watchPosition=(_,error)=>{fail=error;watchers++;return watchers};
 w.navigator.geolocation.clearWatch=()=>{cleared++};
 clickOperation(w,'enterOperation');
 fail({code:3});clickOperation(w,'opRecenterBtn');
 assert.equal(watchers,1);assert.equal(cleared,0);
 gps(w);
 assert.equal(w.eval('tracking'),true);
 assert.match(d.getElementById('opGpsStatus').textContent,/GPS activo/);
 clickOperation(w,'opTrackBtn');
 assert.equal(d.getElementById('followBtn').getAttribute('aria-pressed'),'true');
 fail({code:1});
 assert.equal(cleared,1);
 assert.match(d.getElementById('opGpsStatus').textContent,/denegado/);
 assert.equal(w.eval('operationAutoPending'),false);
 assert.equal(w.eval('tracking'),false);
 await new Promise(resolve=>setImmediate(resolve));dom.window.close();
});
test('track points stay recoverable for GPX when browser storage fails',async()=>{
 const dom=setup(),w=dom.window,d=w.document;
 clickOperation(w,'enterOperation');gps(w);
 w.Storage.prototype.setItem=()=>{throw Error('quota')};
 clickOperation(w,'opTrackBtn');
 assert.equal(w.eval('tracking'),false);
 assert.equal(w.eval('track.length'),1);
 assert.match(d.getElementById('trackStatus').textContent,/Exporta el GPX/);
 clickOperation(w,'opTrackBtn');
 assert.equal(w.eval('tracking'),false);
 assert.equal(w.eval('track.length'),1);
 await new Promise(resolve=>setImmediate(resolve));dom.window.close();
});
test('both cockpit needles show GPS course and disappear when the fix expires',async()=>{
 const dom=setup(),w=dom.window,d=w.document;gps(w,{heading:215,speed:5});
 for(const id of ['needle','opNeedle']){
  const needle=d.getElementById(id);
  assert.equal(needle.style.transform,'rotate(215deg)');
  assert.equal(needle.style.transformOrigin,'120px 120px');
  assert.equal(needle.style.visibility,'visible');
 }
 w.eval('pos.time=Date.now()-30000;refreshHud()');
 for(const id of ['needle','opNeedle'])assert.equal(d.getElementById(id).style.visibility,'hidden');
 await new Promise(resolve=>setImmediate(resolve));dom.window.close();
});

function mapTap(w,lat,lng){w.eval("map.fire('click',{latlng:{lat:"+lat+",lng:"+lng+"}})")}
function points(w){return JSON.parse(w.eval('JSON.stringify(multiPoints)')).map(x=>[x.lat,x.lng])}
test('operation route controls set manual endpoints, append multiple ordered waypoints, and cancel map selection',async()=>{
 const dom=setup(),w=dom.window,d=w.document;
 clickOperation(w,'enterOperation');clickOperation(w,'opRouteBtn');
 assert.equal(d.getElementById('opRouteBtn').getAttribute('aria-expanded'),'true');
 clickOperation(w,'routeMapDestination');mapTap(w,28,-16.6);
 clickOperation(w,'routeMapStart');mapTap(w,28,-16.7);
 clickOperation(w,'routeMapWaypoint');mapTap(w,28.01,-16.68);mapTap(w,28.01,-16.65);
 assert.deepEqual(points(w),[[28,-16.7],[28.01,-16.68],[28.01,-16.65],[28,-16.6]]);
 assert.equal(d.querySelectorAll('#routePoints li').length,4);
 assert.equal(d.getElementById('followBtn').getAttribute('aria-pressed'),'false');
 assert.equal(w.eval('!!draftLayer'),true);
 d.querySelector('button[aria-label="Subir WP 2"]').click();
 assert.deepEqual(points(w),[[28,-16.7],[28.01,-16.65],[28.01,-16.68],[28,-16.6]]);
 d.querySelector('button[aria-label="Mover WP 1"]').click();mapTap(w,28.02,-16.65);
 assert.deepEqual(points(w)[1],[28.02,-16.65]);
 clickOperation(w,'routeMapWaypoint');clickOperation(w,'closeRouteEditor');mapTap(w,28.02,-16.61);
 assert.equal(points(w).length,4);
 assert.equal(d.getElementById('opRouteBtn').getAttribute('aria-expanded'),'false');
 await new Promise(resolve=>setImmediate(resolve));dom.window.close();
});
test('GPS origin waits for a reliable fix, preserves destination and stops, and manual selection cancels waiting',async()=>{
 const dom=setup(),w=dom.window;clickOperation(w,'routeMapDestination');mapTap(w,28,-16.6);
 clickOperation(w,'routeMapWaypoint');mapTap(w,28.01,-16.65);clickOperation(w,'routeGpsStart');
 assert.equal(w.eval('routeGPSPending'),true); const now=Date.now();
 gps(w,{lat:28,lng:-16.7,accuracy:200,time:now-2});assert.equal(w.eval('routeOrigin'),null);
 gps(w,{lat:28,lng:-16.7,time:now-1});assert.deepEqual(points(w),[[28,-16.7],[28.01,-16.65],[28,-16.6]]);
 w.eval('pos.time=Date.now()-40000');clickOperation(w,'routeGpsStart');clickOperation(w,'routeMapStart');mapTap(w,28.02,-16.72);
 gps(w,{lat:28,lng:-16.73});assert.deepEqual(points(w)[0],[28.02,-16.72]);
 await new Promise(resolve=>setImmediate(resolve));dom.window.close();
});
test('ETA starts only on demand; planned estimate uses each leg and cruise speed without GPS',async()=>{
 const dom=setup(),w=dom.window,d=w.document;
 clickOperation(w,'routeMapStart');mapTap(w,28,-16.7);clickOperation(w,'routeMapDestination');mapTap(w,28,-16.6);
 assert.equal(d.getElementById('opEta').textContent,'Desactivado');
 clickOperation(w,'opEtaBtn');const direct=parseInt(d.getElementById('opRemaining').textContent);
 clickOperation(w,'routeMapWaypoint');mapTap(w,28.3,-16.65);
 assert.match(d.getElementById('routeEtaInfo').textContent,/línea recta por tramos, no es una ruta segura/);
 assert.ok(d.getElementById('opRemaining').textContent.includes('h'));
 assert.ok(direct>0);
 d.getElementById('etaCruiseKn').value='0';w.eval('refreshHud()');assert.equal(d.getElementById('opEta').textContent,'—');
 clickOperation(w,'routeEtaBtn');assert.equal(d.getElementById('opEta').textContent,'Desactivado');
 assert.equal(d.getElementById('opEtaBtn').getAttribute('aria-pressed'),'false');
 await new Promise(resolve=>setImmediate(resolve));dom.window.close();
});
test('active route ETA uses GPS, pauses on stationary or stale fix, and does not undo chart review',async()=>{
 const dom=setup(),w=dom.window,d=w.document;const t=Date.now();gps(w,{lat:28,lng:-16.7,speed:5,time:t-2});
 w.eval('multiPath=[{lat:28,lng:-16.7},{lat:28,lng:-16.6}];startJourney()');
 assert.equal(w.eval('journey.active'),false);
 d.getElementById('routeReviewed').checked=true;w.eval('startJourney()');clickOperation(w,'opEtaBtn');
 assert.match(d.getElementById('routeEtaInfo').textContent,/velocidad GPS y distancia restante/);
 gps(w,{lat:28,lng:-16.69,speed:0,time:t-1});assert.equal(d.getElementById('opEta').textContent,'—');
 gps(w,{lat:28,lng:-16.68,speed:5,time:t});w.eval('pos.time=Date.now()-40000;refreshHud()');
 assert.match(d.getElementById('routeEtaInfo').textContent,/no hay GPS reciente/);
 clickOperation(w,'opEtaBtn');assert.equal(w.eval('journey.active'),true);
 await new Promise(resolve=>setImmediate(resolve));dom.window.close();
});
test('a saved draft restores endpoints and waypoints without reviving active ETA or review',async()=>{
 const dom=setup(),w=dom.window,d=w.document;
 clickOperation(w,'routeMapStart');mapTap(w,28,-16.7);clickOperation(w,'routeMapDestination');mapTap(w,28,-16.6);
 clickOperation(w,'routeMapWaypoint');mapTap(w,28.03,-16.67);w.eval('saveMulti()');
 const copy=JSON.parse(w.localStorage.getItem('oceannav-multiRoute'));
 const reopened=setup({multiRoute:copy}),q=reopened.window;q.eval('loadMulti()');
 assert.deepEqual(points(q),[[28,-16.7],[28.03,-16.67],[28,-16.6]]);
 assert.equal(q.document.getElementById('routeReviewed').checked,false);
 assert.equal(q.document.getElementById('opEta').textContent,'Desactivado');
 await new Promise(resolve=>setImmediate(resolve));dom.window.close();reopened.window.close();
});

function pressEvent(w,type,{x=80,y=80,t=0,id=1,primary=true,kind='touch'}={}){
 const e=new w.MouseEvent(type,{bubbles:true,cancelable:true,clientX:x,clientY:y,button:0});
 Object.defineProperties(e,{pointerId:{value:id},isPrimary:{value:primary},pointerType:{value:kind},timeStamp:{value:t}});
 return w.document.getElementById('map').dispatchEvent(e);
}
test('Ruta / WP arms placement; held touches give one point only and connect manual endpoints',async()=>{
 const dom=setup(),w=dom.window,d=w.document;
 clickOperation(w,'enterOperation');clickOperation(w,'opRouteBtn');
 assert.equal(d.getElementById('routeMapWaypoint').getAttribute('aria-pressed'),'true');
 assert.match(d.getElementById('routeMapHint').textContent,/mantén pulsado/);
 const mark=(x,y)=>{pressEvent(w,'pointerdown',{x,y});pressEvent(w,'pointerup',{x,y,t:530});assert.equal(pressEvent(w,'click',{x,y,t:550}),false);};
 clickOperation(w,'routeMapStart');mark(75,90);
 clickOperation(w,'routeMapDestination');mark(190,190);
 clickOperation(w,'routeMapWaypoint');mark(110,110);mark(150,160);
 assert.equal(points(w).length,4);
 assert.equal(w.eval('!!draftLayer'),true);
 assert.equal(d.querySelectorAll('#routePoints li').length,4);
 assert.equal(d.getElementById('routeReviewed').checked,false);
 await new Promise(resolve=>setImmediate(resolve));dom.window.close();
});
test('moving, multi-touch, cancellation and closed edit mode do not place a held point',async()=>{
 const dom=setup(),w=dom.window,d=w.document;
 clickOperation(w,'enterOperation');clickOperation(w,'opRouteBtn');
 pressEvent(w,'pointerdown');pressEvent(w,'pointermove',{x:120,t:80});pressEvent(w,'pointerup',{t:550});
 pressEvent(w,'pointerdown');pressEvent(w,'pointerdown',{id:2,primary:false,t:30});pressEvent(w,'pointerup',{t:550});
 pressEvent(w,'pointerdown');pressEvent(w,'pointercancel',{t:300});pressEvent(w,'pointerup',{t:550});
 pressEvent(w,'pointerdown');clickOperation(w,'closeRouteEditor');pressEvent(w,'pointerup',{t:550});
 pressEvent(w,'pointerdown');pressEvent(w,'pointerup',{t:550});
 assert.equal(points(w).length,0);
 assert.equal(d.getElementById('routeMapHint').hidden,true);
 await new Promise(resolve=>setImmediate(resolve));dom.window.close();
});
test('compact depth readouts are independent in both modes and never retain an old reading',async()=>{
 const dom=setup(),w=dom.window,d=w.document;
 const f=fs.readFileSync('data/tenerife-emodnet-2024-v2.odb');
 w.gridData=f.buffer.slice(f.byteOffset,f.byteOffset+f.length);
 w.eval('depthGrid=OceanDepth.decode(gridData)');
 const value=id=>d.getElementById(id).textContent;
 w.eval("map.fire('click',{latlng:L.latLng(27.98,-16.70)})");
 assert.equal(value('probeDepth'),'704,2 m');assert.equal(value('opProbeDepth'),'704,2 m');
 assert.equal(d.querySelector('.depth-cursor').textContent,'704,2 m');
 assert.match(value('depthDetailCoords'),/27.98000.*-16.70000/);
 w.navigator.geolocation.watchPosition=()=>1;
 clickOperation(w,'enterOperation');gps(w,{lat:27.94,lng:-16.58});
 assert.equal(value('boatDepth'),'1706,6 m');assert.equal(value('opBoatDepth'),'1706,6 m');
 assert.equal(value('opProbeDepth'),'704,2 m');
 w.eval('probe.setLatLng([28.003,-16.653]);probe.fire("dragend")');
 assert.equal(value('opProbeDepth'),'1,23 m');assert.match(value('depthDetailQuality'),/interpolada/);
 assert.equal(value('opBoatDepth'),'1706,6 m');
 w.eval('pos.time=Date.now()-13001;refreshHud()');assert.equal(value('opBoatDepth'),'—');
 gps(w,{lat:28.0089,lng:-16.658});assert.equal(value('opBoatDepth'),'—');
 w.eval("map.fire('click',{latlng:L.latLng(28.0089,-16.658)})");
 assert.equal(value('probeDepth'),'—');assert.equal(value('depthDetailValue'),'Sin dato');
 assert.equal(d.querySelector('.depth-cursor'),null);
 await new Promise(resolve=>setImmediate(resolve));dom.window.close();
});
