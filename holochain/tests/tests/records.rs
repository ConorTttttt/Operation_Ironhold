//! Every player here is a Holochain conductor of its own, as on their own PC.
//! Build the DNA first, with `build.sh`.

use holochain::prelude::*;
use holochain::sweettest::*;
use ironhold_records_integrity::{
    signed_part, Ending, GunKills, Kind, MatchReport, MatchResult, MatchStart, MatchTerms, Outcome,
    Profile,
};
use std::path::Path;

// What the coordinator answers. A copy, as the game's own code will have one.
#[derive(Serialize, Deserialize, Debug, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
enum Status {
    Confirmed,
    CutShort,
    Disputed,
    Unconfirmed,
}
#[derive(Serialize, Deserialize, Debug, Clone)]
struct Played {
    match_hash: EntryHash,
    terms: MatchTerms,
    status: Status,
    reports: Vec<Option<MatchResult>>,
    guns: Vec<Vec<GunKills>>,
    outcomes: Vec<Outcome>,
}
#[derive(Serialize, Deserialize, Debug)]
struct Row {
    mode: String,
    kind: Kind,
    won: u32,
    drew: u32,
    lost: u32,
    finished: u32,
    kills: u32,
    best: u32,
}
#[derive(Serialize, Deserialize, Debug)]
struct Record {
    modes: Vec<Row>,
    guns: Vec<GunKills>,
    cut_short: u32,
    disputed: u32,
    unconfirmed: u32,
    missing_reports: u32,
}
#[derive(Serialize, Deserialize, Debug)]
struct ReadPlayer {
    player: AgentPubKey,
    local: bool,
}
#[derive(Serialize, Deserialize, Debug)]
struct ReadMatches {
    player: AgentPubKey,
    limit: usize,
    local: bool,
}
#[derive(Serialize, Deserialize, Debug)]
struct WriteLink {
    base: AnyLinkableHash,
    target: AnyLinkableHash,
    kind: u8,
    tag: Vec<u8>,
}
#[derive(Serialize, Deserialize, Debug)]
struct Change {
    action: ActionHash,
    profile: Profile,
}

struct Players {
    pcs: SweetConductorBatch,
    cells: Vec<SweetCell>,
}

impl Players {
    async fn join(count: usize) -> Self {
        holochain_trace::test_run();
        let file = Path::new(env!("CARGO_MANIFEST_DIR")).join("../records/forge/forge.dna");
        let dna = SweetDnaFile::from_bundle(&file)
            .await
            .expect("run build.sh first");
        let mut pcs = SweetConductorBatch::standard(count).await;
        let apps = pcs.setup_app("records", [&dna]).await.unwrap();
        let cells = apps.cells_flattened();
        pcs.exchange_peer_info().await;
        Self { pcs, cells }
    }

    fn key(&self, i: usize) -> AgentPubKey {
        self.cells[i].agent_pubkey().clone()
    }

    async fn call<I, O>(&self, i: usize, name: &str, input: I) -> O
    where
        I: Serialize + std::fmt::Debug,
        O: serde::de::DeserializeOwned + std::fmt::Debug,
    {
        self.pcs[i]
            .call(&self.cells[i].zome("records"), name, input)
            .await
    }

    /// Why a call was refused.
    async fn refused<I>(&self, i: usize, zome: &str, name: &str, input: I) -> String
    where
        I: Serialize + std::fmt::Debug,
    {
        let answer: Result<ExternIO, _> = self.pcs[i]
            .call_fallible(&self.cells[i].zome(zome), name, input)
            .await;
        format!(
            "{:?}",
            answer.expect_err(&format!("{name} should be refused"))
        )
    }

    async fn forge<I: Serialize + std::fmt::Debug>(
        &self,
        i: usize,
        name: &str,
        input: I,
    ) -> ActionHash {
        self.pcs[i]
            .call(&self.cells[i].zome("forge"), name, input)
            .await
    }

    async fn sync(&self) {
        await_consistency(&self.cells).await.unwrap();
    }

