'use strict';
/* Preflight only: Rust driver remains the final MoQ wire-size authority.
 * Reserve 24 bytes for differences between Node and Rust zlib framing.
 */
const zlib=require('node:zlib');
const LATEST_MAX_BYTES=1024;
const PREFLIGHT_MAX_BYTES=1000;
function compressedSize(packet){
 const src=Buffer.from(JSON.stringify(packet),'utf8');
 if(src.byteLength>16384)throw Error('oversized snapshot envelope');
 return zlib.deflateSync(src,{level:1}).byteLength;
}
function snapshotFits(packet){return compressedSize(packet)<=PREFLIGHT_MAX_BYTES;}
/** The snapshot message, or one that fits with fewer shots. Those left out first have already been in
 *  the snapshots before this one. wrap(msg) is what will be sent. Null when nothing helps. */
function fitSnapshot(msg,wrap){
 for(let m=msg;;){
  const packet=wrap(m);if(snapshotFits(packet))return packet;
  const {shots,...rest}=m.snapshot;if(!shots?.length)return null;
  const fewer=shots.slice(Math.ceil(shots.length/3));m={...m,snapshot:fewer.length?{...rest,shots:fewer}:rest};
 }
}
module.exports={fitSnapshot,compressedSize,snapshotFits,LATEST_MAX_BYTES,PREFLIGHT_MAX_BYTES};
