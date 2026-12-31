/* Operation Ironhold: which keys and mouse buttons do what, chosen by the player.
 *
 * Personal to this PC: the choice is saved in the browser and never sent. The
 * other players only ever see actions (forward, jump, reload), not keys.
 * A key is named by where it is on the keyboard (KeyboardEvent.code), so WASD
 * stays in the same place on every layout. Mouse buttons are Mouse0 to Mouse4,
 * and the wheel is WheelUp and WheelDown.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdKeys=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){'use strict';
  const STORE='ironhold.keys.v1',SLOTS=2;
  /* hold: works for as long as it is down, so the wheel can't do it. */
  const ACTIONS=Object.freeze([
    {id:'forward',name:'FORWARD',base:['KeyW'],hold:true},
    {id:'back',name:'BACK',base:['KeyS'],hold:true},
    {id:'left',name:'LEFT',base:['KeyA'],hold:true},
    {id:'right',name:'RIGHT',base:['KeyD'],hold:true},
    {id:'jump',name:'JUMP / CLIMB',base:['Space']},
    {id:'sprint',name:'SPRINT / HOLD BREATH',base:['ShiftLeft'],hold:true},
    {id:'crouch',name:'CROUCH',base:['ControlLeft','KeyC'],hold:true},
    {id:'fire',name:'FIRE',base:['Mouse0']},
    {id:'aim',name:'AIM',base:['Mouse2']},
    {id:'reload',name:'RELOAD',base:['KeyR']},
    {id:'mode',name:'FIRE MODE',base:['KeyV']},
    {id:'gun1',name:'RIFLE',base:['Digit1']},
    {id:'gun2',name:'SHOTGUN',base:['Digit2']},
    {id:'gun3',name:'PISTOL',base:['Digit3']},
    {id:'gun4',name:'SNIPER',base:['Digit4']},
    {id:'next',name:'NEXT WEAPON',base:['WheelDown']},
    {id:'previous',name:'PREVIOUS WEAPON',base:['WheelUp']}
  ].map(Object.freeze));
  const BY_ID=Object.fromEntries(ACTIONS.map(a=>[a.id,a]));
  /* Esc always frees the mouse, and the rest belong to the browser, the system or the game. */
  const RESERVED=/^(Escape|F5|F8|F11|F12|Meta.*|OS.*|Unidentified|)$/;
  const isWheel=code=>code.startsWith('Wheel');
  /** Either Shift, Ctrl or Alt will do, as in the original controls. */
  const same=code=>code.replace(/^(Shift|Control|Alt)Right$/,'$1Left');
  const codeOf=e=>same(e.code||'');
  /** Why this key can't be used for this action, or '' if it can. */
  function refuse(id,code){
    if(typeof code!=='string'||RESERVED.test(code))return "THAT KEY CAN'T BE USED";
    if(BY_ID[id].hold&&isWheel(code))return `${BY_ID[id].name} HAS TO BE HELD, SO IT CAN'T GO ON THE WHEEL`;
    return '';
  }

  const NAMES={ShiftLeft:'SHIFT',ControlLeft:'CTRL',AltLeft:'ALT',ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→',
    Mouse0:'LEFT CLICK',Mouse1:'MIDDLE CLICK',Mouse2:'RIGHT CLICK',Mouse3:'MOUSE 4',Mouse4:'MOUSE 5',
    Backquote:'`',Minus:'-',Equal:'=',BracketLeft:'[',BracketRight:']',Backslash:'\\',Semicolon:';',Quote:"'",
    Comma:',',Period:'.',Slash:'/',IntlBackslash:'<'};
  /** Keys whose letter depends on the keyboard's language. Number keys keep their number. */
  const byLayout=code=>/^Key[A-Z]$/.test(code)||(code in NAMES&&NAMES[code].length===1&&!code.startsWith('Arrow'));

  class KeyBinds{
    constructor(storage){this.storage=storage;this.printed={};this.reset(false);this.load();}
    /** The keys of an action: SLOTS places, empty ones null. */
    slots(id){return this.binds[id];}
    actionOf(code){return this.byCode[code]||null;}
    index(){
      this.byCode=Object.create(null);
      for(const {id} of ACTIONS)for(const code of this.binds[id])if(code)this.byCode[code]=id;
    }
    /** Give a key to an action. A key does one thing, so it leaves the action it was on.
     *  Returns {error} or {took: that action's id, or null}. */
    assign(id,slot,code){
      const error=refuse(id,code);if(error)return {error};
      const from=this.actionOf(code);
      if(from)this.binds[from]=this.binds[from].map(c=>c===code?null:c);
      this.binds[id][slot]=code;this.index();this.save();
      return {took:from===id?null:from};
    }
    clear(id,slot){this.binds[id][slot]=null;this.index();this.save();}
    reset(save=true){
      this.binds={};for(const a of ACTIONS)this.binds[a.id]=Array.from({length:SLOTS},(_,i)=>a.base[i]||null);
      this.index();if(save)this.save();
    }
    save(){try{this.storage.setItem(STORE,JSON.stringify({binds:this.binds,printed:this.printed}));}catch(_){} }
    load(){
      let saved=null;try{saved=JSON.parse(this.storage.getItem(STORE));}catch(_){}
      if(!saved||typeof saved.binds!=='object'||!saved.binds)return;
      const used=new Set(),usable=(id,code)=>code&&!refuse(id,code)&&!used.has(code)&&!!used.add(code);
      const chosen=ACTIONS.filter(a=>Array.isArray(saved.binds[a.id]));
      for(const {id} of chosen)
        this.binds[id]=Array.from({length:SLOTS},(_,i)=>usable(id,saved.binds[id][i])?saved.binds[id][i]:null);
      // An action newer than the saved choice gets its usual keys, unless they were given away.
      for(const a of ACTIONS)if(!chosen.includes(a))this.binds[a.id]=this.binds[a.id].map(c=>usable(a.id,c)?c:null);
      for(const code in saved.printed||{})this.learn(code,saved.printed[code]);
      this.index();
    }
    /** What this keyboard prints on a key, where the browser says. */
    learn(code,text){if(byLayout(code)&&typeof text==='string'&&[...text].length===1&&text.trim())this.printed[code]=text.toUpperCase();}
    label(code){
      if(!code)return '';
      return this.printed[code]||NAMES[code]||code.replace(/^(Key|Digit)/,'').replace(/^Numpad/,'Num')
        .replace(/([a-z])([A-Z0-9])/g,'$1 $2').toUpperCase();
    }
    /** The first key of an action, for prompts. '' if it has none. */
    name(id){return this.label(this.binds[id].find(Boolean));}
  }
  return {ACTIONS,BY_ID,SLOTS,STORE,codeOf,refuse,isWheel,create:storage=>new KeyBinds(storage)};
});
