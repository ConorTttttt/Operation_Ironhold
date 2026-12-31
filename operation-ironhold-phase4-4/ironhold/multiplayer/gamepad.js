/* Operation Ironhold: reading a controller.
 *
 * Works out what a controller is doing from what the browser reports, so the
 * game can treat it as more buttons. Personal to this PC, like the keys: the
 * other players only ever see actions.
 * Buttons are numbered as in the browser's "standard" layout: 0 to 3 are the
 * face buttons (bottom, right, left, top), 12 to 15 the d-pad.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdPad=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
  const BUTTONS=17,START=9,ACCEPT=0,BACK=1,UP=12,DOWN=13,LEFT=14,RIGHT=15;
  const isSony=id=>/054c|dualsense|dualshock|playstation/i.test(id);
  const isNintendo=id=>/057e|nintendo|joy-con/i.test(id);
  const XBOX=['A','B','X','Y','LB','RB','LT','RT','BACK','START','LEFT STICK IN','RIGHT STICK IN','D-PAD ↑','D-PAD ↓','D-PAD ←','D-PAD →','HOME'];
  const SONY=['✕','○','□','△','L1','R1','L2','R2','SHARE','OPTIONS'];
  const NINTENDO=['B','A','Y','X','L','R','ZL','ZR','−','+'];
  /** What is printed on a button of this controller. */
  const label=(button,id='')=>(isSony(id)?SONY:isNintendo(id)?NINTENDO:XBOX)[button]||XBOX[button]||'BUTTON '+button;

  /* Browsers that don't know a controller pass on what the system says. On Linux
     that is six stick and trigger axes and two for the d-pad, and the buttons in
     the order the driver lists them. */
  const LINUX_XBOX=[0,1,2,3,4,5,8,9,16,10,11],LINUX_SONY=[0,1,3,2,4,5,6,7,8,9,16,10,11];
  const num=v=>Number.isFinite(v)?v:0;
  /** The controller in the standard layout: {buttons: how far down each is, 0 to 1, and the sticks}.
   *  `woke` remembers which triggers have moved: until then they read 0, which would be half way. */
  function read(pad,woke={}){
    const raw=[...pad.buttons].map(b=>typeof b==='number'?b:Math.max(num(b.value),b.pressed&&!b.value?1:0));
    const axes=[...pad.axes].map(num),buttons=Array(BUTTONS).fill(0);
    if(pad.mapping!=='standard'&&axes.length>=8){
      const order=isSony(pad.id||'')?LINUX_SONY:LINUX_XBOX;
      raw.forEach((v,i)=>{if(order[i]!==undefined)buttons[order[i]]=v;});
      for(const [axis,button] of [[2,6],[5,7]]){
        if(axes[axis])woke[axis]=true;
        buttons[button]=woke[axis]?(axes[axis]+1)/2:0;
      }
      buttons[LEFT]=+(axes[6]<-.5);buttons[RIGHT]=+(axes[6]>.5);buttons[UP]=+(axes[7]<-.5);buttons[DOWN]=+(axes[7]>.5);
      return {buttons,left:[axes[0],axes[1]],right:[axes[3],axes[4]]};
    }
    for(let i=0;i<BUTTONS;i++)buttons[i]=raw[i]||0;
    return {buttons,left:[axes[0]||0,axes[1]||0],right:[axes[2]||0,axes[3]||0]};
  }
  /** Down past half way, and up again only below a third, so a trigger can't chatter. */
  const isDown=(value,was)=>value>(was?.35:.5);
  /** A stick's push without the slack in its middle: same direction, length 0 to 1, raised to `curve`. */
  function push([x,y],slack,curve=1){
    const n=Math.hypot(x,y);if(!(n>slack))return [0,0];
    const k=Math.pow(Math.min(1,(n-slack)/(.96-slack)),curve)/n;
    return [x*k,y*k];
  }
  /** How fast the stick turns with the view this close to a body: 1 is the usual speed, SLOWEST on it.
   *  A body is where its feet are and its height. Looking down -z is yaw 0. */
  const SLOWEST=.45,EDGE=.03,HALF_WIDTH=.4;
  function slowdown(eye,yaw,pitch,body){
    const x=body.x-eye.x,z=body.z-eye.z,far=Math.hypot(x,z);if(far<.5)return 1;
    const turn=Math.atan2(-x,-z)-yaw,aside=Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn)))-Math.atan(HALF_WIDTH/far);
    const low=Math.atan2(body.y-eye.y,far),high=Math.atan2(body.y+body.height-eye.y,far);
    const off=Math.max(0,aside,low-pitch,pitch-high);
    return off>=EDGE?1:SLOWEST+(1-SLOWEST)*off/EDGE;
  }
  /** Which way a stick or the d-pad points in a menu, or null. */
  function direction({buttons,left:[x,y]}){
    for(const b of [UP,DOWN,LEFT,RIGHT])if(buttons[b]>.5)return b;
    if(Math.max(Math.abs(x),Math.abs(y))<.6)return null;
    return Math.abs(x)>Math.abs(y)?(x<0?LEFT:RIGHT):(y<0?UP:DOWN);
  }
  /** The box to go to from box `from`, or -1. Boxes are {left,right,top,bottom}. */
  function nearest(from,boxes,dir){
    let best=-1,least=Infinity;
    const across=dir===LEFT||dir===RIGHT,[a,b,c,d]=across?['left','right','top','bottom']:['top','bottom','left','right'];
    const mid=r=>(r[a]+r[b])/2;
    boxes.forEach((r,i)=>{
      const ahead=dir===LEFT||dir===UP?from[a]-r[b]:r[a]-from[b];
      const past=dir===LEFT||dir===UP?mid(from)-mid(r):mid(r)-mid(from);
      if(past<=1||ahead<-Math.min(from[b]-from[a],r[b]-r[a])/2)return;
      const aside=Math.max(0,r[c]-from[d],from[c]-r[d]);
      if(across&&aside>0)return;                       // left and right stay in the row
      const cost=Math.max(0,ahead)+aside*2+Math.abs(r[c]-from[c])*.01;
      if(cost<least){least=cost;best=i;}
    });
    return best;
  }
  return {BUTTONS,START,ACCEPT,BACK,UP,DOWN,LEFT,RIGHT,label,read,isDown,push,slowdown,direction,nearest};
});
