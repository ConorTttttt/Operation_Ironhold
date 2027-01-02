/* Choosing a loadout on the app's first page, in the lobby: a row of what you carry, and a screen
 * to change each piece. What is chosen is kept where the game's own armoury keeps it, so both
 * always show the same, and the match starts with it. See launcher/page.html for the styles.
 */
(function(root,factory){
  const node=typeof module==='object'&&module.exports;
  const api=factory(node?require('./arsenal.js'):root.IronholdArsenal,node?require('./gun-skins.js'):root.IronholdSkins,node?require('./items.js'):root.IronholdItems,node?require('./achievements.js'):root.IronholdAchievements);
  if(node)module.exports=api;
  if(typeof window!=='undefined')window.IronholdLoadout=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Arsenal,Skins,Items,Achievements){
  'use strict';
  /* The names index.html keeps them under. */
  const KEYS=Object.freeze({guns:'ironhold.guns.v1',kit:'ironhold.attachments.v1',skins:'ironhold.skins.v1',gear:'ironhold.gear.v1'});
  const KINDS=['Rifle or SMG','Shotgun','Pistol','Sniper'];
  /** What this computer's player carries. Anything missing or not allowed counts as the standard. */
  class Loadout{
    constructor(store){this.store=store;this.load();}
    load(){
      const read=k=>{try{return JSON.parse(this.store.getItem(KEYS[k]));}catch{return null;}},guns=read('guns'),gear=read('gear'),list=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:{};
      this.guns=Arsenal.validPick(guns)?guns:[...Arsenal.DEFAULT];this.gear=Items.validGear(gear)?gear:0;this.kit=list(read('kit'));this.skins=list(read('skins'));
    }
    save(k){try{this.store.setItem(KEYS[k],JSON.stringify(this[k]));}catch{}}
    fit(n){const code=this.kit[Arsenal.IDS[n]];return Arsenal.validFit(n,code)?code:0;}
    skin(n){return Math.max(0,Skins.SKINS.findIndex(s=>s.id===this.skins[Arsenal.IDS[n]]));}
    chooseGun(n){const slot=Arsenal.slotOf(n);this.guns=this.guns.map((own,i)=>i===slot?n:own);this.save('guns');}
    chooseGear(g){if(Items.validGear(g)){this.gear=g;this.save('gear');}}
    chooseSkin(n,skin){this.skins[Arsenal.IDS[n]]=Skins.SKINS[skin].id;this.save('skins');}
    /** What would be fitted after a click on one attachment: it goes on, in place of the one in its spot, or comes off. */
    after(n,bit){
      const all=Arsenal.attachmentsFor(n),a=all.find(a=>a.bit===bit),code=this.fit(n);if(!a)return code;
      const spot=all.filter(x=>x.spot===a.spot).reduce((s,x)=>s+x.bit,0);return code&~spot|(code&bit?0:bit);
    }
    /** False when the gun already has as many as it can carry. */
    canFit(n,bit){return Arsenal.validFit(n,this.after(n,bit));}
    toggle(n,bit){if(this.canFit(n,bit)){this.kit[Arsenal.IDS[n]]=this.after(n,bit);this.save('kit');}}
  }

  /** row: where the pieces are shown. screen: where one is changed, hidden until then. */
  function mount({row,screen,store}){
    const mine=new Loadout(store);let open=null;
    const make=(tag,props={},...children)=>{const e=Object.assign(document.createElement(tag),props);e.append(...children);return e;};
    const gun=n=>Arsenal.LABELS[n],picture=n=>make('img',{src:`/assets/weapons/pictures/${Arsenal.IDS[n]}.png`,alt:''});
    const extras=n=>[...Arsenal.fittedTo(n,mine.fit(n)).map(a=>a.name),...(mine.skin(n)?[Skins.SKINS[mine.skin(n)].name]:[])];
    const tiles=[...KINDS,'Grenade'].map((kind,slot)=>{const b=make('button',{type:'button',onclick:()=>show(slot)});b.dataset.slot=slot;return b;});
    row.append(...tiles);
    function drawRow(){
      for(const [slot,b] of tiles.entries()){
        b.setAttribute('aria-expanded',String(open===slot));
        if(slot===KINDS.length){b.replaceChildren(make('b',{textContent:Items.GEAR[mine.gear].name.replace(' GRENADE','')}),make('i',{textContent:'Grenade'}));b.setAttribute('aria-label','Change grenade: '+Items.GEAR[mine.gear].name);continue;}
        const n=mine.guns[slot],more=extras(n);
        b.replaceChildren(picture(n),make('b',{textContent:gun(n).name}),make('i',{textContent:more.length?'+ '+more.length:''}));b.setAttribute('aria-label',`Change ${KINDS[slot].toLowerCase()}: ${[gun(n).name,...more].join(', ')}`);
      }
    }
    const card=(cls,on,click,...children)=>{const b=make('button',{type:'button',className:cls,onclick:()=>{const key=b.dataset.key;click();draw();[...screen.querySelectorAll('[data-key]')].find(x=>x.dataset.key===key)?.focus();}},...children);
      b.setAttribute('aria-pressed',String(on));return b;};
    const keyed=(key,b)=>{b.dataset.key=key;return b;};
    const group=(name,cls,cards)=>{const g=make('div',{className:cls},...cards);g.setAttribute('role','group');g.setAttribute('aria-label',name);return [make('h3',{textContent:name}),g];};
    function parts(){
      if(open===KINDS.length)return group('Grenade','cards',Items.GEAR.map((g,i)=>keyed('gear'+i,card('piece',mine.gear===i,()=>mine.chooseGear(i),make('strong',{textContent:g.name}),make('small',{textContent:g.blurb})))));
      const n=mine.guns[open],all=Arsenal.attachmentsFor(n),on=Arsenal.fittedTo(n,mine.fit(n)).length;
      return [...group(KINDS[open],'cards',Arsenal.IDS.map((_,i)=>i).filter(i=>Arsenal.slotOf(i)===open).map(i=>keyed('gun'+i,card('piece',i===n,()=>mine.chooseGun(i),picture(i),make('strong',{textContent:gun(i).name}),make('small',{textContent:gun(i).blurb}))))),
        ...group(`Attachments: ${on} of ${Arsenal.LIMIT}`,'cards small',all.map(a=>{
          const fitted=!!(mine.fit(n)&a.bit),can=mine.canFit(n,a.bit),rounds=a.id==='mag'&&Arsenal.changes(n,a.bit,{magSize:0}).magSize;
          const b=card('piece',fitted,()=>mine.toggle(n,a.bit),make('strong',{textContent:a.name}),make('small',{className:'good',textContent:rounds?rounds+' rounds':a.up}),make('small',{className:'bad',textContent:a.down}));
          if(!can){b.setAttribute('aria-disabled','true');b.title='Take one off first';}
          return keyed('bit'+a.bit,b);})),
        // Once skins have to be earned, only the game itself knows which ones are open.
        ...(Achievements.DECIDED?[]:group('Skin','cards small',Skins.SKINS.map((s,i)=>{const b=card('piece skin',mine.skin(n)===i,()=>mine.chooseSkin(n,i),make('u'),make('strong',{textContent:s.name}));
          b.title=s.blurb;if(s.colors)b.firstChild.style.background=`linear-gradient(90deg,${s.colors.map((c,i,a)=>`${c} ${i*100/a.length}% ${(i+1)*100/a.length}%`).join()})`;return keyed('skin'+i,b);})))];
    }
    const title=make('h2',{textContent:'Your loadout'}),body=make('div',{className:'body'}),done=make('button',{type:'button',textContent:'Done',onclick:()=>close(true)});
    screen.append(make('div',{className:'top'},title,done),body);
    function draw(){const at=body.scrollTop;body.replaceChildren(...parts());body.scrollTop=at;drawRow();}
    function show(slot){
      if(open===slot){close(true);return;}
      open=slot;screen.hidden=false;draw();body.scrollTop=0;body.querySelector('[aria-pressed=true]')?.focus();
    }
    function close(back){if(open===null)return;const tile=tiles[open];open=null;screen.hidden=true;drawRow();if(back)tile.focus();}
    screen.addEventListener('keydown',e=>{if(e.key==='Escape')close(true);});
    drawRow();
    return {close};
  }
  return Object.freeze({KEYS,Loadout,mount});
});
