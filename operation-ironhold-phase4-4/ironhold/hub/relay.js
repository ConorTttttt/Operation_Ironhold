/* A worker of the hub's page that holds the connections to the other players. Each is a port
 * from Game Hub. The game gets one port for all of them, and a new one whenever hosting moves
 * between its page and its background worker, so a connection never has to be taken back.
 *
 * To the game: [player, bytes], and what the hub says about a connection as {player, event, ...}.
 * From the game: [player, lane, bytes]. See network/hub-bridge.cjs.
 */
'use strict';
const RELIABLE=2,KEEP=64,links={};
let game=null;
function link(player,port){
  const l=links[player]={port,state:null,kept:[]};
  port.onmessage=({data})=>{
    if(Array.isArray(data)){
      if(game)game.postMessage([player,data[1]]);
      // The other game opened first. What must arrive waits for this one.
      else if(data[0]===RELIABLE&&l.kept.length<KEEP)l.kept.push(data[1]);
    }else if(data){
      if(data.event==='state')l.state=data.state;
      const event={...data,player};game?.postMessage(event);self.postMessage(event);
    }
  };
}
function attach(port){
  game?.close();game=port;if(!port)return;
  for(const [player,l] of Object.entries(links)){
    if(l.state)port.postMessage({player,event:'state',state:l.state});
    for(const bytes of l.kept.splice(0))port.postMessage([player,bytes]);
  }
  port.onmessage=({data:[to,lane,bytes]})=>links[to]?.port.postMessage([lane,bytes]);
}
self.onmessage=({data:m,ports})=>{
  if(m.type==='link')link(m.player,ports[0]);
  else if(m.type==='attach')attach(ports[0]||null);
};