    fn terms(&self, mode: &str, seats: &[usize], teams: &[u8]) -> MatchTerms {
        let now = Timestamp::now();
        MatchTerms {
            match_id: format!("{:032x}", now.as_micros()),
            mode: mode.into(),
            kind: match mode {
                "coop" | "survival" => Kind::Together,
                _ => Kind::Versus,
            },
            game_version: "4.7.1".into(),
            started_at: now,
            players: seats.iter().map(|i| self.key(*i)).collect(),
            teams: teams.into(),
        }
    }

    async fn sign(&self, terms: &MatchTerms, seats: &[usize]) -> MatchStart {
        let mut signatures = vec![];
        for i in seats {
            signatures.push(self.call(*i, "sign_match", terms.clone()).await);
        }
        MatchStart {
            terms: terms.clone(),
            signatures,
        }
    }

    /// Everybody signs, and everybody's game records the start.
    async fn start(&self, mode: &str, seats: &[usize], teams: &[u8]) -> EntryHash {
        let start = self.sign(&self.terms(mode, seats, teams), seats).await;
        let mut hash = None;
        for i in seats {
            hash = Some(self.call(*i, "start_match", start.clone()).await);
        }
        hash.unwrap()
    }

    async fn report(&self, i: usize, hash: &EntryHash, ending: Ending, kills: &[u32]) -> Played {
        self.report_points(i, hash, ending, kills, kills).await
    }

    async fn report_points(
        &self,
        i: usize,
        hash: &EntryHash,
        ending: Ending,
        kills: &[u32],
        points: &[u32],
    ) -> Played {
        let mut report = report(hash, ending, kills);
        report.result.points = points.into();
        self.call(i, "report_match", report).await
    }

    async fn matches(&self, reader: usize, of: usize) -> Vec<Played> {
        let input = ReadMatches {
            player: self.key(of),
            limit: 50,
            local: true,
        };
        self.call(reader, "get_matches", input).await
    }

    async fn record(&self, reader: usize, of: usize) -> Record {
        self.call(
            reader,
            "get_record",
            ReadPlayer {
                player: self.key(of),
                local: true,
            },
        )
        .await
    }

    async fn profile(&self, reader: usize, of: usize) -> Option<Profile> {
        self.call(
            reader,
            "get_profile",
            ReadPlayer {
                player: self.key(of),
                local: true,
            },
        )
        .await
    }
}

/// Of a mode in which every kill is a point.
fn report(hash: &EntryHash, ending: Ending, kills: &[u32]) -> MatchReport {
    MatchReport {
        match_hash: hash.clone(),
        result: MatchResult {
            ending,
            kills: kills.into(),
            points: kills.into(),
        },
        guns: vec![],
    }
}

fn guns(list: &[(&str, u32)]) -> Vec<GunKills> {
    let one = |(gun, kills): &(&str, u32)| GunKills {
        gun: gun.to_string(),
        kills: *kills,
    };
    list.iter().map(one).collect()
}

#[derive(Serialize, Deserialize, Debug, Clone)]
struct OwnerClaim {
    player: AgentPubKey,
    owner: AgentPubKey,
    signature: Signature,
}

