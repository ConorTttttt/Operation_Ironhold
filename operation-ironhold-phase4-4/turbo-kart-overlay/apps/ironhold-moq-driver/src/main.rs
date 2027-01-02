//! Ironhold -> Turbo Kart iroh/MoQ draft-16 LAN engineering adapter.
//! SECURITY SCOPE: deliberately NOT Holochain membership. A file-pinned peer
//! endpoint and explicit short-lived permit authorize a private test session.
//! Keep stdout NDJSON-only: the Ironhold Node sidecar consumes it as IPC.
use std::{fs, io::{Read, Write}, net::{IpAddr, SocketAddr}, path::Path, sync::Arc, time::{Duration, SystemTime, UNIX_EPOCH}};
use anyhow::{anyhow, bail, Context, Result};
use futures::StreamExt;
use holochain_moq_mesh::{DeliveryMode, DialPolicy, MeshConfig, MeshSession, PeerBinding, RaceId, TrackName};
use holochain_moq_mesh_iroh::{EndpointAddr, EndpointId, IrohConfig, IrohMeshTransport, Reach, SecretKey};
use serde::Deserialize;
use serde_json::{json, Value};
use tokio::{io::{AsyncWriteExt, Stdout}, sync::mpsc};
use tokio_util::codec::{FramedRead, LinesCodec};

const TRANSPORT: &str = "moq-ietf-draft16";
const MAX_UNCOMPRESSED: usize = 16_384;
const MAX_INPUT_LINE: usize = 17_408;
const MAX_SNAPSHOT_WIRE: usize = 1024;
const MAX_RELIABLE_WIRE: usize = 4096;
const GAME: &str = "operation-ironhold";

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
struct Config {
    role: String, room: String, mode: String,
    session_id: String, local_agent: String, peer_agent: String,
    peer_endpoint_id: String, peer_ip: SocketAddr,
    bind_ip: SocketAddr, key_file: String,
    content_sha256: String, expires_unix: u64,
    /// Three or four players: any of them may have to host, so both ends may send
    /// what a host sends and what a joining player sends. `role` then only tells
    /// the two ends apart. Who is hosting is for the game to decide.
    #[serde(default)]
    either: bool,
}

/// The ranges that the internet never carries, and those of Hamachi (25) and Radmin VPN (26). iroh tells the other player every address
/// it is bound to, so nothing else may be bound.
fn is_local(ip: IpAddr) -> bool {
    let IpAddr::V4(ip) = ip else { return false };
    let [a, b, ..] = ip.octets();
    ip.is_private() || ip.is_loopback() || ip.is_link_local() || ip.is_documentation() || (a == 100 && (64..128).contains(&b)) || a == 25 || a == 26
}
fn now_secs() -> Result<u64> { Ok(SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs()) }
fn valid_id(s: &str, max: usize) -> bool {
    !s.is_empty() && s.len() <= max && s.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}
fn validate_config(c: &Config) -> Result<()> {
    if !["host", "client"].contains(&c.role.as_str()) || !["coop", "pvp"].contains(&c.mode.as_str())
        || !valid_id(&c.room, 48) || !valid_id(&c.session_id, 32)
        || !valid_id(&c.local_agent, 64) || !valid_id(&c.peer_agent, 64)
        || c.local_agent == c.peer_agent || c.local_agent.starts_with("ai-") || c.peer_agent.starts_with("ai-") {
        bail!("invalid session, role, mode or agent names");
    }
    if c.content_sha256.len() != 64 || !c.content_sha256.bytes().all(|b| b.is_ascii_hexdigit()) {
        bail!("content SHA-256 fingerprint required");
    }
    let now = now_secs()?;
    if c.expires_unix <= now || c.expires_unix > now + 24 * 3600 {
        bail!("manual LAN permit expired or valid for over 24 hours");
    }
    if c.peer_ip.port() == 0 || c.bind_ip.port() == 0 || c.peer_ip.ip().is_unspecified() { bail!("invalid explicit UDP address"); }
    if !is_local(c.peer_ip.ip()) || !is_local(c.bind_ip.ip()) { bail!("both addresses must be specific ones on the home network"); }
    Ok(())
}

