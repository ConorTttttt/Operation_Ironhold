/* Every way to play, in one list. The start page, the lobby, the pairing, the match rules and
 * the game's screens all read it, so a mode is added here and in one file of its own.
 * How to add one: MODES.md.
 */
(function(root,factory){
  const node=typeof module==='object'&&module.exports;
  const api=factory(node?id=>require('./mode-'+id+'.js'):null);
  if(node)module.exports=api;
  if(typeof window!=='undefined')window.IronholdModes=api;
  else if(!node)root.IronholdModes=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(load){
  'use strict';
  /* id     what the picker and the lobby call it
   * sides  'pair' two players, 'teams' two teams of the same size, 'ffa' everyone alone, 'squad' all together against the computer
   * least  how many people it takes without bots
   * most   how many players it has room for: 4 when left out, and 8 at the very most
   * rules  whose rules the match is played by: a name in RULES of duo-core.js, or this mode's own (see below)
   * bots   false when bots can't take empty places in the lobby. Every mode can be played alone: see alone()
   * map    the one map it is played on, when it can't be just any
   * file   the mode's own rules are in mode-<file>.js, when that isn't its id
   * hidden not offered yet
   *
   * With `play`, the mode has its own rules in mode-<id>.js, and `rules` is its id:
   *   limit         points that win, for a side; null when points don't end it
   *   matchTicks    length, 60 to a second, and overtimeTicks when level at the end (the next point wins)
   *   respawnTicks  from death to the next life; 0 when the mode itself says when
   *   supply        'pvp' (a grenade and a medical kit for each life, the usual), 'coop' or 'none'
   *   drops         false when the dead leave no guns
   *   waves         true when soldiers come in waves, which survival.js decides
   *   quiet         true when everyone's guns are fitted with suppressors
   *   goal          the short line between the two scores
   *   hint          the line on the start screen */
  const play=o=>Object.freeze({limit:null,matchTicks:18000,overtimeTicks:0,respawnTicks:180,supply:'pvp',drops:true,goal:'',hint:'',...o});
  /* A mission of the campaign. What happens in it is in missions.js, and mode-mission.js runs them all. */
  const mission=(id,name,map,note,o)=>({id,name,group:'Campaign',sides:'squad',rules:id,file:'mission',least:1,bots:false,map,note,
    play:play({waves:true,matchTicks:864000,respawnTicks:0,...o})});
  const LIST=Object.freeze([
    {id:'pvp',name:'1v1',group:'Two players',sides:'pair',rules:'duel',least:2,bots:false,note:'First to 10 kills.'},
    {id:'teams',name:'2v2',group:'Team against team',sides:'teams',rules:'duel',least:4,note:'First team to 20 kills.'},
    {id:'hold',name:'Hold the point',group:'Team against team',sides:'teams',rules:'hold',least:4,
      note:'Stand in the marked circle to score, one point a second. It moves every minute. First team to 100.',
      play:play({limit:100,matchTicks:25200,overtimeTicks:3600,goal:'FIRST TO 100',hint:'STAND IN THE CIRCLE TO SCORE — FIRST TEAM TO 100 WINS'})},
    {id:'charge',name:'Plant the charge',group:'Team against team',sides:'teams',rules:'charge',least:4,most:8,
      note:'Up to 4v4. One team plants a bomb at A or B, the other stops them. One life each round, and the teams swap. First to 4 rounds.',
      play:play({limit:4,matchTicks:6000,respawnTicks:0,goal:'FIRST TO 4 ROUNDS',hint:'ONE LIFE EACH ROUND — FIRST TEAM TO WIN 4 ROUNDS'})},
    {id:'case',name:'Steal the case',group:'Team against team',sides:'teams',rules:'case',least:4,
      note:'Carry the briefcase back to your base. Whoever has it is slower and can only use a pistol. First team to bring it home 5 times.',
      play:play({limit:5,matchTicks:28800,overtimeTicks:3600,goal:'FIRST TO 5',hint:'BRING THE CASE TO YOUR BASE — FIRST TEAM TO 5 WINS'})},
    {id:'ffa',name:'Free-for-all',group:'Everyone for themselves',sides:'ffa',rules:'duel',least:3,note:'First to 10 kills.'},
    {id:'gungame',name:'Gun game',group:'Everyone for themselves',sides:'ffa',rules:'gungame',least:2,
      note:'Every kill brings the next of 12 guns, and the last one takes the knife. First to finish wins.'},
    {id:'hunted',name:'Hunted',group:'Everyone for themselves',sides:'ffa',rules:'hunted',least:3,
      note:'One player has double health, but everyone sees where they are. Kill them to take their place. First to 15 points.',
      play:play({limit:15,overtimeTicks:3600,goal:'FIRST TO 15',hint:'KILL THE HUNTED TO TAKE THEIR PLACE — FIRST TO 15 POINTS WINS'})},
    {id:'coop',name:'Co-op',group:'Together against the computer',sides:'pair',rules:'duel',least:2,bots:false,note:'Two of you against 10 soldiers.'},
    {id:'survival',name:'Survival',group:'Together against the computer',sides:'squad',rules:'survival',least:1,bots:false,
      note:'Waves of soldiers that keep getting harder. Take guns and ammo from the bodies. How many waves can you beat?',
      play:play({waves:true,matchTicks:864000,respawnTicks:0,supply:'coop',goal:'STAY ALIVE',hint:'BEAT AS MANY WAVES AS YOU CAN'})},
    mission('rescue','Rescue from Kessel valley','valley','Cross the valley past its snipers, crawl into the compound through a drain, free two hostages and fight your way out with them.',
      {quiet:true,goal:'FREE THE HOSTAGES',hint:'STAY UNSEEN UNTIL YOU HAVE THEM. THEN RUN'}),
    mission('raid','Raid the yard','yard','Blow up the radio truck, the guard post and the warehouse. Then hold the south gate until your truck is here.',
      {goal:'RAID THE YARD',hint:'THREE CHARGES, THEN HOLD THE SOUTH GATE'}),
    mission('stealth','Stealth at Railhead','night','Sneak through Railhead at night with silenced guns and a knife. Set three charges and get out before the guards raise the alarm.',
      {quiet:true,goal:'STAY UNSEEN',hint:'KEEP TO THE SHADOWS. WAIT UNTIL NO ONE IS LOOKING BEFORE YOU SHOOT'}),
    mission('papers','Steal the papers','depot','Sneak into the depot and take the papers that name the ship. Then blow up the plant room and fight your way to dock 3.',
      {quiet:true,goal:'FIND THE PAPERS',hint:'QUIET AT FIRST. THE PLANT ROOM WAKES EVERYONE'}),
    mission('quay','Sink the ship','harbour','Knock out the fuel tanks and the crane, blow up the ship, and hold the boathouse until your boat comes.',
      {goal:'SINK THE SHIP',hint:'FUEL AND CRANE FIRST, THEN THE SHIP, THEN THE BOATHOUSE'})
  ].map(Object.freeze));
  const BY_ID=Object.fromEntries(LIST.map(m=>[m.id,m])),PLAY=LIST.filter(m=>m.play);
  const has=id=>typeof id==='string'&&Object.hasOwn(BY_ID,id);
  /** The mode whose own rules these are, or null for plain kills. */
  const withRules=rules=>has(rules)&&BY_ID[rules].play?BY_ID[rules]:null;
  /** How many players a mode has room for. */
  const LIMIT=8,mostOf=m=>m.sides==='pair'?2:m.most||4;
  /** How one person plays a mode with nobody else: {bots, query}. `bots` is how many they meet, and `query`
   *  what goes in the page's address for it. Add `bot` for how good those are, and `room` for the map. Co-op for
   *  one is the soldier mission, which is not a match: its query is empty, and it takes `map` instead of `room`. */
  function alone(id){
    const m=has(id)?BY_ID[id]:null;if(!m)return null;
    if(m.id==='coop')return {bots:0,query:{}};
    const query={localmp:'host',transport:'bot',mode:m.sides==='squad'?'coop':'pvp',...(m.rules!=='duel'&&{rules:m.rules})};
    if(m.sides==='pair')return {bots:1,query};
    if(m.sides==='squad')return {bots:0,query:{...query,players:1,you:'p1',order:'p1'}};
    const n=mostOf(m);
    return {bots:n-1,query:{...query,players:n,you:'p1',order:'p1',bots:'2345678'.slice(0,n-1),...(m.sides==='teams'&&{teams:'0'.repeat(n/2)+'1'.repeat(n/2)})}};
  }
  /** Every name a match's rules can have. */
  const RULE_NAMES=Object.freeze(['duel','gungame',...PLAY.map(m=>m.id)]);

  /* ---- each mode's own file ---- */
  const made={};
  /** Called by mode-<id>.js in a browser. */
  const define=(id,logic)=>{made[id]=Object.freeze(logic);};
  /** What mode-<id>.js says, or null for a mode without one. */
  function logic(rules){
    if(!withRules(rules))return null;
    if(!made[rules]&&load){const own=load(BY_ID[rules].file||rules);if(!made[rules])define(rules,own);}
    if(!made[rules])throw Error(`mode-${rules}.js is not loaded`);
    return made[rules];
  }

  /* ---- the score, worked out alike from the match itself and from a snapshot of it ---- */
  /** A side's points. view: {rules, ids, teams, score, play}. */
  function points(view,id){
    const own=logic(view.rules);
    if(own?.points)return view.play?own.points(view.play,id,view):0;
    return view.teams?view.ids.reduce((n,o)=>n+(view.teams[o]===view.teams[id]?view.score[o]||0:0),0):view.score[id]||0;
  }
  /* ---- small things several modes need ---- */
  /** Is this player in the circle? Upstairs of it doesn't count. */
  const inside=(p,at,r)=>Math.hypot(p.x-at.x,p.z-at.z)<=r&&Math.abs(p.y-(at.y||0))<1.6;
  const flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  /** How far it is to walk from one of core.zones to a place. */
  const walk=(zone,p)=>{const d=zone.to?.(p);return Number.isFinite(d)?d:flat(zone,p);};
  /** The n places closest to one. */
  const nearest=(list,at,n)=>[...list].sort((a,b)=>flat(a,at)-flat(b,at)).slice(0,n);
  const cm=v=>Math.round(v*100)/100||0;
  return Object.freeze({inside,flat,walk,nearest,cm,LIST,RULE_NAMES,LIMIT,mostOf,alone,get:id=>has(id)?BY_ID[id]:null,has,withRules,define,logic,points});
});
