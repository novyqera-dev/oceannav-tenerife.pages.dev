const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{JSDOM}=require('jsdom');
function setup(saved={}){const dom=new JSDOM(fs.readFileSync('index.html','utf8'),{url:'https://oceannav.example/',runScripts:'outside-only',pretendToBeVisual:true});const w=dom.window;w.matchMedia=()=>({matches:true,addEventListener(){}});w.alert=()=>{};w.confirm=()=>true;w.fetch=async()=>({ok:false,status:503,json:async()=>({error:'Unavailable'}),text:async()=>''});w.setInterval=()=>0;w.ResizeObserver=class{observe(){}};w.SVGSVGElement.prototype.createSVGRect=()=>({});w.URL.createObjectURL=()=> 'blob:test';w.URL.revokeObjectURL=()=>{};w.navigator.geolocation={watchPosition:()=>1,clearWatch(){}};w.navigator.clipboard={writeText:async()=>{}};for(const[k,v]of Object.entries(saved))w.localStorage.setItem('oceannav-'+k,JSON.stringify(v));for(const script of ['vendor/leaflet.js','nav-core.js','app.js','professional.js','connected.js'])vm.runInContext(fs.readFileSync(script,'utf8'),dom.getInternalVMContext(),{filename:script});return dom}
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
test('saved route restores geometry offline and always clears route review',async()=>{const dom=setup(),w=dom.window;w.eval('multiPoints=[{lat:28,lng:-16},{lat:28.01,lng:-16}];multiPath=[...multiPoints];saveMulti();clearMulti();loadMulti()');assert.equal(w.eval('multiPath.length'),2);assert.equal(w.document.getElementById('routeReviewed').checked,false);assert.ok(w.document.getElementById('multiStatus').textContent.includes('Sin verificación actual'));await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
test('sensor orientation stays distinct from COG and expires independently',async()=>{const dom=setup(),w=dom.window;gps(w,{heading:90});w.eval('readOrientation({absolute:true,alpha:180});refreshHud()');assert.equal(w.document.getElementById('course').textContent,'90°');assert.ok(w.document.getElementById('opSensor').textContent.startsWith('180°'));w.eval('sensorTime=Date.now()-6000;refreshHud()');assert.equal(w.document.getElementById('opSensor').textContent,'—');await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
test('stored active MOB is restored but an anchor watch must be armed again',async()=>{const dom=setup({mob:{lat:28,lng:-16,time:Date.now(),accuracy:5,active:true},anchor:{lat:28,lng:-16,radius:60}}),w=dom.window;assert.equal(w.eval('mob.active'),true);assert.equal(w.eval('anchor'),null);assert.ok(w.document.getElementById('anchorStatus').textContent.includes('vuelve a activar'));await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
test('depth query uses the numeric EMODnet mean layer; RGB colour bands never become depth',async()=>{const dom=setup(),w=dom.window;let queried='';w.fetch=async u=>{queried=String(u);return{text:async()=>"Depth = -344.3999938964844"}};assert.equal(await w.eval('wmsDepth(L.latLng(28,-16))'),-344.3999938964844);assert.ok(queried.includes('QUERY_LAYERS=emodnet:mean&'));w.fetch=async()=>({text:async()=> 'RED_BAND = 91.0\nGREEN_BAND = 162.0'});assert.equal(await w.eval('wmsDepth(L.latLng(28,-16))'),null);await new Promise(resolve=>setImmediate(resolve));dom.window.close()});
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
