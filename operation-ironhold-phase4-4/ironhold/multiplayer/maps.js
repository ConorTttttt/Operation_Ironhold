/* The maps, and which one a match is on. This list is all the launcher needs; what a map
 * looks like and is built from is in assets/maps/<id>.js. See assets/maps/README.md.
 *
 * A match's map is the first word of its room name ("depot-1f2e3d4c"), which every player
 * already shares and the pairing already signs. Any other first word means the yard. On
 * your own, ?map=depot picks it. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdMaps=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  /* about and views are for the start page: a sentence, and what each of its pictures shows. The pictures are
   *   assets/maps/pictures/<id>-1.jpg and so on, with -plan.jpg from above; tools/map-pictures.cjs takes them. */
  /* light: bounced light worked out beforehand (tools/art/light), and the grid it was made for:
   *   from and step in metres, cells across x, y and z, ground in dots. always: on every graphics
   *   level, for a map that would be wrong without it; otherwise only on High and Ultra.
   *   top: the brightest value its file can hold; open: how bright open shade is there. */
  const LIST=Object.freeze([
    {id:'yard',name:'Container yard',note:'Outdoors, daylight',
      about:'Open ground between rows of stacked containers, with a raised warehouse along one side.',views:['The yard','Between the containers','The warehouse'],
      light:{file:'yard.bin',from:[-33,0,-33],cells:[177,27,177],step:.375,ground:[792,792],top:1.6,open:.62}},
    {id:'depot',name:'Freight depot',note:'Indoors',
      about:'One big building: tall racks, a sorting hall with an upper floor, a cold store and the loading docks.',views:['Sorting hall','Loading docks','Cold store'],
      light:{file:'depot.bin',from:[-24,0,-30],cells:[161,24,201],step:.3,ground:[576,720],top:1.6,open:.62,always:true,floor:.42}},
    {id:'night',name:'Railhead',note:'Freight station at night',
      about:'Goods wagons on the tracks, platforms on both sides and a footbridge over the top.',views:['The tracks','Goods platform','Beside the wagons'],
      light:{file:'night.bin',always:true,from:[-33,0,-33],cells:[177,27,177],step:.375,ground:[792,792],top:3.2,open:.14,floor:.5,bounce:1.5,sky:[.100,.122,.168]}},
    {id:'harbour',name:'Ironhold Quay',note:'Large harbour, daylight',
      about:'The one large map: a ship you can board, a quay crane, container lanes, a customs house, a cargo shed and fuel tanks.',views:['The quay','Aboard the ship','Cargo shed'],
      light:{file:'harbour.bin',from:[-48,0,-48],cells:[193,23,193],step:.5,ground:[1152,1152],top:1.6,open:.62}},
    /* mission: made for one mission, so it isn't offered for anything else */
    {id:'valley',name:'Kessel valley',note:'A long way through, before dawn',mission:true,
      about:'A winding valley with a walled compound across it. You go through it from one end to the other.',views:['The fields','Inside the compound','The way out'],
      light:{file:'valley.bin',always:true,from:[-32,0,-77],cells:[129,19,309],step:.5,ground:[768,1848],top:3.2,open:.14,floor:.82,bounce:1.5,sky:[.115,.140,.190]}},
  ]);
  const has=id=>LIST.some(m=>m.id===id);

  /* The yard's own settings, and what any other map gets for those it leaves out. */
  const YARD={
    /* how far the map reaches from its middle, each way, in metres */
    half:30,
    /* ~31° elevation. Low enough that a 2.85m container throws a 4.7m shadow, which
       is what gives the yard its shape, and high enough that the warehouse doesn't
       drop a single black wedge across half the play area. */
    sun:{dir:[-.62,.47,.46],color:0xffdcae,strength:2.35},
    hemi:{sky:0xa6bacd,ground:0x6f6450,strength:.74},
    bounce:{color:0xb0916a,strength:.36},         // light from the ground, so that shadowed faces aren't black
    fill:{color:0x8fa8c4,strength:.28},           // from the open sky opposite the sun
    sky:{zenith:'#2f4055',high:'#5c6d7c',mid:'#8b9196',low:'#a8a79f',haze:'#b0a99c',ground:'#8a8378',cloudDark:'#71757c',cloudLight:'#c6c1b6',
      night:0},                                   // 1 puts out the sun's glow for a moon and stars, and lights windows far off
    /* lamps that never change, for tools/art/light to work out: {at:[x,y,z], color:[r,g,b], strength, radius,
       dir:[x,y,z], cone}. strength: the light on a white surface facing it from 1 m. radius: how soft its shadows
       are. dir is down and cone, in degrees from there, 90 unless given; cone 180 shines all round. */
    lamps:[],
    fog:{color:0xa39b8d,density:.0074},
    exposure:1.16,
    /* ready-made parts of the yard another map may want: the painted ground with its water,
       the fence all round, and the far buildings */
    slab:true,fence:true,district:true,skyline:true,    // skyline: the works on the horizon
    /* which of assets/textures/high may be used here; null means all */
    surfaces:null,
    /* [x, y, z, quarter turns (doors face +z at 0), 0 red, 1 green, 2 blue] */
    containers:null,
    /* models standing in for boxes of the same name: [name, x, z, turn] */
    props:[['truck',.5,-1.5,.42],['forklift',17.6,1.2,-.5],['skip',-11.8,17.6,.16]],
    /* the two sites of Plant the charge, [x, z] of A and B on the half metre, where no crates can land; null works
       them out from the floor, which on a map that differs from room to room moves them about */
    chargeSites:[[-24,2],[0,-16]],                // in the warehouse, and behind the container north of the truck
    /* the places to fight over in Hold the point, [x, z], each with cover beside it that no bullet goes through. Crates
       that land on one move it up to 1.5 m, or leave it out. null works them out from the floor, as for the sites */
    holdZones:[[2.5,1],[-25,-25],[-22.5,25],[24.5,-22.5],[19,25],[-23.5,0],[-.5,-22],[-1.5,21.5]],
    /* shafts of sun: [x, z, width, length] of where they meet the ground */
    shafts:[[8.6,-14.2,5.2,11],[8.6,4.8,5.2,11],[16,-4.6,4.2,10],[-13.6,10.6,6,12],[.6,-6,6.6,12],[22.4,12,5,10],[-19,-8,5.6,11],[4,20,5.4,11]],
    /* where water stands on the ground, [x0, z0, x1, z1]; null is the yard's (assets/light/mirror.js) */
    puddles:null,
    dust:1,                                       // how brightly dust in the air shows against the sun
    /* the ten soldiers' rounds in single player and co-op; `upper` lists those on the upper floor */
    routes:[
      [[16,-22],[16,-6],[16,6],[16,20],[16,4]],                 // corridor north/south
      [[-22,-10],[-18,0],[-22,3],[-26,-6]],                     // second floor (upper)
      [[-4,7],[6,-4],[2.5,-10],[-5,-1]],                          // centre / vehicle
      [[16,20],[8,22],[2,16],[8.5,6]],                          // south-east
      [[-14,-22],[-4,-25],[4,-20],[-6,-16]],                    // north strip
      [[24,-8],[24,-18],[18,-22],[20,-10]],                     // guard shack
      [[-20,-6],[-24,2],[-18,4],[-16,-4]],                      // second floor (upper) 2
      [[-6,20],[2,24],[-10,26],[-16,20]],                       // south open
      [[-14,10],[-6,12],[-10,4],[-16,2]],                       // west yard
      [[8,-14],[2,-6],[10,2],[14,-10]]                          // roamer
    ],
    upper:[1,6],deck:4.42,
    /* ---- for a map one travels through ---- */
    across:null,                                  // how far it reaches from its middle from west to east, when that is less than half
    see:null,                                     // metres after which nothing is drawn; the fog has to hide it by then
    minimap:null,                                 // metres the small map shows each way; null shows nearly all of it
    crawls:[],                                    // [x0, z0, x1, z1]: where crouching means lying down, so that one fits under something 0.7 m high
    grass:[],                                     // [x0, z0, x1, z1]: where nobody makes out someone who crouches
    moon:[],                                      // [x0, z0, x1, z1, how bright]: open ground where guards see by the moon too. The first that fits counts, so what has a roof goes before it with 0
    words:{sector:'SECTOR 7',place:'CONTAINER YARD 04',title:['CONTAINER','YARD'],end:'SECTOR 7 — CONTAINER YARD'},
    sound:{tail:1.6,wet:.6,wind:.055,hum:0},      // echo in seconds and how loud; wind; buzz of lamps
    /* (t, camera): where the camera is behind the main menu. null is the yard's slow circle. */
    menuCamera:null,
    /* puts the map together; null only for the yard, which is built in index.html */
    build:null
  };
  const defined={yard:YARD};
  const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
  /** A map's file says what is different from the yard. */
  function define(id,settings){
    if(!has(id))throw Error('not in the list of maps: '+id);
    if(typeof settings.build!=='function')throw Error('a map needs build(): '+id);
    const all={...YARD,props:[],shafts:[],chargeSites:null,holdZones:null,...settings};
    for(const k in YARD)if(plain(YARD[k])&&plain(settings[k]))all[k]={...YARD[k],...settings[k]};
    defined[id]=all;
  }
  /** Which map this page is on, from its address. */
  function mapId(search){
    const q=new URLSearchParams(search),shared=['host','client'].includes(q.get('localmp'));
    return shared?mapOf(q.get('room')):has(q.get('map'))?q.get('map'):'yard';
  }
  /** The map of the match with this room name. */
  function mapOf(room){const id=String(room||'').split('-')[0];return has(id)?id:'yard';}
  /** A room name that puts everyone in it on this map. */
  const roomFor=(id,name)=>has(id)&&id!=='yard'?`${id}-${name}`:name;
  /** A map with its settings filled in. */
  function get(id){
    if(!defined[id])throw Error('this map\'s file was not loaded: '+id);
    return {...LIST.find(m=>m.id===id),...defined[id]};
  }
  return Object.freeze({LIST,has,define,mapId,mapOf,roomFor,get});
});
