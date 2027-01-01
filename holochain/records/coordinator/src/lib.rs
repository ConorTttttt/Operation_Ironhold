//! What the game asks for. It calls `sign_match` and `start_match` before a
//! match and `report_match` after it, and nothing in between.

use hdk::prelude::*;
use ironhold_records_integrity::*;
use std::collections::BTreeMap;

fn refuse<T>(why: impl Into<String>) -> ExternResult<T> {
    Err(wasm_error!(WasmErrorInner::Guest(why.into())))
}

fn accept(checked: Result<(), String>) -> ExternResult<()> {
    checked.or_else(refuse)
}

#[hdk_extern]
pub fn my_key() -> ExternResult<AgentPubKey> {
    Ok(agent_info()?.agent_initial_pubkey)
}

// ---- Who a player is elsewhere ----

/// Somebody who shows me their record could name a better player's key as theirs.
/// So the key itself signs whose it is.
fn owner_part(owner: &AgentPubKey) -> (&'static str, &AgentPubKey) {
    ("ironhold-owner-1", owner)
}

/// Signs that my key here belongs to whoever has the key `owner` in another
/// network. Nothing is written: only those who are sent the signature learn it.
#[hdk_extern]
pub fn sign_owner(owner: AgentPubKey) -> ExternResult<Signature> {
    sign(my_key(())?, owner_part(&owner))
}

#[derive(Serialize, Deserialize, Debug)]
pub struct OwnerClaim {
    pub player: AgentPubKey,
    pub owner: AgentPubKey,
    pub signature: Signature,
}

#[hdk_extern]
pub fn check_owner(claim: OwnerClaim) -> ExternResult<bool> {
    verify_signature(claim.player, claim.signature, owner_part(&claim.owner))
}

// ---- Profile ----

/// `local` reads what this PC already has, without waiting for others.
#[derive(Serialize, Deserialize, Debug)]
pub struct ReadPlayer {
    pub player: AgentPubKey,
    pub local: bool,
}

#[derive(Clone, Copy)]
struct Reader {
    local: bool,
}

impl Reader {
    fn links(self, base: impl Into<AnyLinkableHash>, kind: LinkTypes) -> ExternResult<Vec<Link>> {
        let strategy = if self.local {
            GetStrategy::Local
        } else {
            GetStrategy::Network
        };
        get_links(LinkQuery::try_new(base, kind)?, strategy)
    }

    fn record(self, hash: impl Into<AnyDhtHash>) -> ExternResult<Option<Record>> {
        get(
            hash.into(),
            if self.local {
                GetOptions::local()
            } else {
                GetOptions::network()
            },
        )
    }

    /// The entry of a record that may still be on its way here.
    fn entry<T: TryFrom<Record>>(self, hash: impl Into<AnyDhtHash>) -> ExternResult<Option<T>> {
        Ok(self.record(hash)?.and_then(|r| T::try_from(r).ok()))
    }
}

const HERE: Reader = Reader { local: true };

#[hdk_extern]
pub fn set_profile(profile: Profile) -> ExternResult<()> {
    accept(profile.check())?;
    let me = my_key(())?;
    let old = HERE.links(me.clone(), LinkTypes::PlayerToProfile)?;
    let hash = create_entry(EntryTypes::Profile(profile))?;
    create_link(me, hash, LinkTypes::PlayerToProfile, ())?;
    unlink(old)
}

/// Stops showing the profile. PCs that already have it may keep a copy.
#[hdk_extern]
pub fn clear_profile() -> ExternResult<()> {
    unlink(HERE.links(my_key(())?, LinkTypes::PlayerToProfile)?)
}

fn unlink(links: Vec<Link>) -> ExternResult<()> {
    for link in links {
        delete_link(link.create_link_hash, GetOptions::local())?;
    }
    Ok(())
}

#[hdk_extern]
pub fn get_profile(input: ReadPlayer) -> ExternResult<Option<Profile>> {
    let read = Reader { local: input.local };
    let mut links = read.links(input.player, LinkTypes::PlayerToProfile)?;
    links.sort_by_key(|l| std::cmp::Reverse(l.timestamp));
    for link in links {
        let Some(hash) = link.target.into_action_hash() else {
            continue;
        };
        if let Some(profile) = read.entry(hash)? {
            return Ok(Some(profile));
        }
    }
    Ok(None)
}

// ---- Before a match ----

/// Agrees to play. The game sends the signature to whoever collects them.
#[hdk_extern]
pub fn sign_match(terms: MatchTerms) -> ExternResult<Signature> {
    accept(terms.check())?;
    let me = my_key(())?;
    if terms.seat(&me).is_none() {
        return refuse("you are not a player of this match");
    }
    let off = sys_time()?
        .as_micros()
        .saturating_sub(terms.started_at.as_micros());
    if off.saturating_abs() > CLOCK_SKEW_MICROS {
        return refuse("this match does not start now, or the clock of one PC is wrong");
    }
    sign(me, signed_part(&terms))
}