fn named(nickname: &str) -> Profile {
    Profile {
        nickname: nickname.into(),
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn a_duel_that_both_players_report_counts_for_everyone_who_looks() {
    let p = Players::join(3).await;
    let spectator = 2;
    let () = p.call(0, "set_profile", named("Old name")).await;
    let () = p.call(0, "set_profile", named("Rowan")).await;

    let hash = p.start("duel", &[0, 1], &[]).await;
    let first = p.report(0, &hash, Ending::Finished, &[10, 7]).await;
    assert_eq!(first.status, Status::Unconfirmed);
    p.report(1, &hash, Ending::Finished, &[10, 7]).await;
    p.sync().await;

    assert_eq!(p.profile(spectator, 0).await, Some(named("Rowan")));
    assert_eq!(p.profile(spectator, 1).await, None);
    let seen = p.matches(spectator, 1).await;
    assert_eq!(seen.len(), 1);
    assert_eq!(seen[0].status, Status::Confirmed);
    assert_eq!(seen[0].outcomes, [Outcome::Won, Outcome::Lost]);
    for (of, won, lost, kills) in [(0, 1, 0, 10), (1, 0, 1, 7)] {
        let record = p.record(spectator, of).await;
        assert_eq!(record.modes.len(), 1);
        let row = &record.modes[0];
        assert_eq!(
            (
                row.mode.as_str(),
                row.won,
                row.drew,
                row.lost,
                row.kills,
                row.best
            ),
            ("duel", won, 0, lost, kills, kills)
        );
        assert_eq!((record.unconfirmed, record.disputed), (0, 0));
    }

    // Again changes nothing, and nobody can take their word back.
    p.report(1, &hash, Ending::Finished, &[10, 7]).await;
    let changed = report(&hash, Ending::Finished, &[7, 10]);
    let why = p
        .refused(1, "records", "report_match", changed.clone())
        .await;
    assert!(why.contains("already reported another result"), "{why}");
    // Not even with a changed game: the first report is the one that counts.
    let second = p.forge(1, "write_report", changed).await;
    let link = WriteLink {
        base: hash.into(),
        target: second.into(),
        kind: 2,
        tag: vec![],
    };
    p.forge(1, "write_link", link).await;
    let () = p.call(0, "clear_profile", ()).await;
    p.sync().await;
    assert_eq!(p.matches(spectator, 0).await[0].status, Status::Confirmed);
    assert_eq!(p.record(spectator, 1).await.modes[0].lost, 1);
    assert_eq!(p.profile(spectator, 0).await, None);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_career_shows_the_favourite_guns_and_whose_it_is() {
    let p = Players::join(2).await;
    let mine = [
        ([10, 2], guns(&[("rifle", 4), ("sa8", 6)])),
        ([5, 10], guns(&[("rifle", 5)])),
    ];
    for (kills, own) in mine {
        let hash = p.start("duel", &[0, 1], &[]).await;
        let mut with_guns = report(&hash, Ending::Finished, &kills);
        with_guns.guns = own;
        let _: Played = p.call(0, "report_match", with_guns).await;
        // The other game does not say what its player used, and still agrees.
        let done = p.report(1, &hash, Ending::Finished, &kills).await;
        p.sync().await;
        assert_eq!(p.matches(1, 0).await[0].status, Status::Confirmed);
        assert_eq!(done.guns.len(), 2);
    }
    // One that only one player reported does not count, for guns either.
    let open = p.start("duel", &[0, 1], &[]).await;
    let mut alone = report(&open, Ending::Finished, &[9, 0]);
    alone.guns = guns(&[("pistol", 9)]);
    let _: Played = p.call(0, "report_match", alone).await;
    p.sync().await;
    assert_eq!(p.record(1, 0).await.guns, guns(&[("rifle", 9), ("sa8", 6)]));
    assert!(p.record(0, 1).await.guns.is_empty());

    // More than the kills that both agreed on.
    let mut boast = report(&open, Ending::Finished, &[9, 0]);
    boast.guns = guns(&[("rifle", 10)]);
    let why = p.refused(0, "forge", "write_report", boast).await;
    assert!(why.contains("do not fit the player's kills"), "{why}");

    // My key signs who I am in the lobby, and nobody else can use that.
    let lobby_key = |n: u8| AgentPubKey::from_raw_36(vec![n; 36]);
    let signature = p.call(0, "sign_owner", lobby_key(1)).await;
    let claim = OwnerClaim {
        player: p.key(0),
        owner: lobby_key(1),
        signature,
    };
    let holds = |c: OwnerClaim| p.call::<_, bool>(1, "check_owner", c);
    assert!(holds(claim.clone()).await);
    let other_owner = OwnerClaim {
        owner: lobby_key(2),
        ..claim.clone()
    };
    assert!(!holds(other_owner).await);
    let other_player = OwnerClaim {
        player: p.key(1),
        ..claim
    };
    assert!(!holds(other_player).await);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_match_waits_for_a_player_who_dropped_out() {
    let mut p = Players::join(4).await;
    let hash = p.start("teams", &[0, 1, 2, 3], &[0, 1, 0, 1]).await;
    p.sync().await;

    // The fourth PC goes off in the middle of the match.
    p.pcs[3].shutdown().await;
    let (kills, points) = ([11, 3, 9, 4], [20, 7, 20, 7]);
    for i in 0..3 {
        p.report_points(i, &hash, Ending::Finished, &kills, &points)
            .await;
    }
    await_consistency(&p.cells[..3]).await.unwrap();
    let left = p.record(0, 3).await;
    assert_eq!(
        (left.unconfirmed, left.missing_reports, left.modes.len()),
        (1, 1, 0)
    );
    let stayed = p.record(1, 0).await;
    assert_eq!(
        (
            stayed.unconfirmed,
            stayed.missing_reports,
            stayed.modes.len()
        ),
        (1, 0, 0)
    );

    // It comes back, finds the match without its own report, and signs it.
    p.pcs[3].startup().await;
    p.pcs.exchange_peer_info().await;
    p.sync().await;
    let open = &p.matches(3, 3).await[0];
    assert!(open.reports[3].is_none());
    let result = open.reports[0].clone().unwrap();
    assert_eq!(
        p.report_points(3, &hash, result.ending, &result.kills, &result.points)
            .await
            .status,
        Status::Confirmed
    );
    p.sync().await;
    assert_eq!(p.record(0, 0).await.modes[0].won, 1);
    assert_eq!(p.record(0, 2).await.modes[0].won, 1);
    let back = p.record(0, 3).await;
    assert_eq!(
        (back.unconfirmed, back.modes[0].lost, back.modes[0].kills),
        (0, 1, 4)
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn every_kind_and_ending() {
    let p = Players::join(3).await;
    let all = [0, 1, 2];

    let ffa = p.start("free_for_all", &all, &[]).await;
    for i in all {
        p.report(i, &ffa, Ending::Finished, &[6, 6, 2]).await;
    }
    let gun_game = p.start("gun_game", &[1, 0], &[]).await;
    for i in [0, 1] {
        p.report(i, &gun_game, Ending::Finished, &[8, 5]).await;
    }
    let coop = p.start("coop", &[0, 1], &[]).await;
    for i in [0, 1] {
        p.report_points(i, &coop, Ending::Cleared, &[4, 6], &[10, 10])
            .await;
    }
    // Nobody wins or loses in Survival, and the best wave stays.
    let mut survival = vec![];
    for wave in [9, 4] {
        let hash = p.start("survival", &all, &[]).await;
        for i in all {
            p.report_points(i, &hash, Ending::Finished, &[3, 8, 1], &[wave; 3])
                .await;
        }
        survival.push(hash);
    }
    // Won by holding the point, with fewer kills.
    let hold = p.start("hold", &all, &[0, 1, 1]).await;
    for i in all {
        p.report_points(i, &hold, Ending::Finished, &[2, 9, 9], &[100, 31, 31])
            .await;
    }
    let cut_short = p.start("duel", &[0, 1], &[]).await;
    for i in [0, 1] {
        p.report(i, &cut_short, Ending::CutShort, &[]).await;
    }
    let disputed = p.start("duel", &[0, 1], &[]).await;
    p.report(0, &disputed, Ending::Finished, &[10, 9]).await;
    p.report(1, &disputed, Ending::Finished, &[9, 10]).await;
    p.sync().await;

    let record = p.record(2, 0).await;
    let rows: Vec<_> = record
        .modes
        .iter()
        .map(|r| {
            let counts = [r.won, r.drew, r.lost, r.finished, r.kills, r.best];
            (r.kind, r.mode.as_str(), counts)
        })
        .collect();
    assert_eq!(
        rows,
        [
            (Kind::Versus, "free_for_all", [0, 1, 0, 0, 6, 6]),
            (Kind::Versus, "gun_game", [0, 0, 1, 0, 5, 5]),
            (Kind::Versus, "hold", [1, 0, 0, 0, 2, 100]),
            (Kind::Together, "coop", [1, 0, 0, 0, 4, 10]),
            (Kind::Together, "survival", [0, 0, 0, 2, 6, 9])
        ]
    );
    assert_eq!(
        (record.cut_short, record.disputed, record.unconfirmed),
        (1, 1, 0)
    );
    let newest: Vec<_> = p
        .matches(2, 0)
        .await
        .into_iter()
        .map(|m| m.match_hash)
        .collect();
    let [first, second] = &survival[..] else {
        panic!("two matches")
    };
    let all_of_them = [
        &disputed, &cut_short, &hold, second, first, &coop, &gun_game, &ffa,
    ];
    assert_eq!(newest.iter().collect::<Vec<_>>(), all_of_them);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_changed_game_cannot_make_things_up() {
    let p = Players::join(3).await;
    let (me, them, outsider) = (0, 1, 2);
    let no = |why: String, reason: &str| assert!(why.contains(reason), "{why}");

    // A match that the other player did not sign, or signed with other terms.
    let mut terms = p.terms("duel", &[me, them], &[]);
    let mine: Signature = p.call(me, "sign_match", terms.clone()).await;
    let alone = MatchStart {
        terms: terms.clone(),
        signatures: vec![mine.clone(), mine.clone()],
    };
    no(
        p.refused(me, "forge", "write_start", alone.clone()).await,
        "did not sign this match",
    );
    no(
        p.refused(me, "records", "start_match", alone).await,
        "did not sign this match",
    );
    let missing = MatchStart {
        terms: terms.clone(),
        signatures: vec![mine],
    };
    no(
        p.refused(me, "forge", "write_start", missing).await,
        "signature of every player",
    );
    let good = p.sign(&terms, &[me, them]).await;
    let mut other_terms = good.clone();
    other_terms.terms.mode = "gun_game".into();
    no(
        p.refused(me, "forge", "write_start", other_terms).await,
        "did not sign this match",
    );

    // Nobody signs for a match without them, or for one at another time.
    no(
        p.refused(outsider, "records", "sign_match", terms.clone())
            .await,
        "not a player",
    );
    terms.started_at = Timestamp::from_micros(terms.started_at.as_micros() - 3_600_000_000);
    no(
        p.refused(me, "records", "sign_match", terms).await,
        "does not start now",
    );

    // Outsiders cannot record or report it.
    no(
        p.refused(outsider, "forge", "write_start", good.clone())
            .await,
        "only a player",
    );
    let hash: EntryHash = p.call(me, "start_match", good.clone()).await;
    let _: EntryHash = p.call(them, "start_match", good).await;
    p.sync().await;
    let win = report(&hash, Ending::Finished, &[10, 0]);
    no(
        p.refused(outsider, "forge", "write_report", win.clone())
            .await,
        "only a player",
    );
    let absurd = report(&hash, Ending::Finished, &[1_000_000, 0]);
    no(
        p.refused(me, "forge", "write_report", absurd).await,
        "that many kills",
    );

    // Nor link it to strangers, pass off a report as somebody else's, or write in a link.
    let wrote = p.forge(me, "write_report", win).await;
    let link = |base: AnyLinkableHash, target: AnyLinkableHash, kind, tag: &[u8]| WriteLink {
        base,
        target,
        kind,
        tag: tag.into(),
    };
    let to_stranger = link(p.key(outsider).into(), hash.clone().into(), 1, &[]);
    no(
        p.refused(me, "forge", "write_link", to_stranger).await,
        "only the players of a match",
    );
    p.sync().await;
    let not_mine = link(hash.clone().into(), wrote.clone().into(), 2, &[]);
    no(
        p.refused(them, "forge", "write_link", not_mine).await,
        "author's report",
    );
    let text = link(hash.clone().into(), wrote.clone().into(), 2, b"hello");
    no(
        p.refused(me, "forge", "write_link", text).await,
        "carry no text",
    );

    // Profiles are one's own, and nothing about a match can be taken back.
    let profile = p.forge(me, "write_profile", named("Rowan")).await;
    p.sync().await;
    let for_them = link(p.key(them).into(), profile.clone().into(), 0, &[]);
    no(
        p.refused(me, "forge", "write_link", for_them).await,
        "their own profile",
    );
    let stolen = link(p.key(them).into(), profile.clone().into(), 0, &[]);
    no(
        p.refused(them, "forge", "write_link", stolen).await,
        "belongs to somebody else",
    );
    let change = Change {
        action: profile,
        profile: named("Robin"),
    };
    no(
        p.refused(me, "forge", "change_profile", change).await,
        "cannot be changed",
    );
    no(
        p.refused(me, "forge", "remove_entry", wrote.clone()).await,
        "cannot be deleted",
    );
    let good_link = link(hash.into(), wrote.into(), 2, &[]);
    let linked = p.forge(me, "write_link", good_link).await;
    no(
        p.refused(me, "forge", "remove_link", linked).await,
        "cannot be taken back",
    );
}

/// A signature can be made in more than one way, so a changed game can turn one
/// signed match into two valid records. They still have to count as one match.
#[tokio::test(flavor = "multi_thread")]
async fn one_match_recorded_twice_counts_once() {
    use ed25519_dalek::hazmat::{raw_sign, ExpandedSecretKey};
    use ed25519_dalek::{Sha512, SigningKey};

    let p = Players::join(1).await;
    let secret = [7u8; 32];
    let public = SigningKey::from_bytes(&secret).verifying_key();
    let mut terms = p.terms("duel", &[0], &[]);
    terms
        .players
        .push(AgentPubKey::from_raw_32(public.to_bytes().to_vec()));
    let text = holochain_serialized_bytes::encode(&signed_part(&terms)).unwrap();
    let mine: Signature = p.call(0, "sign_match", terms.clone()).await;
    let mut hashes = vec![];
    for nonce in [1u8, 2] {
        let mut key = ExpandedSecretKey::from(&secret);
        key.hash_prefix = [nonce; 32];
        let theirs = Signature(raw_sign::<Sha512>(&key, &text, &public).to_bytes());
        let start = MatchStart {
            terms: terms.clone(),
            signatures: vec![mine.clone(), theirs],
        };
        let hash: EntryHash = p.call(0, "start_match", start).await;
        hashes.push(hash);
    }
    assert_ne!(hashes[0], hashes[1]);
    p.report(0, &hashes[0], Ending::Finished, &[10, 0]).await;
    p.report(0, &hashes[1], Ending::Finished, &[10, 0]).await;
    assert_eq!(p.matches(0, 0).await.len(), 1);
    assert_eq!(p.record(0, 0).await.unconfirmed, 1);
}

/// How long a long history takes to read: `cargo test -- --ignored --nocapture`.
#[tokio::test(flavor = "multi_thread")]
#[ignore]
async fn time_a_long_history() {
    let p = Players::join(2).await;
    let count = 100;
    let begun = std::time::Instant::now();
    for _ in 0..count {
        let hash = p.start("duel", &[0, 1], &[]).await;
        for i in [0, 1] {
            p.report(i, &hash, Ending::Finished, &[10, 7]).await;
        }
    }
    println!("wrote {count} matches in {:?}", begun.elapsed());
    p.sync().await;
    let begun = std::time::Instant::now();
    assert_eq!(p.record(0, 1).await.modes[0].lost, count);
    println!("win record of {count} matches: {:?}", begun.elapsed());
    let begun = std::time::Instant::now();
    assert_eq!(p.matches(0, 1).await.len(), 50);
    println!("latest 50 matches: {:?}", begun.elapsed());
}
