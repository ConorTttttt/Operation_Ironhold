'use strict';
/** Compact snapshots and inputs for the sidecar. The browser and the native driver
 * are unaffected: the sidecar packs a validated message into
 * {type,room,mode,role,b:"base64"} before handing it to the driver, and the other
 * sidecar unpacks it before validating it. A message that can't be packed exactly
 * goes as plain JSON. See multiplayer/compact-codec.js for the bytes.
 */
const codec=require('../multiplayer/compact-codec.js');
/** The packed message, or the same message when it can't be packed exactly. */
function pack(msg){
 const bytes=codec.pack(msg);
 return bytes?{...codec.headOf(msg),b:Buffer.from(bytes).toString('base64')}:msg;
}
/** The original message, or null when the packed form is damaged. */
function unpack(m){
 if(!m||typeof m!=='object'||typeof m.b!=='string'||!codec.packable(m.type))return m;
 return codec.unpack(Buffer.from(m.b,'base64'),m);
}
module.exports={pack,unpack};
