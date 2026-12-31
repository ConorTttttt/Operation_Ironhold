/* Three or four players in tabs of one browser, for trying a match without the
 * network. Says who each message is to and from, like the real connection does,
 * but takes each tab's word for it. */
(function(root){'use strict';
  function connect({room,me}){
    const bus=new BroadcastChannel('ironhold-group-'+room);
    const result={onmessage:null,postMessage(data,to='p1'){bus.postMessage({data,from:me,to});},close(){bus.close();}};
    bus.onmessage=({data:m})=>{if(m?.to===me)result.onmessage?.({data:m.data,from:m.from});};
    return result;
  }
  root.IronholdGroupTabs={connect};
})(typeof window==='undefined'?globalThis:window);
