/* The campaign: what each mission asks for, and where its guards walk. To add one, write it here and give it a line
 * in modes.js with the same id. mode-mission.js runs them all, stealth.js has what guards see and hear, and the
 * MISSIONS block in index.html puts both to work on the soldiers.
 *
 *   map, title   where it is, and its name on the screen
 *   quiet        true when it is about not being found out: the alarm ends after a while, and the result counts alarms.
 *                Otherwise the first alarm lasts, more men keep coming, and the result counts tries
 *   light        1 in daylight; left out, the lamps decide
 *   brief, out   the line on the start screen, and what to do once everything is done
 *   starts       where it begins: {x, y, z, yaw}, one for each player
 *   targets      what to do, in steps. Everything with the same step can be done in any order; the next step opens after it
 *     do         'set' a charge, 'take' something, 'use' something, 'hold' a place for `secs` seconds, 'reach' a place with
 *                everyone (together: the hostages too), or 'kill' the guards in `who`
 *     name, what the letter on its marker, and what it is called
 *     at, y, r   where to stand, and how near
 *     charge     where the charge or the thing itself is, [x, y, z]
 *     back       where everyone starts again after it
 *     alarm      true when doing it sets off the alarm for good
 *     words      {task, use, bar, done} in place of the usual ones; ticks: how long it takes
 *     gate       a charge that goes off when target number `gate` is done, instead of at the end
 *     frees      true when it frees the hostages; people: where they stand when everyone starts again after it
 *   exit         {at, radius} of the way out, or null when the last target ends it
 *   guards       from: the fewest players he is there for. round: places with fixed stops, so that they can be watched and
 *                timed. Which way a stop faces is in radians: 0 north, turning left. gun: his gun's number
 *                far: how many times as far as others he sees. stays: he never leaves his post
 *
 * A mission one travels through also has: journey, true. face, which way everyone looks after a checkpoint. opening, the
 * line under its title. radio, lines said one after another: {say, after: the target that must be done, north: someone
 * must be past this z}. hostages, {name, at, face in degrees}. gates, {id on the map, after: the target that opens it}.
 * relief, where more men come from: {step, at}. Its guards have a `step`, from which on they are there instead of the earlier
 * ones. That may be one more than the last target's, for the way to the exit.
 */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.IronholdMissions=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const N=0,W=Math.PI/2,S=Math.PI,E=-Math.PI/2;
  const stop=(x,z,wait=0,face,y=0)=>Object.freeze({at:[x,z],wait,face,y});
  const starts=(yaw,...list)=>list.map(([x,z,y=0])=>({x,y,z,yaw}));
  const M4=0,PUMP=1,PISTOL=2,SNIPER=3,WR62=4;

  const LIST=[
    /* One journey from south to north, where each task opens the way to the next. Quiet until the hostages are free. */
    {id:'rescue',map:'valley',title:'RESCUE FROM KESSEL VALLEY',quiet:true,journey:true,face:N,opening:'FIND THE HOSTAGES',out:'TO THE LORRY WITH BOTH HOSTAGES',
      brief:'CROSS THE VALLEY, CRAWL INTO THE COMPOUND AND FREE TWO HOSTAGES. STAY UNSEEN UNTIL THEN, AND BRING THEM OUT WITH YOU',
      starts:starts(-.35,[-17,71.5],[-15.4,71.6],[-17,73.2],[-15.4,73.2]),
      radio:[
        {say:'You are on the ground. Two of our people are held in the compound at the far end of this valley. Follow the track north.'},
        {say:'Checkpoint ahead. Two guards, and the switch for the gate is in the hut. Knives and silencers.',north:65},
        {say:'You are through. Stop there. Two snipers watch these fields, one in the tower by the road and one up in the barn on your left.',after:0},
        {say:'The moon is on the open ground and they will see you cross it. Keep to the tall grass. The farmhouse has a view of both.',north:46},
        {say:'Both snipers are down. Nice work. The main gate is shut, so go in through the drain under the wall.',after:1},
        {say:'It is a tight fit. Crouch and crawl, and listen before you climb out.',after:2},
        {say:'You are inside. The key to the cells is in the guard office on the right. Put a charge on the north gate as well. That is your way out.',after:3},
        {say:'The cells are in the brick building at the back. The moment that door opens they will all know, so be ready to run.',after:4},
        {say:'The gate is down. Go north and keep those two close. There is a lorry waiting at the end of the road.',after:6},
        {say:'The lorry is at the end of this road. Its engine is cold, so you will have to hold them off until it starts.',after:7}
      ],
      hostages:[{name:'VOSS',at:[17.2,-35.6],face:180},{name:'REYES',at:[18.8,-36.2],face:160}],
      targets:[
        {step:0,do:'use',name:'1',what:'THE CHECKPOINT',at:[12.4,52.3],r:1.5,words:{task:'OPEN THE GATE FROM THE GUARD HUT',use:'OPEN THE GATE',bar:'OPENING THE GATE',done:'THE GATE IS OPEN'},back:[[10,47],[11.4,47],[12.8,47],[14.2,47]]},
        {step:1,do:'kill',name:'2',what:'THE TWO SNIPERS',who:[0,1],words:{done:'BOTH SNIPERS ARE DOWN'},back:[[-4,19.4],[-2.6,19.4],[-4,17.4],[-2.6,17.4]]},
        {step:2,do:'use',name:'3',what:'THE DRAIN',at:[-6,13],r:1.6,ticks:210,words:{task:'CUT OPEN THE DRAIN UNDER THE WALL',use:'CUT THE GRATE',bar:'CUTTING THE GRATE',done:'THE DRAIN IS OPEN'},back:[[-6,13.6],[-7.4,13.6],[-4.6,13.6],[-7.4,15]]},
        {step:3,do:'reach',name:'4',what:'THE COMPOUND',at:[0,-1.4],r:2.8,words:{task:'CRAWL THROUGH THE DRAIN INTO THE COMPOUND',done:'YOU ARE INSIDE'},back:[[0,.9],[-1.3,1],[1.1,1],[0,-1.2]]},
        {step:4,do:'take',name:'A',what:'THE KEY TO THE CELLS',at:[18,-11],r:1.7,charge:[18.1,.78,-10],back:[[17.5,-11.6],[16.3,-11.6],[17.5,-12.8],[16.3,-12.8]]},
        {step:4,do:'set',name:'B',what:'THE NORTH GATE',at:[-9.6,-40.8],r:1.8,charge:[-9.9,0,-41.5],gate:6,back:[[-9.6,-39.6],[-11.2,-39],[-9.6,-38.2],[-8,-38.2]]},
        {step:5,do:'use',name:'C',what:'THE HOSTAGES',at:[17.9,-33.2],r:1.7,frees:true,alarm:true,words:{task:'FREE THE HOSTAGES FROM THE CELLS',use:'UNLOCK THE CELL',bar:'UNLOCKING THE CELL',done:'THE HOSTAGES ARE FREE'},
          back:[[14,-31.4],[15.4,-31.4],[14,-30],[15.4,-30]],people:[[17,-32.4],[18.6,-32.4]]},
        {step:6,do:'reach',name:'D',what:'THE ROAD',at:[-3,-55.4],r:4,together:true,words:{task:'LEAD THE HOSTAGES OUT THROUGH THE NORTH GATE',done:'YOU ARE OUT OF THE COMPOUND'},back:[[-3,-55],[-4.4,-55],[-1.6,-55.6],[-5.8,-55]],people:[[-6.8,-53.6],[-7.8,-54.8]]},
        {step:7,do:'hold',name:'E',what:'THE LORRY',at:[12.4,-65],r:6,secs:35,words:{done:'THE ENGINE IS RUNNING'},back:[[12.4,-65],[11,-65],[12.4,-63.6],[11,-63.6]],people:[[12.6,-67],[11.4,-67.4]]}
      ],
      exit:{at:[12.4,-66],radius:4.5},
      gates:[{id:'road',after:0},{id:'grate',after:2},{id:'north',after:6},{id:'cells',after:6}],
      relief:[{step:0,at:[[24.5,14],[-21,28],[22,43.5],[-15,22],[23,24]]},{step:3,at:[[-25.6,-21],[25.6,-36],[25.8,-12],[-23,-40],[22.6,-6],[-14.6,.2]]},
        {step:6,at:[[-25.6,-21],[25.8,-12],[-23,-40],[-14.6,.2],[2,-62],[19,-58]]},{step:7,at:[[7,-72.5],[19.5,-59.5],[-10.6,-50],[24.6,-69]]}],
      guards:[
        {step:0,from:1,gun:SNIPER,far:2.4,stays:true,round:[stop(17.9,21.1,6,S,6.4),stop(16.1,21.1,5,S-.6,6.4),stop(17,18.9,7,N,6.4)]},   // the tower
        {step:0,from:1,gun:SNIPER,far:2.1,stays:true,round:[stop(-19.4,18.7,6,S+.5,3.2),stop(-22,18.7,5,S,3.2),stop(-21,16.6,7,E,3.2)]},  // the barn
        {step:0,from:1,gun:M4,round:[stop(5.4,51.4,5,S),stop(3.6,57.6,4,S+.4),stop(8.2,57.4,2,S-.5)]},              // the checkpoint
        {step:0,from:1,gun:PISTOL,round:[stop(12,53.4,7,W),stop(12.3,56.6,4,S)]},
        {step:0,from:1,gun:M4,round:[stop(6.4,45.6,4,S),stop(5.6,36,3,W),stop(3.4,27,5,N)]},                        // the road through the fields
        {step:0,from:1,gun:M4,round:[stop(-11,35.4,5,S),stop(-14.8,23.4,4,N)]},
        {step:0,from:1,gun:WR62,round:[stop(-1,13.4,4,S),stop(9.6,14.6,5,S)]},                                      // in front of the wall
        {step:0,from:2,gun:M4,round:[stop(22.4,17,5,S),stop(22,23.4,4,S)]},
        {step:0,from:3,gun:PUMP,round:[stop(19.6,31,4,W),stop(20,42,4,W)]},
        {step:0,from:4,gun:M4,round:[stop(-19,23,4,E),stop(-20.6,31,4,E)]},
        {step:3,from:1,gun:M4,round:[stop(-1.6,-9.5,5,S),stop(1.8,-22.5,5,N)]},                                     // the middle of the yard
        {step:3,from:1,gun:M4,round:[stop(-14.2,-4.6,5,E),stop(-14.2,-21.4,4,S)]},                                  // the barracks
        {step:3,from:1,gun:PISTOL,round:[stop(17.6,-12.2,6,E),stop(12.9,-11,4,S)]},                                 // the office
        {step:3,from:1,gun:WR62,round:[stop(9,-5.4,4,W),stop(21.6,-6.4,5,S)]},
        {step:3,from:1,gun:M4,round:[stop(6.6,-30.6,5,W),stop(8.4,-26.4,2,N),stop(21,-26.6,4,N)]},                  // the cells, outside and in
        {step:3,from:1,gun:PUMP,round:[stop(11.4,-31,6,E),stop(15.6,-32,5,N)]},
        {step:3,from:1,gun:M4,round:[stop(-7.6,-38,5,S),stop(-8,-27,4,W)]},                                         // the north gate
        {step:3,from:2,gun:PISTOL,round:[stop(-17.8,-28,4,E),stop(-20,-40,4,S)]},
        {step:3,from:3,gun:M4,round:[stop(8,-18,4,W),stop(23.6,-16,4,W)]},
        {step:3,from:4,gun:M4,round:[stop(5.6,-38,4,W),stop(7,-24,4,S)]},
        {step:6,from:1,gun:M4,round:[stop(-4.6,-48.7,60,S)]},{step:6,from:1,gun:M4,round:[stop(-12,-48.6,60,S)]},   // waiting on the road
        {step:6,from:1,gun:WR62,round:[stop(-11,-54.6,60,S)]},{step:6,from:1,gun:M4,round:[stop(-13.4,-34.2,60,S)]},
        {step:6,from:1,gun:PUMP,round:[stop(5.4,-23.4,60,E)]},{step:6,from:2,gun:M4,round:[stop(-4,-30.6,60,E)]},
        {step:6,from:3,gun:M4,round:[stop(-2.6,-58.4,60,S)]},{step:6,from:4,gun:PUMP,round:[stop(-9.4,-45,60,S)]},
        {step:7,from:1,gun:M4,round:[stop(2.4,-59,60,S)]},{step:7,from:1,gun:M4,round:[stop(13,-59.8,60,S)]},       // around the lorry
        {step:7,from:1,gun:WR62,round:[stop(6,-66.4,60,W)]},{step:7,from:1,gun:PUMP,round:[stop(20,-64,60,W)]},
        {step:7,from:2,gun:M4,round:[stop(21.6,-58.6,60,W)]},{step:7,from:3,gun:M4,round:[stop(6.6,-70.6,60,W)]}
      ]},

    {id:'raid',map:'yard',title:'RAID ON THE YARD',light:1,out:'',
      brief:'SET THREE CHARGES, THEN HOLD THE SOUTH GATE UNTIL YOUR TRUCK IS HERE. THE FIRST SHOT BRINGS EVERYONE',
      starts:starts(-.8,[-27,27],[-25,27],[-23,27],[-21,27]),
      targets:[
        {step:0,do:'set',name:'A',what:'THE RADIO TRUCK',at:[5.4,-2],r:2,charge:[4.4,0,-2.2],back:[[6.5,-2],[6.5,-4],[8,-3],[6.5,0]]},
        {step:0,do:'set',name:'B',what:'THE GUARD POST',at:[25,-19.4],r:2,charge:[25,0,-18.5],back:[[25,-20.5],[27,-20.5],[23.5,-20.5],[25,-21.5]]},
        {step:0,do:'set',name:'C',what:'THE WAREHOUSE',at:[-23,-7.5],r:2,charge:[-23,0,-8.3],back:[[-24,-10],[-22,-10],[-24,-9],[-22,-11]]},
        {step:1,do:'hold',name:'D',what:'THE SOUTH GATE',at:[-1,24],r:6,secs:60,back:[[-1,24],[-1,26],[-3,24],[-3,26]]}
      ],exit:null,
      guards:[
        {from:1,gun:M4,round:[stop(-2,-9,4,S),stop(6,-4,3,W),stop(5,4,4,N)]},                     // around the truck
        {from:1,gun:PISTOL,round:[stop(16,23,4,S),stop(16,14,4,N)]},                              // the lane between the containers
        {from:1,gun:M4,round:[stop(24,-20.5,5,N),stop(27,-20,3,W)]},                              // behind the guard post
        {from:1,gun:WR62,round:[stop(-21,2,5,E),stop(-24,-12,4,S)]},                              // in the warehouse
        {from:1,gun:PUMP,round:[stop(-10,8,4,S),stop(-9,14,4,W)]},                                // the foot of the ramp
        {from:1,gun:M4,round:[stop(4,-17,4,E),stop(-5,-16,3,S),stop(-12,-22,4,W)]},               // the north side
        {from:2,gun:M4,round:[stop(8,-13,4,S),stop(9,4,4,N)]},
        {from:2,gun:SNIPER,round:[stop(6,13,6,W),stop(9,27,5,W)]},
        {from:3,gun:PISTOL,round:[stop(-22,-20,4,E),stop(-24,-25,4,S)]},
        {from:4,gun:PUMP,round:[stop(-20,18,4,E),stop(-14,24,4,E)]}
      ]},

    {id:'stealth',map:'night',title:'STEALTH AT RAILHEAD',quiet:true,out:'TO THE GATE WITHOUT BEING SEEN',
      brief:'SET THREE CHARGES AND GET OUT. CROUCH, KEEP TO THE DARK, AND SHOOT WHEN NO ONE ELSE IS LOOKING',
      starts:starts(-.7,[-27.5,26.5],[-28.5,28],[-28.5,25],[-26.5,28]),
      targets:[
        {step:0,do:'set',name:'A',what:'THE FUEL WAGON',at:[-3.5,12],r:1.9,charge:[-4.55,1.0,12],back:[[-2,-2],[-2,-3],[3,-1],[3,-2]]},
        {step:0,do:'set',name:'B',what:'THE ENGINE SHED',at:[22.5,12],r:1.9,charge:[21.6,0,12],back:[[28.6,11],[28.6,9.5],[28.6,8],[28.6,12.5]]},
        {step:0,do:'set',name:'C',what:'THE SIGNAL BOX',at:[20,-21],r:1.9,charge:[20,0,-22],back:[[27.5,-27.5],[26,-28],[28,-26],[26,-26.5]]}
      ],exit:{at:[-25,-28],radius:3},
      guards:[
        {from:1,gun:M4,round:[stop(-3.5,23,4,S),stop(-3.5,4,4,N)]},                                                          // between tracks 1 and 2, past the fuel wagon
        {from:1,gun:WR62,round:[stop(-16,18.5,5,N),stop(-10.5,24,5,E),stop(-13,21,3,N)]},                                    // the road
        {from:1,gun:M4,round:[stop(10,22,5,S),stop(10,-3,5,N)]},                                                             // west of the engine shed
        {from:1,gun:M4,round:[stop(17,19,3,W),stop(17,8,4,N),stop(22.5,8,5,S),stop(17,8,0)]},                                // in the engine shed
        {from:1,gun:PISTOL,round:[stop(20,-15.5,5,S),stop(24,-18,2,E),stop(23.5,-25.5,3,N),stop(16.5,-25,3,W),stop(23.5,-25.5,0),stop(24,-18,0)]}, // around the signal box
        {from:1,gun:M4,round:[stop(13,-26.5,5,E),stop(-9,-27,5,W)]},                                                         // the north crossing
        {from:1,gun:PUMP,round:[stop(-9,9,5,S,1.1),stop(-11,-5,4,N,1.1)]},                                                   // the platform
        {from:1,gun:M4,round:[stop(2.5,20,4,S),stop(2.5,-10,4,N)]},                                                          // between tracks 2 and 3
        {from:2,gun:WR62,round:[stop(23,.5,4,W),stop(22,-11,4,N)]},                                                          // the fuel bays
        {from:3,gun:M4,round:[stop(-21,-14,5,N,1.1),stop(-24.5,1,5,S,1.1)]}                                                  // the goods shed
      ]},

    {id:'papers',map:'depot',title:'STEAL THE PAPERS',quiet:true,out:'',
      brief:'FIND THE SHIPPING PAPERS WITHOUT BEING SEEN. BLOWING UP THE PLANT ROOM WAKES EVERYONE, SO BE READY TO FIGHT YOUR WAY OUT',
      starts:starts(-.8,[-20.5,20],[-20.5,21.5],[-19,22],[-19,20.5]),
      targets:[
        {step:0,do:'take',name:'A',what:'THE SHIPPING LIST',at:[18.6,7.2],r:1.9,charge:[18.7,.78,8.9],back:[[17,1],[13,1],[15,0],[17,-1]]},
        {step:0,do:'take',name:'B',what:'THE SAMPLE CASE',at:[-11,-21],r:1.9,charge:[-11,0,-20.4],back:[[-19,-21],[-17,-21],[-19,-20],[-17,-20]]},
        {step:1,do:'set',name:'C',what:'THE PLANT ROOM',at:[4.3,-20.4],r:2,charge:[4.3,0,-21.2],alarm:true,back:[[0,-14.5],[-1.5,-14.5],[1.5,-14.5],[0,-16]]},
        {step:2,do:'hold',name:'D',what:'DOCK 3',at:[7,22],r:5,secs:45,back:[[7,22],[9,22],[7,20],[9,20]]}
      ],exit:null,
      guards:[
        {from:1,gun:M4,round:[stop(-19.2,10.6,4,N),stop(-19.2,-10.6,4,S)]},                       // racking, west aisle
        {from:1,gun:PISTOL,round:[stop(16,-11,4,S),stop(13,-4,4,E),stop(19,-4,3,N)]},             // the canteen
        {from:1,gun:M4,round:[stop(-3.5,8,4,E),stop(-3.5,-9.5,4,S),stop(4.4,-9.8,3,S),stop(4,8.6,4,W)]}, // round the conveyor
        {from:1,gun:PUMP,round:[stop(8,14.4,4,S),stop(18.5,14.4,3,S),stop(18.5,18,3,W)]},         // the dock, east
        {from:1,gun:M4,round:[stop(-7.4,-14,5,E),stop(-7.4,-25.8,4,W),stop(-19,-25.6,3,E),stop(-19,-14,3,N)]}, // the cold store
        {from:1,gun:WR62,round:[stop(0,-14.4,4,N),stop(8.6,-14.4,3,N),stop(8.8,-21,4,W)]},        // the plant room
        {from:1,gun:PISTOL,round:[stop(11,5,4,N),stop(11,7.4,2,E),stop(16.4,6.8,5,S)]},           // dispatch
        {from:2,gun:M4,round:[stop(-7,14.4,5,W),stop(-7.4,21.5,4,W)]},                            // the dock, west
        {from:2,gun:M4,round:[stop(-10.8,10.8,4,N),stop(-10.8,-10.8,4,S)]},                       // between the racks
        {from:3,gun:PUMP,round:[stop(0,14.4,4,N),stop(-3,21,4,N)]}
      ]},

    {id:'quay',map:'harbour',title:'SINK THE SHIP',light:1,out:'',
      brief:'KNOCK OUT THE FUEL AND THE CRANE, BLOW UP THE SHIP, THEN HOLD THE BOATHOUSE UNTIL YOUR BOAT IS HERE',
      starts:starts(W,[41.5,20],[41.5,21.5],[41.5,18],[39.5,19]),
      targets:[
        {step:0,do:'set',name:'A',what:'THE FUEL TANKS',at:[23,-23.5],r:2.2,charge:[23.8,0,-23.7],back:[[24,-20],[26,-20],[28,-20],[24,-21]]},
        {step:0,do:'set',name:'B',what:'THE CRANE',at:[-22,6.5],r:2.2,charge:[-21,0,6.5],back:[[-18,12],[-16,12],[-18,14],[-16,14]]},
        {step:1,do:'set',name:'C',what:'THE SHIP\u2019S HOLD',at:[-35.5,-6],y:2.6,r:2.2,charge:[-35.5,2.6,-6.5],back:[[-36,-1],[-38,-1],[-36,0],[-38,0]],backY:2.6},
        {step:1,do:'set',name:'D',what:'THE ENGINE ROOM',at:[-39.5,27.5],y:2.6,r:2.2,charge:[-39.5,2.6,28.5],back:[[-36,18],[-38,18],[-36,17.2],[-38,19]],backY:2.6},
        {step:2,do:'hold',name:'E',what:'THE BOATHOUSE',at:[-22,36],r:6,secs:60,back:[[-22,36],[-21,34.5],[-22,34],[-21,37]]}
      ],exit:null,
      guards:[
        {from:1,gun:M4,round:[stop(22.5,-29.6,4,E),stop(30.5,-29.6,3,S),stop(30.5,-20.4,4,W),stop(22.5,-20.4,3,S)]}, // the fuel tanks
        {from:1,gun:SNIPER,round:[stop(-7.5,-4,6,E,3.6),stop(-8.5,3.5,6,S,3.6)]},                 // the customs house, upstairs
        {from:1,gun:M4,round:[stop(-21,-20,4,S),stop(-31,-17.5,4,S)]},                            // the quay
        {from:1,gun:PUMP,round:[stop(20,8,4,W),stop(18,29.5,4,W),stop(24,30.5,3,N)]},             // the cargo shed
        {from:1,gun:M4,round:[stop(32,-10.5,4,S),stop(24,-4.5,3,W),stop(36.5,-1,4,E)]},           // the road
        {from:1,gun:M4,round:[stop(3.5,27,4,N),stop(-14,26.5,4,N),stop(-13.5,6,3,W),stop(10,7.5,4,E)]}, // the middle
        {from:1,gun:WR62,round:[stop(-35,-3,5,E,2.6),stop(-35,19.5,5,E,2.6)]},                    // aboard the ship
        {from:2,gun:M4,round:[stop(-5,27.5,4,W),stop(-8,37.5,4,N),stop(-17.5,39.5,4,N)]},         // the boats
        {from:2,gun:PISTOL,round:[stop(6.8,-35,4,S),stop(6.8,-22.8,4,S),stop(-3.3,-22.8,3,S)]},   // the container lanes
        {from:3,gun:M4,round:[stop(-38,18,5,E,2.6),stop(-38,0,5,E,2.6)]}
      ]}
  ].map(Object.freeze);
  const get=id=>LIST.find(m=>m.id===id)||null;
  const next=id=>LIST[LIST.findIndex(m=>m.id===id)+1]||null;

  /* How hard it is. The host picks, and it is a word in the room's name, which everyone in the match already shares.
   * keen: how fast guards become sure. call: seconds one needs to raise the alarm. wave: they shoot, and take hits, like
   * the soldiers of this wave in Survival. more: added to how many are there at once after the alarm.
   * every: ticks between two men who join in, 0.4 times that while a place is held. */
  const LEVELS=Object.freeze({
    easy:{name:'Easy',keen:.6,call:2.6,wave:2,more:-1,every:600},
    normal:{name:'Normal',keen:1,call:1.7,wave:3,more:0,every:480},
    hard:{name:'Hard',keen:1.45,call:1.1,wave:7,more:1,every:330}
  });
  const levelOf=room=>String(room||'').split('-').find(w=>w==='easy'||w==='hard')||'normal';
  /** The start of a room's name that carries the level; nothing for normal. */
  const word=level=>level==='easy'||level==='hard'?level+'-':'';

  /* ---- the best results, kept on this computer: for each mission and level, alone and together ----
   * faults: alarms in a quiet mission, tries after the first in the others. Fewer is better, then less time. */
  const KEY='ironhold.missions.v1',good=v=>!!v&&Number.isSafeInteger(v.faults)&&v.faults>=0&&Number.isFinite(v.secs)&&v.secs>0;
  const place=(level,players)=>level+(players>1?':squad':':solo');
  const read=store=>{try{const all=JSON.parse(store.getItem(KEY));return all&&typeof all==='object'?all:{};}catch{return {};}};
  function readBest(store,id,level,players){const b=read(store)[id]?.[place(level,players)];return good(b)?{faults:b.faults,secs:b.secs}:null;}
  function saveBest(store,id,level,players,result){
    const was=readBest(store,id,level,players);
    if(was&&(was.faults<result.faults||was.faults===result.faults&&was.secs<=result.secs))return false;
    try{const all=read(store);all[id]={...all[id],[place(level,players)]:result};store.setItem(KEY,JSON.stringify(all));}catch{}
    return true;
  }
  /** Has this mission been finished here, on any level? */
  const finished=(store,id)=>Object.values(read(store)[id]||{}).some(good);
  return Object.freeze({LIST,get,next,LEVELS,levelOf,word,readBest,saveBest,finished});
});