/// Records a match that everyone signed. Each player's game does this before
/// play, so the record exists even if one of them never comes back.
#[hdk_extern]
pub fn start_match(start: MatchStart) -> ExternResult<EntryHash> {
    accept(check_start(&start)?)?;
    let me = my_key(())?;
    let hash = hash_entry(&start)?;
    let link = |player: &AgentPubKey| {
        create_link(player.clone(), hash.clone(), LinkTypes::PlayerToMatch, ())
    };
    if linked(&me, &hash)? {
        return Ok(hash);
    }
    create_entry(EntryTypes::MatchStart(start.clone()))?;
    link(&me)?;
    // One player lists the match for the others as well.
    if start.terms.seat(&me) == Some(0) {
        for player in &start.terms.players[1..] {
            link(player)?;
        }
    }
    Ok(hash)
}

fn linked(player: &AgentPubKey, start: &EntryHash) -> ExternResult<bool> {
    let target = AnyLinkableHash::from(start.clone());
    let links = HERE.links(player.clone(), LinkTypes::PlayerToMatch)?;
    Ok(links.iter().any(|l| l.target == target))
}

// ---- After a match ----

/// Signs how the match ended. A player's first report is the one that counts.
/// Reporting the same again changes nothing.
#[hdk_extern]
pub fn report_match(report: MatchReport) -> ExternResult<PlayedMatch> {
    let me = my_key(())?;
    let Some(start) = HERE.entry::<MatchStart>(report.match_hash.clone())? else {
        return refuse("this PC does not know that match yet");
    };
    let Some(seat) = start.terms.seat(&me) else {
        return refuse("you are not a player of this match");
    };
    accept(report.check(&start.terms, seat))?;

    let hash = report.match_hash.clone();
    match &played(HERE, vec![(hash.clone(), start.clone())])?.reports[seat] {
        Some(earlier) if *earlier != report.result => {
            return refuse("you already reported another result for this match");
        }
        Some(_) => {}
        None => {
            let action = create_entry(EntryTypes::MatchReport(report))?;
            create_link(hash.clone(), action, LinkTypes::MatchToReport, ())?;
            // The host lists the match for everyone, unless their game was changed.
            for player in &start.terms.players {
                if !linked(player, &hash)? {
                    create_link(player.clone(), hash.clone(), LinkTypes::PlayerToMatch, ())?;
                }
            }
        }
    }
    played(HERE, vec![(hash, start)])
}

// ---- History and records ----

#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MatchStatus {
    /// All players reported the same result. Only these count.
    Confirmed,
    /// All players agree that there is no result.
    CutShort,
    /// Two players reported different results.
    Disputed,
    /// Somebody has not reported, for example because they left.
    Unconfirmed,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct PlayedMatch {
    pub match_hash: EntryHash,
    pub terms: MatchTerms,
    pub status: MatchStatus,
    /// What each player reported, in the order of the players.
    pub reports: Vec<Option<MatchResult>>,
    /// What each player says they made their own kills with.
    pub guns: Vec<Vec<GunKills>>,
    /// How it went for each player. Empty unless the match is confirmed.
    pub outcomes: Vec<Outcome>,
}

/// Puts a match together from its start and the reports on it. Several starts
/// with the same terms are one match, or a match could be counted twice.
fn played(read: Reader, starts: Vec<(EntryHash, MatchStart)>) -> ExternResult<PlayedMatch> {
    let Some((match_hash, MatchStart { terms, .. })) = starts.first().cloned() else {
        return refuse("a match needs a start");
    };
    let mut first: Vec<Option<(u32, MatchReport)>> = vec![None; terms.players.len()];
    for (hash, _) in &starts {
        for link in read.links(hash.clone(), LinkTypes::MatchToReport)? {
            let Some(target) = link.target.into_action_hash() else {
                continue;
            };
            let Some(record) = read.record(target)? else {
                continue;
            };
            let Some(seat) = terms.seat(record.action().author()) else {
                continue;
            };
            let order = record.action().action_seq();
            let Ok(report) = MatchReport::try_from(record) else {
                continue;
            };
            // The order on the player's own chain. They cannot change it afterwards.
            if first[seat]
                .as_ref()
                .is_none_or(|(earlier, _)| order < *earlier)
            {
                first[seat] = Some((order, report));
            }
        }
    }
    let (reports, guns): (Vec<_>, Vec<_>) = first
        .into_iter()
        .map(|r| match r {
            Some((_, report)) => (Some(report.result), report.guns),
            None => (None, vec![]),
        })
        .unzip();
    let mut given = reports.iter().flatten();
    let agreed = given
        .next()
        .filter(|r| reports.iter().flatten().all(|o| o == *r));
    let status = match agreed {
        None if reports.iter().any(Option::is_some) => MatchStatus::Disputed,
        None => MatchStatus::Unconfirmed,
        Some(_) if reports.contains(&None) => MatchStatus::Unconfirmed,
        Some(r) if r.ending == Ending::CutShort => MatchStatus::CutShort,
        Some(_) => MatchStatus::Confirmed,
    };
    let outcomes = match (status, agreed) {
        (MatchStatus::Confirmed, Some(r)) => (0..terms.players.len())
            .filter_map(|seat| r.outcome(&terms, seat))
            .collect(),
        _ => vec![],
    };
    Ok(PlayedMatch {
        match_hash,
        terms,
        status,
        reports,
        guns,
        outcomes,
    })
}

