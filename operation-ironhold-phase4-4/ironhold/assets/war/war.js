/* The war around the map, and its weather: shows and sounds what multiplayer/war-schedule.js says happens.
 *
 * Distant gunfire, artillery, aircraft, thunder and what each place has of its own, over a bed of rain on
 * the map that has it. Lightning and gun flashes light the sky, a near shell makes the lamps dip, and a
 * helicopter crosses overhead. What everyone sees is the same at every graphics level; only splashes and ripples are extras.
 *
 * Nobody may take any of it for someone in the match. So the sounds are dull, have long tails, and are
 * much quieter than the quietest real shot: see LOUD, which multiplayer/war-schedule.test.js holds to that.
 */
(function(){
  'use strict';
  const S = window.IronholdWarSchedule, uniform = value => ({value});
  /* Shared by the materials that use them, before anything is made. flash: lightning on the sky; glow: which way a gun's
     flash is (x, z) and how bright. power: how much of their light the lamps give. An array, because three.js
     copies plain numbers for each material and keeps these. */
  const shown = {flash:uniform(0), glow:uniform(new THREE.Vector3()), power:uniform(new Float32Array([1])), time:uniform(0)};
  /* files, and how loud against a shot of this player's own at 1. Every file peaks at .9. */
  const LOUD = {guns:.034, boom:.15, shell:.34, bolt:.36, heli:.18, jet:.13, siren:.034, buzzer:.030, train:.055, foghorn:.065, bell:.022, gulls:.022, ship:.065, rain_open:.08, rain_roof:.05};
  const FILES = {guns:['guns_1','guns_2','guns_3','guns_4'], boom:['boom_1','boom_2','boom_3','boom_4'], shell:['boom_1','boom_2','boom_3','boom_4'], bolt:['thunder_1','thunder_2','thunder_3'], gulls:['gulls_1','gulls_2','gulls_3']};
  const FLY = {heli:{speed:42, high:58, middle:17}, jet:{speed:150, high:260, middle:7.5}};       // middle: where in the recording it is overhead

  function create(on){
    const {MAP, scene, camera, sfx, sun, graphics, room, match, sneaking, indoors} = on;
    const place = S.PLACES[MAP.id] || {}, raining = MAP.id==='night';
    const rain = raining ? window.IronholdRain.create({MAP, scene, camera, flash:shown.flash, time:shown.time}) : null;
    const roofs = indoors ? null : window.IronholdRoofs.create(MAP.half);
    if (rain) rain.under(roofs);

    /* ---- sounds ---- */
    const kinds = Object.keys(place), buffers = {};
    const files = [...new Set([...kinds.flatMap(k => FILES[k] || [k]), ...(raining ? ['rain_open','rain_roof'] : [])])];
    if (window.OfflineAudioContext && /^http/.test(location.protocol)){
      const decoder = new OfflineAudioContext(1, 1, 24000);
      for (const f of files) fetch(`audio/war/${f}.flac`).then(r => r.ok ? r.arrayBuffer() : Promise.reject(Error(r.status))).then(b => decoder.decodeAudioData(b))
        .then(b => { buffers[f] = b; }).catch(e => console.warn(`[Ironhold] war/${f} not loaded:`, e.message));
    }
    let out = null, beds = null, playing = [];
    /** The way to the loudspeakers: everything outside goes through one filter, which a roof closes. */
    function wires(){
      const s = sfx.scene(); if (!s) return null; if (out) return s;
      const {ctx, into} = s, all = ctx.createGain(), air = ctx.createBiquadFilter(); all.gain.value = 0;
      air.type = 'lowpass'; air.Q.value = .3; air.frequency.value = 9000; air.connect(all); all.connect(into); out = {all, air};
      return s;
    }
    function bed(s){
      if (!raining || beds || !buffers.rain_open || !buffers.rain_roof) return;
      beds = {}; for (const [k, to] of [['rain_open', out.air], ['rain_roof', out.all]]){
        const src = s.ctx.createBufferSource(), g = s.ctx.createGain(); src.buffer = buffers[k]; src.loop = true; g.gain.value = 0; src.connect(g); g.connect(to); src.start(0, 3); beds[k] = g;
      }
    }
    /** Plays it `wait` seconds from now. Something that flies moves with its sound. */
    function sound(e, wait){
      const s = wires(); if (!s || s.silent || on.settings.war<=0) return;
      const list = FILES[e.kind] || [e.kind], buffer = buffers[list[Math.floor(e.pick*list.length)]]; if (!buffer || playing.length>=10) return;
      const {ctx} = s, src = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createPanner(); src.buffer = buffer;
      src.playbackRate.value = FLY[e.kind] ? 1 : .94+.12*((e.pick*7.3)%1);
      const [near, most] = S.FAR[e.kind]; g.gain.value = LOUD[e.kind]*(most>near ? 1.25-.6*(e.far-near)/(most-near) : 1);
      p.panningModel = 'equalpower'; p.rolloffFactor = 0; src.connect(g); g.connect(p); p.connect(out.air);
      const one = {e, p, src}; aim(one, 0); playing.push(one); src.onended = () => { playing = playing.filter(x => x!==one); p.disconnect(); };
      src.start(ctx.currentTime+Math.max(0, wait), FLY[e.kind] ? Math.max(0, -wait) : 0);
    }
    function aim(one, now){
      const fly = FLY[one.e.kind], at = fly ? where(one.e, now) : {x:Math.sin(one.e.from)*one.e.far, y:30, z:Math.cos(one.e.from)*one.e.far}, p = one.p;
      if (p.positionX){ p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z; } else p.setPosition(at.x, at.y, at.z);
    }
    /** Where something that flies is: over a point near the middle, `middle` seconds after it starts. */
    function where(e, now){
      const {speed, high, middle} = FLY[e.kind], along = (now-e.at-middle)*speed, x = Math.sin(e.from), z = Math.cos(e.from), off = (e.pick-.5)*MAP.half;
      return {x:x*along+z*off, y:high, z:z*along-x*off, along, x1:x, z1:z};
    }

    /* ---- the helicopter ---- */
    const heli = indoors || !place.heli ? null : helicopter(MAP.sky.night, new THREE.Color(MAP.sky.haze).convertSRGBToLinear());
    if (heli) scene.add(heli.group);
    if (MAP.id==='yard') scene.add(smokeColumns());

    /* ---- the lamps ---- */
    const glowing = new Map();
    function findLamps(){ scene.traverse(o => { const m = o.material; if (m && m.isMeshBasicMaterial && (m.userData.glows || m.name==='lamp')) glowing.set(m, m.color.clone()); }); }
    let power = 1;
    function setPower(v){ if (v===power) return; power = v; shown.power.value[0] = v; for (const [m, c] of glowing) m.color.copy(c).multiplyScalar(v*v); }

    /* ---- each frame ---- */
    const moon = sun.intensity;
    let clock = 0, recent = [], cover = indoors ? 1 : 0, coverAt = 0;
    function frame(dt, now){
      shown.time.value = now*.001 % 3600;
      if (rain) rain.frame(!!graphics.extras);
      /* the match's own clock reaches a joining player in steps, so follow it smoothly */
      const t = match(), live = t!==null;
      if (live){
        const was = clock; clock += dt;
        if (Math.abs(t-clock)>1.5){ clock = t; recent = S.between(MAP.id, room(), Math.max(0, t-25), t, {sneaking:sneaking()}); if (heli) heli.group.visible = false; }   // joined late, or a new round: nothing is replayed
        else { clock += (t-clock)*Math.min(1, dt*2); if (clock<was) clock = was;
          for (const e of S.between(MAP.id, room(), was, clock, {sneaking:sneaking()})){ recent.push(e); sound(e, FLY[e.kind] ? 0 : e.far/340); } }
        recent = recent.filter(e => clock-e.at<40);
      }
      let flash = 0, lamps = 1, gx = 0, gz = 0, glow = 0, flying = null;
      for (const e of recent){
        const since = clock-e.at;
        if (e.kind==='bolt') flash = Math.max(flash, S.strike(since)*(1.15-e.far/2400));
        else if (e.kind==='boom' || e.kind==='shell'){ const m = S.muzzle(since)*(e.kind==='shell' ? 1 : .7); if (m>glow){ glow = m; gx = Math.sin(e.from); gz = Math.cos(e.from); } if (e.kind==='shell') lamps = Math.min(lamps, S.dip(since-e.far/340)); }
        else if (e.kind==='heli') flying = e;
      }
      const much = on.settings.flashes/2;                        // off, soft or full
      flash *= much; glow *= much;
      shown.flash.value = flash; shown.glow.value.set(gx, gz, glow); setPower(1-(1-lamps)*much);
      if (raining) sun.intensity = moon*(1+1.5*flash);
      if (heli) heli.frame(flying && where(flying, clock), now*.001, camera);

      /* ---- and what of it gets through a roof ---- */
      for (const one of playing) if (FLY[one.e.kind]) aim(one, clock);
      const s = wires(); if (!s) return;
      bed(s);
      if (roofs && now>coverAt){ coverAt = now+120; cover += (roofs.cover(camera.position)-cover)*.35; }
      const at = s.ctx.currentTime, set = (param, v) => param.setTargetAtTime(v, at, .12);
      set(out.all.gain, live ? on.settings.war : 0);
      set(out.air.frequency, 9000*Math.pow(indoors ? .07 : .13, cover));
      if (beds){ set(beds.rain_open.gain, LOUD.rain_open*(1-.55*cover)); set(beds.rain_roof.gain, LOUD.rain_roof*cover); }
    }
    /** Once the map is finished: finds the lamps, and looks at it from above for where rain can fall. */
    function ready(renderer, moving){ findLamps(); if (roofs) roofs.look(renderer, scene, moving); }
    return {frame, ready, get state(){ return {clock, recent, playing:playing.map(p => p.e.kind), cover, power, flash:shown.flash.value, rain:!!beds}; }};
  }

  /* A dark shape against the sky. It has its own haze, as the map's would hide it at this height. */
  function helicopter(night, far){
    const group = new THREE.Group(), box = (w,h,d,x,y,z) => { const g = new THREE.BoxGeometry(w,h,d); g.translate(x,y,z); return g; };
    const ball = (r,x,y,z,sx,sy,sz) => { const g = new THREE.SphereGeometry(r,14,10); g.scale(sx,sy,sz); g.translate(x,y,z); return g; };
    const mat = SMOKEless({color:new THREE.Color(night ? 0x0b0d11 : 0x2a2e33).convertSRGBToLinear()}), add = (g, to=group) => { const m = new THREE.Mesh(g, mat); m.frustumCulled = false; to.add(m); return m; };
    for (const g of [ball(1.3,0,0,0,1,1,2.3), box(.5,.6,6.4,0,.35,-5.4), box(.16,2.1,1.0,0,1.2,-8.4), box(2.6,.12,.7,0,.5,-8.1), box(.7,.6,2.2,0,1.5,-.2), box(.12,.8,.12,0,1.9,0),
      box(.14,.14,4.2,-1.2,-1.75,.3), box(.14,.14,4.2,1.2,-1.75,.3), box(.1,.8,.1,-1.05,-1.35,1.2), box(.1,.8,.1,1.05,-1.35,1.2), box(.1,.8,.1,-1.05,-1.35,-.8), box(.1,.8,.1,1.05,-1.35,-.8), box(3.6,.12,.8,0,-.1,0)]) add(g);
    const rotor = new THREE.Group(), tail = new THREE.Group(); rotor.position.y = 2.35; tail.position.set(.2,1.5,-8.6); group.add(rotor, tail);
    add(box(.34,.06,13.6,0,0,0), rotor); add(box(13.6,.06,.34,0,0,0), rotor); add(box(.06,2.2,.2,0,0,0), tail); add(box(.06,.2,2.2,0,0,0), tail);
    const blur = new THREE.Mesh(new THREE.CircleGeometry(6.8, 40), SMOKEless({color:mat.color.getHex(), transparent:true, opacity:.16, side:THREE.DoubleSide, depthWrite:false})); blur.rotation.x = -Math.PI/2; blur.frustumCulled = false; rotor.add(blur);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(.22,8,6), SMOKEless({color:0xffffff})); lamp.material.color.setRGB(7,.3,.2); lamp.position.set(0,-1.35,-.6); lamp.frustumCulled = false; group.add(lamp);
    const dark = mat.color.clone(); group.visible = false;
    return {group, frame(at, t, camera){
      const off = at ? Math.hypot(at.x-camera.position.x, at.y-camera.position.y, at.z-camera.position.z) : 999;
      group.visible = off<285; if (!group.visible) return;            // the sky stands at 300 m
      group.position.set(at.x, at.y+Math.sin(t*.7)*.6, at.z); group.rotation.set(.10, Math.atan2(at.x1, at.z1), Math.sin(t*.5)*.03, 'YXZ');
      rotor.rotation.y = t*27; tail.rotation.x = t*41; lamp.visible = t%1.1<.13;
      mat.color.copy(dark).lerp(far, .75*Math.pow(off/285, 1.5)); blur.material.color.copy(mat.color);
    }};
  }
  const SMOKEless = o => window.IronholdSmoke.noHaze(new THREE.MeshBasicMaterial(o));

  /* Something burning beyond the yard: three columns of smoke standing on the horizon. */
  function smokeColumns(){
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d'); let seed = 5; const rnd = () => (seed = seed*16807%2147483647)/2147483647;
    for (let i=0;i<150;i++){ const up = i/150, r = 7+up*34+rnd()*6, px = 36+up*up*46+(rnd()-.5)*(6+up*26), py = 250-up*236, a = .30*(1-up)**.8+.02, g = x.createRadialGradient(px,py,0,px,py,r), v = 34+up*58+rnd()*16|0;
      g.addColorStop(0,`rgba(${v},${v},${v+3},${a})`); g.addColorStop(1,`rgba(${v},${v},${v+3},0)`); x.fillStyle = g; x.fillRect(px-r,py-r,2*r,2*r); }
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; const group = new THREE.Group(), mat = SMOKEless({map:t, transparent:true, depthWrite:false, opacity:.8, side:THREE.DoubleSide});
    for (const [az, w, h] of [[38,58,112],[152,40,78],[251,74,136]]){ const a = az*Math.PI/180, m = new THREE.Mesh(new THREE.PlaneGeometry(w,h), mat); m.position.set(Math.sin(a)*252, h/2-4, Math.cos(a)*252); m.lookAt(0, h/2-4, 0); m.frustumCulled = true; group.add(m); }
    return group;
  }
  window.IronholdWar = Object.freeze({create, shown, LOUD});
})();
