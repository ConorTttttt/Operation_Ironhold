//! Experimental native authority kernel. No Three.js/DOM dependency.
//! IMPORTANT: This is a *partial* rules implementation: no Sector 7
//! map export, dynamic AI, wall-height movement, mantle or full JS parity.
//! It is deliberately NOT enabled by the browser client until verified.
use std::collections::VecDeque;

pub const HZ: u32 = 60;
pub const DT: f32 = 1.0 / HZ as f32;
pub const REWIND_TICKS: u64 = 9;
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct V3 { pub x:f32,pub y:f32,pub z:f32 }
impl V3 {
 pub const fn new(x:f32,y:f32,z:f32)->Self { Self{x,y,z} }
 pub fn add(self,other:Self)->Self{Self::new(self.x+other.x,self.y+other.y,self.z+other.z)}
 pub fn scale(self,s:f32)->Self{Self::new(self.x*s,self.y*s,self.z*s)}
 pub fn finite(self)->bool{[self.x,self.y,self.z].into_iter().all(f32::is_finite)}
}
#[derive(Debug, Clone, Copy)]
pub struct Aabb { pub lo:V3,pub hi:V3 }
impl Aabb {
 pub fn valid(&self)->bool{self.lo.finite()&&self.hi.finite()&&self.lo.x<self.hi.x&&self.lo.y<self.hi.y&&self.lo.z<self.hi.z}
 pub fn ray(&self,o:V3,d:V3,max:f32)->Option<f32>{
  let mut enter=0.0_f32;let mut exit=max;
  for (origin,dir,lo,hi) in [(o.x,d.x,self.lo.x,self.hi.x),(o.y,d.y,self.lo.y,self.hi.y),(o.z,d.z,self.lo.z,self.hi.z)] {
   if dir.abs()<1.0e-7 {if origin<lo || origin>hi {return None;}continue;}
   let ta=(lo-origin)/dir;let tb=(hi-origin)/dir;
   enter=enter.max(ta.min(tb));exit=exit.min(ta.max(tb));if enter>exit{return None;}
  }
  Some(enter)
 }
 pub fn overlaps_player(&self,p:V3,r:f32,h:f32)->bool{
  if p.y+h<=self.lo.y || p.y>=self.hi.y{return false;}
  let x=p.x.clamp(self.lo.x,self.hi.x);let z=p.z.clamp(self.lo.z,self.hi.z);
  (p.x-x).powi(2)+(p.z-z).powi(2)<r*r
 }
}
#[derive(Debug,Clone,Copy,PartialEq,Eq)]pub enum Mode{Coop,Pvp}
#[derive(Debug,Clone,Copy)]pub struct Command{
 pub seq:u64,pub forward:f32,pub strafe:f32,pub yaw:f32,pub pitch:f32,
 pub sprint:bool,pub crouch:bool,pub jump:bool,pub reload:bool
}
impl Command{
 pub fn validate(self)->bool{self.forward.is_finite()&&self.forward.abs()<=1.0&&
 self.strafe.is_finite()&&self.strafe.abs()<=1.0&&self.yaw.is_finite()&&self.yaw.abs()<1.0e6&&
 self.pitch.is_finite()&&self.pitch.abs()<=std::f32::consts::FRAC_PI_2}
}
#[derive(Debug, Clone, Copy)]pub struct Player{
 pub p:V3,pub velocity:V3,pub yaw:f32,pub pitch:f32,pub hp:f32,pub armor:f32,
 pub life:u32,pub alive:bool,pub ammo:u8,pub reserve:u16,
 pub last_input:u64,pub last_shot:u64,pub next_shot_tick:f64,pub kills:u16,pub deaths:u16,
 pub crouch:bool,pub grounded:bool,pub respawn:u64
}
impl Player{
 fn fresh(p:V3)->Self{Self{p,velocity:V3::new(0.,0.,0.),yaw:0.,pitch:0.,hp:100.,armor:50.,
 life:0,alive:true,ammo:30,reserve:210,last_input:0,last_shot:0,next_shot_tick:0.,
 kills:0,deaths:0,crouch:false,grounded:true,respawn:0}}
}
#[derive(Debug,Clone,Copy,PartialEq,Eq)]pub enum ShotResult{FiredMiss,FiredHit,Blocked,Cooldown,NoAmmo,Replay,Invalid,Forbidden}
#[derive(Debug,Clone,Copy)]struct Historical {tick:u64,p1:Player,p2:Player}
/// Static cover is host-owned and must be loaded from a pinned, trusted level
/// manifest; it MUST NOT be populated from client-supplied geometry.
pub struct Authority{
 pub mode:Mode,pub tick:u64,pub players:[Player;2],pub cover:Vec<Aabb>,
 history:VecDeque<Historical>,pub score:[u16;2]
}
impl Authority{
 pub fn new(mode:Mode,cover:Vec<Aabb>)->Result<Self,&'static str>{
  if cover.len()>2048||cover.iter().any(|c|!c.valid()){return Err("invalid trusted colliders");}
  Ok(Self{mode,tick:0,players:[Player::fresh(V3::new(-5.,0.,0.)),Player::fresh(V3::new(5.,0.,0.))],cover,
    history:VecDeque::new(),score:[0,0]})
 }
 pub fn apply_input(&mut self,id:usize,c:Command)->bool{
  if id>1||!c.validate()||c.seq<=self.players[id].last_input{return false;}
  let p=&mut self.players[id];p.last_input=c.seq;
  if !p.alive{return true;}
  let diff=(c.yaw-p.yaw).sin().atan2((c.yaw-p.yaw).cos());
  p.yaw+=diff.clamp(-0.24,0.24);p.pitch=c.pitch;p.crouch=c.crouch;
  let cy=p.yaw.cos();let sy=p.yaw.sin();
  let mut dx=-sy*c.forward+cy*c.strafe;
  let mut dz=-cy*c.forward-sy*c.strafe;
  let len=(dx*dx+dz*dz).sqrt();if len>0.01{dx/=len;dz/=len;}
  let speed=if c.crouch{2.35}else if c.sprint&&c.forward>0.{7.9}else{4.9};
  let vx=dx*speed;let vz=dz*speed;
  let old=p.p;let next=V3::new((old.x+vx*DT).clamp(-29.2,29.2),old.y,(old.z+vz*DT).clamp(-29.2,29.2));
  let height=if p.crouch{1.08}else{1.72};
  if !self.cover.iter().any(|b|b.overlaps_player(next,0.36,height)){p.p=next;}
  p.velocity=V3::new(vx,0.,vz);
  true
 }
 pub fn step(&mut self){
  self.tick+=1;
  for (idx,p) in self.players.iter_mut().enumerate(){
   if !p.alive&&p.respawn>0&&self.tick>=p.respawn {
    let life=p.life.saturating_add(1);let kills=p.kills;let deaths=p.deaths;
    let spawn=if idx==0{V3::new(-5.,0.,0.)}else{V3::new(5.,0.,0.)};
    *p=Player::fresh(spawn);p.life=life;p.kills=kills;p.deaths=deaths;
   }
  }
  self.history.push_back(Historical{tick:self.tick,p1:self.players[0],p2:self.players[1]});
  while self.history.len()>REWIND_TICKS as usize+2{self.history.pop_front();}
 }
 pub fn shoot(&mut self,id:usize,seq:u64,requested_rewind:u64)->ShotResult{
  if id>1||!self.players[id].alive||requested_rewind>REWIND_TICKS{return ShotResult::Invalid;}
  let shooter=self.players[id];if seq<=shooter.last_shot{return ShotResult::Replay;}
  self.players[id].last_shot=seq;
  if self.tick as f64+1.0e-6<shooter.next_shot_tick{return ShotResult::Cooldown;}
  if self.mode==Mode::Coop{return ShotResult::Forbidden;}
  if shooter.ammo==0{return ShotResult::NoAmmo;}
  self.players[id].ammo-=1;
  self.players[id].next_shot_tick=self.tick as f64+(HZ as f64)*60.0/760.0;
  let victim=1-id;
  // Origin is derived from the host player state: no client origin/target/damage.
  let origin=shooter.p.add(V3::new(0.,if shooter.crouch{1.00}else{1.62},0.));
  let dir=V3::new(-shooter.yaw.sin()*shooter.pitch.cos(),shooter.pitch.sin(),-shooter.yaw.cos()*shooter.pitch.cos());
  let cover_t=self.cover.iter().filter_map(|b|b.ray(origin,dir,140.)).fold(f32::INFINITY,f32::min);
  let rewind_tick=self.tick.saturating_sub(requested_rewind);
  let old=self.history.iter().rev().find(|f|f.tick<=rewind_tick);
  let target=if let Some(f)=old{if victim==0{f.p1}else{f.p2}}else{self.players[victim]};
  if !target.alive || target.life!=self.players[victim].life{return ShotResult::FiredMiss;}
  let mut hit: Option<(f32,i32)> = None;
  for (part,y0,y1,r) in [(2,1.40,1.75,0.19),(1,0.68,1.40,0.30),(0,0.0,0.73,0.25)]{
   let b=Aabb{lo:target.p.add(V3::new(-r,y0,-r)),hi:target.p.add(V3::new(r,y1,r))};
   if let Some(t)=b.ray(origin,dir,140.){if hit.map_or(true,|(best,_)|t<best){hit=Some((t,part));}}
  }
  if let Some((distance,part))=hit{
   if cover_t<=distance+0.001{return ShotResult::Blocked;}
   let damage=if part==2{62.0}else{31.0};
   let killed={
     let p=&mut self.players[victim];let absorbed=p.armor.min(damage*0.5);p.armor-=absorbed;
     p.hp=(p.hp-(damage-absorbed)).max(0.);
     if p.hp==0. {p.alive=false;p.deaths=p.deaths.saturating_add(1);p.respawn=self.tick+180;true}else{false}
   };
   if killed{self.score[id]=self.score[id].saturating_add(1);self.players[id].kills=self.players[id].kills.saturating_add(1);}
   ShotResult::FiredHit
  }else{ShotResult::FiredMiss}
 }
}
#[cfg(test)]mod tests{
 use super::*;
 fn input(seq:u64)->Command{Command{seq,forward:1.,strafe:0.,yaw:0.,pitch:0.,sprint:false,crouch:false,jump:false,reload:false}}
 #[test]fn same_inputs_same_motion(){let mut a=Authority::new(Mode::Pvp,vec![]).unwrap();
 let mut b=Authority::new(Mode::Pvp,vec![]).unwrap();for i in 1..100{assert!(a.apply_input(0,input(i)));assert!(b.apply_input(0,input(i)));a.step();b.step();}
 assert_eq!(a.players[0].p,b.players[0].p);}
 #[test]fn stale_commands_rejected(){let mut w=Authority::new(Mode::Pvp,vec![]).unwrap();assert!(w.apply_input(0,input(1)));assert!(!w.apply_input(0,input(1)));}
 #[test]fn cannot_walk_through_cover(){let mut w=Authority::new(Mode::Pvp,vec![Aabb{lo:V3::new(-6.,0.,-1.),hi:V3::new(-4.,4.,1.)}]).unwrap();
 let before=w.players[0].p;w.apply_input(0,input(1));assert_eq!(w.players[0].p,before);}
 #[test]fn invalid_inputs_rejected(){let mut w=Authority::new(Mode::Pvp,vec![]).unwrap();let mut c=input(1);c.yaw=f32::NAN;assert!(!w.apply_input(0,c));}
 #[test]fn replayed_shots_rejected(){let mut w=Authority::new(Mode::Pvp,vec![]).unwrap();w.step();let _=w.shoot(0,1,0);assert_eq!(w.shoot(0,1,0),ShotResult::Replay);}
 #[test]fn excessive_rewind_rejected(){let mut w=Authority::new(Mode::Pvp,vec![]).unwrap();w.step();assert_eq!(w.shoot(0,1,10),ShotResult::Invalid);}
}
