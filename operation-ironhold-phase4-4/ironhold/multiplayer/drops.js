/* Guns on the ground. Someone who dies in a match leaves the gun in their hands where
 * they fell, with its attachments, skin and rounds, and ammunition that anyone who walks
 * over it picks up. Taking the gun puts it on its own key and leaves the old one there.
 *
 * The host keeps the list (see duo-core.js) and sends it as it is, so everyone sees the
 * same guns and only one player can get each. A player asks for one by its `id`.
 * Nothing is dropped in gun game, where the ladder decides what everyone carries.
 */
(function(root,factory){
  const api=factory(typeof module==='object'&&module.exports?require('./arsenal.js'):root.IronholdArsenal);
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdDrops=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Arsenal){
  'use strict';
  /* ticks: how long one lies there. take and walk: from how near, in metres, a gun can be taken and
   * ammunition is picked up. mags: how many magazines that is, for each of the four guns.
   * walk reaches along the whole body, which is almost two metres long.
   * aside: how far to the right of where they stood it lands, or the body would lie on it. */
  const DROP=Object.freeze({ticks:1200,take:1.7,walk:1.7,rise:1.2,mags:2,most:8,aside:.55});
  const NONE=Object.freeze([0,0,0,0]),cm=v=>Math.round(v*100)/100||0;
  const gunsOf=p=>p.guns||Arsenal.DEFAULT,kitOf=p=>p.kit||NONE,skinsOf=p=>p.skins||NONE;
  const away=(p,d)=>Math.abs(p.y-d.y)>DROP.rise?Infinity:Math.hypot(p.x-d.x,p.z-d.z);
  /** The gun on this player's key `slot`, as it would lie on the ground. */
  const gunAt=(p,slot)=>({gun:gunsOf(p)[slot],kit:kitOf(p)[slot],skin:skinsOf(p)[slot],mag:p.inventory[slot].mag,reserve:p.inventory[slot].reserve});
  /** Nothing to gain: they carry the very same gun. */
  function same(p,d){const has=gunAt(p,Arsenal.slotOf(d.gun));return has.gun===d.gun&&has.kit===d.kit&&has.skin===d.skin;}
  /** The gun this player would take from where they stand: the nearest that isn't like their own, or null. */
  function offer(p,list,reach=DROP.take){
    let best=null,least=reach;
    for(const d of list||[]){const far=away(p,d);if(far<=least&&!same(p,d)){least=far;best=d;}}
    return best;
  }
  const set=(p,key,list,plain)=>{if(list.every((n,i)=>n===plain[i]))delete p[key];else p[key]=[...list];};
  /** What a player carries on the four keys. Lists that say nothing special are left out, as everywhere. */
  function carry(p,{guns,kit,skins}){set(p,'guns',guns,Arsenal.DEFAULT);set(p,'kit',kit,NONE);set(p,'skins',skins,NONE);}
  /** Puts the gun on its key and in hand, and returns the one it replaces. `own` keeps what the player
   *  chose, which the next life starts with again. */
  function swap(p,d){
    const slot=Arsenal.slotOf(d.gun),old=gunAt(p,slot),now={guns:[...gunsOf(p)],kit:[...kitOf(p)],skins:[...skinsOf(p)]};
    const own=p.own||{guns:[...now.guns],kit:[...now.kit],skins:[...now.skins]};
    now.guns[slot]=d.gun;now.kit[slot]=d.kit;now.skins[slot]=d.skin;carry(p,now);
    if(['guns','kit','skins'].every(k=>own[k].every((n,i)=>n===now[k][i])))delete p.own;else p.own=own;
    p.inventory[slot]={mag:d.mag,reserve:d.reserve};p.weapon=slot;p.mag=d.mag;p.reserve=d.reserve;
    return old;
  }
  /** Back to the guns the player chose. */
  function restore(p){if(p.own){carry(p,p.own);delete p.own;}}
  /** A number of magazines for each gun, up to what a life starts with. False if there was no room for any. */
  function addAmmo(p,gunOf,mags=DROP.mags){
    let any=false;
    p.inventory.forEach((slot,i)=>{const w=gunOf(p,i),n=Math.min(w.reserve-slot.reserve,mags*w.magSize);if(n>0){slot.reserve+=n;any=true;}});
    if(any)p.reserve=p.inventory[p.weapon].reserve;
    return any;
  }
  const four=(list,ok)=>Array.isArray(list)&&list.length===Arsenal.SLOTS&&list.every(ok);
  const count=v=>Number.isSafeInteger(v)&&v>=0;
  /** Checks on what arrives over the network; see game-wire.cjs. */
  const validDrop=(d,validSkin)=>!!d&&typeof d==='object'&&count(d.id)&&d.id>0&&Number.isInteger(d.gun)&&d.gun>=0&&d.gun<Arsenal.IDS.length&&
    Arsenal.validFit(d.gun,d.kit)&&validSkin(d.skin)&&count(d.mag)&&d.mag<1000&&count(d.reserve)&&d.reserve<10000&&typeof d.ammo==='boolean'&&count(d.until)&&
    ['x','y','z'].every(k=>Number.isFinite(d[k])&&Math.abs(d[k])<=1000);
  const validOwn=(o,validSkins)=>!!o&&typeof o==='object'&&four(o.guns,count)&&Arsenal.validPick(o.guns)&&Arsenal.validKit(o.kit,o.guns)&&validSkins(o.skins);
  return Object.freeze({DROP,cm,away,gunAt,same,offer,swap,restore,addAmmo,validDrop,validOwn});
});
