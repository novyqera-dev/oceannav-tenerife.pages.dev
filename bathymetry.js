(function(root,factory){
  if(typeof module==='object'&&module.exports) module.exports=factory();
  else root.OceanDepth=factory();
})(typeof globalThis==='object'?globalThis:this,function(){
  'use strict';
  const MAGIC=0x3242444f, HEADER=48, NO_DATA=-2147483648, OFFSET=1200000;
  const STEP=1/960, SOURCE='EMODnet DTM 2024 · LAT';
  const SCOPE=Object.freeze({west:-17.3,south:27.65,east:-15.85,north:28.85});
  function decode(buffer){
    const d=new DataView(buffer);
    if(d.byteLength<HEADER||d.getUint32(0,true)!==MAGIC)throw Error('Malla no reconocida');
    const nx=d.getUint32(4,true),ny=d.getUint32(8,true),west=d.getFloat64(16,true),south=d.getFloat64(24,true),dx=d.getFloat64(32,true),dy=d.getFloat64(40,true);
    if(nx<5||ny<5||nx>2000||ny>2000||d.byteLength!==HEADER+4*nx*ny||
      !Number.isFinite(west)||!Number.isFinite(south)||Math.abs(dx-STEP)>1e-8||Math.abs(dy-STEP)>1e-8||
      !Number.isFinite(dx)||!Number.isFinite(dy)||west<SCOPE.west-.01||south<SCOPE.south-.01||
      west+(nx-1)*dx>SCOPE.east+.01||south+(ny-1)*dy>SCOPE.north+.01) throw Error('Malla inválida');
    return Object.freeze({nx,ny,west,south,dx,dy,value(x,y){return d.getInt32(HEADER+4*(y*nx+x),true)}});
  }
  function estimate(g,ll){
    if(!ll||!Number.isFinite(ll.lat)||!Number.isFinite(ll.lng))return {state:'out'};
    const x=Math.floor((ll.lng-g.west)/g.dx+.5),y=Math.floor((ll.lat-g.south)/g.dy+.5);
    if(x<0||y<0||x>=g.nx||y>=g.ny)return {state:'out'};
    let z=g.value(x,y);
    if(z===NO_DATA||!Number.isInteger(z))return {state:'unknown'};
    const interpolated=z< -OFFSET;
    if(interpolated)z+=OFFSET;
    if(z< -900000||z>400000)return {state:'unknown'};
    if(z>=0)return {state:'land'};
    return {state:'ok',meters:-z/100,interpolated};
  }
  function eligiblePosition(pos,now=Date.now()){
    return !!pos&&Number.isFinite(pos.time)&&now-pos.time>=-1000&&now-pos.time<=12000&&
      Number.isFinite(pos.accuracy)&&pos.accuracy>=0&&pos.accuracy<=30&&Number.isFinite(pos.lat)&&Number.isFinite(pos.lng);
  }
  const msg={idle:'Toca el mapa o mueve el cursor',loading:'Cargando…',unavailable:'Batimetría no disponible',gps:'GPS sin posición fiable',out:'Sin cobertura',unknown:'Sin dato',land:'Tierra'};
  const precision=new Intl.NumberFormat('es-ES',{maximumFractionDigits:2});
  function format(result){
    if(result.state==='ok')return precision.format(result.meters)+' m';
    return msg[result.state]||msg.unavailable;
  }
  return {decode,estimate,eligiblePosition,format,SOURCE,SCOPE,NO_DATA,STEP};
});