fn read_secret(path: &str) -> Result<SecretKey> {
    let p = Path::new(path);
    let meta = fs::symlink_metadata(p)?;
    if !meta.file_type().is_file() { bail!("endpoint key must be a regular file"); }
    #[cfg(unix)] {
        use std::os::unix::fs::PermissionsExt;
        if meta.permissions().mode() & 0o077 != 0 { bail!("endpoint key permissions must be 0600"); }
    }
    let raw: [u8; 32] = fs::read(p)?.try_into().map_err(|_| anyhow!("endpoint key must be exactly 32 binary bytes"))?;
    Ok(SecretKey::from_bytes(&raw))
}
fn track(kind: &str) -> Result<TrackName> { TrackName::new(kind).map_err(Into::into) }
fn packet_track(c: &Config, role: &str, kind: &str) -> String {
    format!("{GAME}/v2/{}/{}/{role}/{kind}", c.room, c.mode)
}
fn opposite(c: &Config) -> &'static str { if c.role == "host" { "client" } else { "host" } }
/// The role a packet is sent in. Fixed by the config, or either of the two.
fn sender_role<'a>(p: &Value, c: &Config, fixed: &'a str) -> &'a str {
    if !c.either { return fixed; }
    match p.get("role").and_then(Value::as_str) { Some("host") => "host", Some("client") => "client", _ => fixed }
}
fn text<'a>(v: &'a Value, name: &str) -> Option<&'a str> { v.get(name)?.as_str() }
fn kind_for_packet(p: &Value, c: &Config, role: &str) -> Result<&'static str> {
    let role = sender_role(p, c, role);
    if p.get("version") != Some(&json!(2)) || text(p,"game") != Some(GAME)
        || text(p,"room") != Some(c.room.as_str()) || text(p,"mode") != Some(c.mode.as_str())
        || text(p,"role") != Some(role) || text(p,"session_id") != Some(c.session_id.as_str()) { bail!("envelope/session mismatch"); }
    let kind = if let Some(receipt) = text(p, "receipt_for") {
        if receipt.len() != 32 || !receipt.bytes().all(|b| b.is_ascii_hexdigit()) { bail!("invalid receipt"); }
        if p.as_object().map_or(true, |o| o.len()!=8) { bail!("unexpected receipt fields"); }
        "receipts"
    } else {
        let payload = text(p, "payload").ok_or_else(||anyhow!("missing payload"))?;
        if payload.len() > MAX_UNCOMPRESSED { bail!("oversized game payload"); }
        let v: Value = serde_json::from_str(payload).context("invalid game payload JSON")?;
        if text(&v, "room") != Some(c.room.as_str()) || text(&v,"mode") != Some(c.mode.as_str()) || text(&v,"role") != Some(role) { bail!("nested game envelope mismatch"); }
        match text(&v, "type").ok_or_else(||anyhow!("missing message type"))? {
            "input" if role=="client" => "inputs",
            "snapshot" if role=="host" => "snapshots",
            "shot" | "hello" | "ready" if role=="client" => "events",
            "ack" | "hit-confirmed" | "match-end" if role=="host" => "events",
            "ping" | "pong" | "leave" => "control",
            "peer" if c.either => "control",
            _ => bail!("message type disallowed for this peer role"),
        }
    };
    if text(p,"track") != Some(&packet_track(c,role,kind)) { bail!("track mismatch"); }
    if kind == "events" {
        let id=text(p,"event_id").ok_or_else(||anyhow!("missing event id"))?;
        if id.len()!=32 || !id.bytes().all(|b| b.is_ascii_hexdigit()) { bail!("invalid event id"); }
    }
    Ok(kind)
}
fn limit_for(kind: &str) -> usize { if ["inputs","snapshots"].contains(&kind) { MAX_SNAPSHOT_WIRE } else { MAX_RELIABLE_WIRE } }
fn compress(value: &Value, kind: &str) -> Result<Vec<u8>> {
    let raw=serde_json::to_vec(value)?;
    if raw.len() > MAX_UNCOMPRESSED { bail!("oversized source packet"); }
    let mut z=flate2::write::ZlibEncoder::new(Vec::new(),flate2::Compression::fast());
    z.write_all(&raw)?;
    let output=z.finish()?;
    if output.len() > limit_for(kind) { bail!("compressed {kind} object {} exceeds MoQ lane budget {}",output.len(),limit_for(kind)); }
    Ok(output)
}
fn decompress(raw: &[u8], kind: &str) -> Result<Value> {
    if raw.len() > limit_for(kind) { bail!("oversized incoming MoQ object"); }
    let decoder=flate2::read::ZlibDecoder::new(raw);
    let mut data=Vec::new();
    decoder.take((MAX_UNCOMPRESSED+1) as u64).read_to_end(&mut data)?;
    if data.len()>MAX_UNCOMPRESSED { bail!("decompression exceeded limit"); }
    Ok(serde_json::from_slice(&data)?)
}
fn proof(c: &Config) -> Value {
    json!({"game":GAME,"app_protocol":2,"role":c.role,"room":c.room,"mode":c.mode,
        "session_id":c.session_id,"content_sha256":c.content_sha256,"expires_unix":c.expires_unix,
        "local_agent":c.local_agent,"peer_agent":c.peer_agent,"either":c.either})
}
fn verify_proof(v: &Value,c: &Config) -> Result<()> {
    let expected=json!({"game":GAME,"app_protocol":2,"role":opposite(c),"room":c.room,"mode":c.mode,
        "session_id":c.session_id,"content_sha256":c.content_sha256,"expires_unix":c.expires_unix,
        "local_agent":c.peer_agent,"peer_agent":c.local_agent,"either":c.either});
    if v != &expected || now_secs()? >= c.expires_unix { bail!("peer did not prove pinned session parameters"); }
    Ok(())
}
fn send_json(out: &mpsc::Sender<Value>, v: Value) -> Result<()> {
    out.try_send(v).map_err(|_| anyhow!("native IPC output saturated"))
}
async fn stdout_task(mut rx: mpsc::Receiver<Value>) -> Result<()> {
    let mut stdout: Stdout=tokio::io::stdout();
    while let Some(v)=rx.recv().await {
        let s=serde_json::to_vec(&v)?;
        stdout.write_all(&s).await?;
        stdout.write_all(b"\n").await?;
        stdout.flush().await?;
    }
    Ok(())
}
fn read_config() -> Result<Config> {
    let config_path=std::env::var("IRONHOLD_MOQ_CONFIG").context("IRONHOLD_MOQ_CONFIG is mandatory")?;
    let c:Config=serde_json::from_slice(&fs::read(config_path)?)?;
    validate_config(&c)?;
    for (k,v) in [("IRONHOLD_ROLE",&c.role),("IRONHOLD_ROOM",&c.room),("IRONHOLD_MODE",&c.mode)] {
        if let Ok(actual)=std::env::var(k) { if actual!=*v { bail!("{k} disagrees with pinned native config"); } }
    }
    Ok(c)
}
#[tokio::main]
async fn main() -> Result<()> {
    let c=read_config()?;
    let sk=read_secret(&c.key_file)?;
    if std::env::args().nth(1).as_deref()==Some("identity") {
        // CLI setup command; stdout is not being consumed by the game sidecar.
        println!("{}",sk.public());
        return Ok(());
    }
    let peer_id: EndpointId=c.peer_endpoint_id.parse().context("invalid pinned peer endpoint id")?;
    if peer_id==sk.public() { bail!("remote endpoint identity cannot equal local identity"); }
    let mut conf=IrohConfig::new(Reach::DirectOnly);
    conf.secret_key=Some(sk);
    conf.bind_addr=Some(c.bind_ip);
    eprintln!("IRONHOLD_MOQ_STAGE bind role={}", c.role);
    let transport=IrohMeshTransport::bind(conf,&c.local_agent).await?;
    eprintln!("Ironhold MoQ draft16 listening; pinned remote {}",c.peer_endpoint_id);
    let peer=EndpointAddr::new(peer_id).with_ip_addr(c.peer_ip);
    // Between two joining players, dialing from both ends also opens each one's firewall.
    let dial_policy=if c.either {DialPolicy::BothDial} else {DialPolicy::LowerDials};
    let mesh_config=MeshConfig{dial_policy,dial_attempts:24,dial_retry:Duration::from_secs(1),dial_deadline:Some(Duration::from_secs(40)),..MeshConfig::default()};
    eprintln!("IRONHOLD_MOQ_STAGE mesh_start role={}", c.role);
    let (mesh,_events)=MeshSession::start(transport,c.local_agent.clone(),RaceId::new(c.session_id.clone())?,
        vec![PeerBinding{agent:c.peer_agent.clone(),addr:peer}],mesh_config)?;
    let mesh=Arc::new(mesh);
    eprintln!("IRONHOLD_MOQ_STAGE waiting_for_authenticated_peer role={}", c.role);
    if !mesh.wait_for_peers(1,Duration::from_secs(45)).await {
        bail!("no authenticated pinned QUIC/MoQ peer within timeout; peer state: {:?}", mesh.peers());
    }
    eprintln!("IRONHOLD_MOQ_STAGE peer_connected role={} connections={}", c.role, mesh.connection_count());
    // Binding to the pinned Ed25519 EndpointId is enforced within MeshSession.
    // The proof track binds both roles, game version, content hash, session and expiry.
    let mut handshake=mesh.publish(track("ironhold-auth")?,DeliveryMode::ReliableOrdered)?;
    let mut peer_handshake=mesh.subscribe(&c.peer_agent,track("ironhold-auth")?,DeliveryMode::ReliableOrdered)?;
    eprintln!("IRONHOLD_MOQ_STAGE proof_tracks_open role={}", c.role);
    handshake.send(serde_json::to_vec(&proof(&c))?)?;
    eprintln!("IRONHOLD_MOQ_STAGE proof_sent role={}", c.role);
    let remote=tokio::time::timeout(Duration::from_secs(10),peer_handshake.recv()).await
        .context("timed out waiting for peer admission proof over ReliableOrdered MoQ track")??
        .ok_or_else(||anyhow!("peer closed admission proof track"))?;
    if remote.len() > 2048 { bail!("oversized admission proof"); }
    verify_proof(&serde_json::from_slice(&remote)?,&c)?;
    eprintln!("IRONHOLD_MOQ_STAGE peer_proof_verified role={}", c.role);
    let (out_tx,out_rx)=mpsc::channel::<Value>(256);
    let writer=tokio::spawn(stdout_task(out_rx));
    eprintln!("IRONHOLD_MOQ_STAGE subscription_tasks_started role={}", c.role);
    send_json(&out_tx,json!({"kind":"ready","transport":TRANSPORT,"role":c.role,"room":c.room,
        "mode":c.mode,"session_id":c.session_id,"peer_verified":true,"admission_verified":true,
        "admission_type":"manual-pinned-lan"}))?;

    // Peer publishes only its own lanes; incoming objects are validated again
    // against the pinned remote role and session before crossing native IPC.
    let mut subscriptions = Vec::new();
    for lane in ["inputs","snapshots","events","control","receipts"] {
        let wanted=c.either || if c.role=="host" {lane!="snapshots"} else {lane!="inputs"};
        if !wanted {continue;}
        let mode=if ["inputs","snapshots"].contains(&lane) {DeliveryMode::Latest} else {DeliveryMode::ReliableOrdered};
        let mut sub=mesh.subscribe(&c.peer_agent,track(lane)?,mode)?;
        let outbound=out_tx.clone();let cc=c.clone();let lane=lane.to_owned();
        subscriptions.push(tokio::spawn(async move {
            loop {
                match sub.recv().await {
                    Ok(Some(bytes)) => {
                        let validated=decompress(&bytes,&lane).and_then(|p|{
                            if kind_for_packet(&p,&cc,opposite(&cc))? != lane {bail!("wrong lane");} Ok(p)
                        });
                        match validated {
                            Ok(packet)=>{
                                if std::env::var_os("IRONHOLD_MOQ_DEBUG").is_some() {
                                    eprintln!("IRONHOLD_MOQ_PACKET received role={} lane={}", cc.role, lane);
                                }
                                let result=json!({"kind":"received","packet":packet,
                                "session_id":cc.session_id,"peer_verified":true});
                                // The game side can stop reading for a while when the PC is busy.
                                // Skip old positions then, but wait with events, and keep
                                // the lane either way: a lane that ends never comes back.
                                let open=if mode==DeliveryMode::Latest {
                                    !matches!(outbound.try_send(result),Err(mpsc::error::TrySendError::Closed(_)))
                                } else {outbound.send(result).await.is_ok()};
                                if !open {break;} }
                            Err(e)=>{ eprintln!("Rejected remote {lane} packet: {e}"); }
                        }
                    }
                    Ok(None)=>{let _ = outbound.send(json!({"kind":"disconnected"})).await;break;},
                    Err(e)=>{eprintln!("Remote {lane} subscription failed: {e}");
                        let _ = outbound.send(json!({"kind":"disconnected"})).await;break;}
                }
            }
        }));
    }

    // All publisher objects live until the process terminates. No self-echo.
    let own=if c.role=="host" {"snapshots"}else{"inputs"};
    let mut latest=mesh.publish(track(own)?,DeliveryMode::Latest)?;
    let mut other=if c.either {Some(mesh.publish(track(if own=="inputs" {"snapshots"}else{"inputs"})?,DeliveryMode::Latest)?)}else{None};
    let mut events=mesh.publish(track("events")?,DeliveryMode::ReliableOrdered)?;
    let mut control=mesh.publish(track("control")?,DeliveryMode::ReliableOrdered)?;
    let mut receipts=mesh.publish(track("receipts")?,DeliveryMode::ReliableOrdered)?;
    eprintln!("IRONHOLD_MOQ_STAGE game_lanes_published role={}", c.role);
    let lines=FramedRead::new(tokio::io::stdin(),LinesCodec::new_with_max_length(MAX_INPUT_LINE));
    tokio::pin!(lines);
    // Session admission expires: a legitimate authenticated QUIC connection is
    // not permission to run forever. Native restart requires a fresh permit.
    let remaining=c.expires_unix.saturating_sub(now_secs()?);
    let permit_expiry=tokio::time::sleep(Duration::from_secs(remaining));
    tokio::pin!(permit_expiry);
    loop {
        let next=tokio::select! {
            _ = &mut permit_expiry => bail!("manual LAN permit expired"),
            item = lines.next() => item,
        };
        let Some(line)=next else { break; };
        let line=line.context("oversized or invalid native IPC line")?;
        let wrapper:Value=serde_json::from_str(&line)?;
        if text(&wrapper,"kind")!=Some("publish") {bail!("unexpected native IPC command");}
        let packet=wrapper.get("packet").ok_or_else(||anyhow!("missing native packet"))?;
        let lane=kind_for_packet(packet,&c,&c.role)?;
        let data=compress(packet,lane)?;
        if std::env::var_os("IRONHOLD_MOQ_DEBUG").is_some() {
            eprintln!("IRONHOLD_MOQ_PACKET published role={} lane={} bytes={}", c.role, lane, data.len());
        }
        match lane {
            "inputs"|"snapshots" if lane==own=>{latest.send(data)?;},
            "inputs"|"snapshots"=>{other.as_mut().ok_or_else(||anyhow!("lane not open"))?.send(data)?;},
            "events"=>{events.send(data)?;},
            "control"=>{control.send(data)?;},
            "receipts"=>{receipts.send(data)?;},
            _=>bail!("invalid outgoing lane"),
        }
    }
    send_json(&out_tx,json!({"kind":"disconnected"})).ok();
    for task in subscriptions {task.abort();}
    if let Ok(mesh) = Arc::try_unwrap(mesh) { mesh.close().await; }
    drop(out_tx);
    writer.await??;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    fn config() -> Config {
        Config {role:"host".into(),room:"room1".into(),mode:"coop".into(),session_id:"abc123".into(),
            local_agent:"uhCAk-ironhold-host".into(),peer_agent:"uhCAk-ironhold-client".into(),
            peer_endpoint_id:"not-used".into(),peer_ip:"127.0.0.1:1234".parse().unwrap(),
            bind_ip:"127.0.0.1:1235".parse().unwrap(),key_file:"/no/file".into(),
            content_sha256:"f".repeat(64),expires_unix:now_secs().unwrap()+3600,either:false}
    }
    #[test]
    fn packet_gating() {
        let c=config(); let msg=json!({"type":"snapshot","room":c.room,"mode":c.mode,"role":c.role,"snapshot":{"tick":1}});
        let p=json!({"version":2,"game":GAME,"room":c.room,"mode":c.mode,"role":c.role,
            "session_id":c.session_id,"track":packet_track(&c,"host","snapshots"),"payload":msg.to_string()});
        assert_eq!(kind_for_packet(&p,&c,"host").unwrap(),"snapshots");
        let z=compress(&p,"snapshots").unwrap();
        assert_eq!(decompress(&z,"snapshots").unwrap(),p);
        let mut spoof=p.clone();spoof["track"]=json!("operation-ironhold/v2/room1/coop/host/events");
        assert!(kind_for_packet(&spoof,&c,"host").is_err());
    }
    #[test]
    fn expired_or_overlong_permits_fail_closed() {
        let mut c=config();
        c.expires_unix=now_secs().unwrap().saturating_sub(1);
        assert!(validate_config(&c).is_err());
        c.expires_unix=now_secs().unwrap()+25*3600;
        assert!(validate_config(&c).is_err());
    }
    #[test]
    fn only_specific_home_addresses() {
        let with=|peer:&str,bind:&str|{let mut c=config();c.peer_ip=peer.parse().unwrap();c.bind_ip=bind.parse().unwrap();validate_config(&c)};
        for ip in ["192.168.1.5","10.0.0.2","172.20.0.9","100.101.1.1","25.3.4.5","26.3.4.5"] { assert!(with(&format!("{ip}:47443"),&format!("{ip}:47444")).is_ok(),"{ip}"); }
        assert!(with("8.8.8.8:47443","192.168.1.5:47443").is_err());
        assert!(with("192.168.1.5:47443","8.8.8.8:47443").is_err());
        assert!(with("192.168.1.5:47443","0.0.0.0:47443").is_err());
        assert!(with("192.168.1.5:47443","[2001:db8::1]:47443").is_err());
    }
    #[test]
    fn rejects_spoofed_snapshot_role() {
        let c=config();
        let msg=json!({"type":"snapshot","room":c.room,"mode":c.mode,"role":"client","snapshot":{"tick":1}});
        let packet=json!({"version":2,"game":GAME,"room":c.room,"mode":c.mode,"role":"client",
            "session_id":c.session_id,"track":packet_track(&c,"client","snapshots"),"payload":msg.to_string()});
        assert!(kind_for_packet(&packet,&c,"client").is_err());
    }
    #[test]
    fn either_end_may_host_only_when_the_config_says_so() {
        let mut c=config();c.role="client".into();
        let packet=|kind:&str,lane:&str,role:&str|{let msg=json!({"type":kind,"room":"room1","mode":"coop","role":role});
            json!({"version":2,"game":GAME,"room":"room1","mode":"coop","role":role,"session_id":"abc123",
                "track":packet_track(&config(),role,lane),"payload":msg.to_string()})};
        assert!(kind_for_packet(&packet("snapshot","snapshots","host"),&c,"client").is_err());
        assert!(kind_for_packet(&packet("peer","control","client"),&c,"client").is_err());
        c.either=true;
        assert_eq!(kind_for_packet(&packet("snapshot","snapshots","host"),&c,"client").unwrap(),"snapshots");
        assert_eq!(kind_for_packet(&packet("input","inputs","client"),&c,"client").unwrap(),"inputs");
        assert_eq!(kind_for_packet(&packet("peer","control","client"),&c,"client").unwrap(),"control");
        assert!(kind_for_packet(&packet("snapshot","snapshots","client"),&c,"client").is_err());
        let mut proven=proof(&c);proven["role"]=json!("host");proven["local_agent"]=json!(c.peer_agent);proven["peer_agent"]=json!(c.local_agent);
        assert!(verify_proof(&proven,&c).is_ok());
        proven["either"]=json!(false);assert!(verify_proof(&proven,&c).is_err());
    }
    #[test]
    fn pinned_proof() {
        let c=config();assert!(verify_proof(&proof(&c),&c).is_err());
        let mut remote=proof(&c);remote["role"]=json!("client");
        remote["local_agent"]=json!(c.peer_agent);remote["peer_agent"]=json!(c.local_agent);
        assert!(verify_proof(&remote,&c).is_ok());
        remote["content_sha256"]=json!("faked");assert!(verify_proof(&remote,&c).is_err());
    }
}