/// All starts that list a player, those of one match together, newest first.
fn starts_of(read: Reader, player: AgentPubKey) -> ExternResult<Vec<Vec<(EntryHash, MatchStart)>>> {
    let mut matches: BTreeMap<_, Vec<(EntryHash, MatchStart)>> = BTreeMap::new();
    let mut hashes: Vec<EntryHash> = read
        .links(player, LinkTypes::PlayerToMatch)?
        .into_iter()
        .filter_map(|l| l.target.into_entry_hash())
        .collect();
    hashes.sort();
    hashes.dedup();
    for hash in hashes {
        if let Some(start) = read.entry::<MatchStart>(hash.clone())? {
            // One match is one id from one host. If they used it for two, the terms differ.
            let t = &start.terms;
            let key = (
                t.started_at,
                t.match_id.clone(),
                t.players.clone(),
                t.mode.clone(),
                t.kind,
                t.teams.clone(),
                t.game_version.clone(),
            );
            matches.entry(key).or_default().push((hash, start));
        }
    }
    Ok(matches.into_values().rev().collect())
}

#[derive(Serialize, Deserialize, Debug)]
pub struct ReadMatches {
    pub player: AgentPubKey,
    pub limit: usize,
    pub local: bool,
}

/// A player's matches, newest first. One that still lacks this player's own
/// report shows None in their place, so the game can ask for it.
#[hdk_extern]
pub fn get_matches(input: ReadMatches) -> ExternResult<Vec<PlayedMatch>> {
    let read = Reader { local: input.local };
    let starts = starts_of(read, input.player)?;
    starts
        .into_iter()
        .take(input.limit)
        .map(|s| played(read, s))
        .collect()
}

#[derive(Serialize, Deserialize, Debug, Clone, PartialEq, Eq)]
pub struct ModeRecord {
    pub mode: String,
    pub kind: Kind,
    pub won: u32,
    pub drew: u32,
    pub lost: u32,
    /// Played to the end, in a mode that nobody wins or loses.
    pub finished: u32,
    pub kills: u32,
    /// The most points that this player's side ever had.
    pub best: u32,
}

/// Only confirmed matches are in `modes`. The rest is counted beside them, so
/// that somebody who often leaves or disagrees can be seen to.
#[derive(Serialize, Deserialize, Debug, Clone, Default, PartialEq, Eq)]
pub struct PlayerRecord {
    pub modes: Vec<ModeRecord>,
    /// Kills with each gun in the confirmed matches, the favourite first.
    pub guns: Vec<GunKills>,
    pub cut_short: u32,
    pub disputed: u32,
    pub unconfirmed: u32,
    /// Of the unconfirmed ones, those where others reported and this player did not.
    pub missing_reports: u32,
}

#[hdk_extern]
pub fn get_record(input: ReadPlayer) -> ExternResult<PlayerRecord> {
    let read = Reader { local: input.local };
    let mut record = PlayerRecord::default();
    let mut modes: BTreeMap<(Kind, String), ModeRecord> = BTreeMap::new();
    let mut guns: BTreeMap<String, u32> = BTreeMap::new();
    for starts in starts_of(read, input.player.clone())? {
        let m = played(read, starts)?;
        let Some(seat) = m.terms.seat(&input.player) else {
            continue;
        };
        match m.status {
            MatchStatus::CutShort => record.cut_short += 1,
            MatchStatus::Disputed => record.disputed += 1,
            MatchStatus::Unconfirmed => {
                record.unconfirmed += 1;
                if m.reports[seat].is_none() && m.reports.iter().any(Option::is_some) {
                    record.missing_reports += 1;
                }
            }
            MatchStatus::Confirmed => {
                let MatchTerms { mode, kind, .. } = m.terms;
                let row = modes.entry((kind, mode.clone())).or_insert(ModeRecord {
                    mode,
                    kind,
                    won: 0,
                    drew: 0,
                    lost: 0,
                    finished: 0,
                    kills: 0,
                    best: 0,
                });
                match m.outcomes[seat] {
                    Outcome::Won => row.won += 1,
                    Outcome::Drew => row.drew += 1,
                    Outcome::Lost => row.lost += 1,
                    Outcome::Finished => row.finished += 1,
                }
                if let Some(result) = &m.reports[seat] {
                    row.kills += result.kills[seat];
                    row.best = row.best.max(result.points[seat]);
                }
                for GunKills { gun, kills } in &m.guns[seat] {
                    *guns.entry(gun.clone()).or_default() += kills;
                }
            }
        }
    }
    record.modes = modes.into_values().collect();
    record.guns = guns
        .into_iter()
        .map(|(gun, kills)| GunKills { gun, kills })
        .collect();
    record.guns.sort_by_key(|g| std::cmp::Reverse(g.kills));
    Ok(record)
}
